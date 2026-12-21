import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TicketHistoryService } from '../audit-logs/ticket-history.service';
import { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { UploadedFileLike, validateFiles, ValidatedFile } from './file-validation';
import { STORAGE_DRIVER, StorageDriver } from './storage/storage.driver';

type Tx = Prisma.TransactionClient;

export const ATTACHMENT_SELECT = {
  id: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  isInternal: true,
  messageId: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true, role: true } },
} satisfies Prisma.TicketAttachmentSelect;

@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TicketAccessService,
    private readonly history: TicketHistoryService,
    @Inject(STORAGE_DRIVER) private readonly storage: StorageDriver,
  ) {}

  /** Validates and writes files to storage BEFORE the database transaction starts. */
  async prepare(files: UploadedFileLike[] | undefined): Promise<ValidatedFile[]> {
    const validated = validateFiles(files);
    const saved: ValidatedFile[] = [];
    try {
      for (const f of validated) {
        await this.storage.save(f.storedName, f.buffer, f.mimeType);
        saved.push(f);
      }
    } catch (error) {
      await this.cleanup(saved);
      throw error;
    }
    return validated;
  }

  /** Inserts metadata rows inside the caller's transaction. */
  async record(tx: Tx, files: ValidatedFile[], meta: { ticketId: string; messageId?: string | null; uploadedById: string; isInternal: boolean }) {
    for (const f of files) {
      await tx.ticketAttachment.create({
        data: {
          ticketId: meta.ticketId,
          messageId: meta.messageId ?? null,
          uploadedById: meta.uploadedById,
          originalName: f.originalName,
          storedName: f.storedName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          isInternal: meta.isInternal,
        },
      });
    }
  }

  /** Removes stored files when the database transaction failed (no orphans). */
  async cleanup(files: ValidatedFile[]): Promise<void> {
    for (const f of files) {
      try {
        await this.storage.remove(f.storedName);
      } catch (error) {
        this.logger.warn(`Could not remove orphan file ${f.storedName}: ${(error as Error).message}`);
      }
    }
  }

  async listForTicket(user: AuthUser, ticketId: string) {
    await this.access.getAccessibleTicket(user, ticketId);
    return this.prisma.ticketAttachment.findMany({
      where: { ticketId, ...(user.role === 'CUSTOMER' ? { isInternal: false } : {}) },
      select: ATTACHMENT_SELECT,
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Stand-alone upload to a ticket (not tied to a message). Staff may mark files as internal. */
  async upload(user: AuthUser, ticketId: string, files: UploadedFileLike[] | undefined, internal: boolean) {
    const ticket = await this.access.getAccessibleTicket(user, ticketId);
    const isInternal = user.role !== 'CUSTOMER' && internal;
    if (!files || files.length === 0) throw new BadRequestException('Choose at least one file to upload');
    const prepared = await this.prepare(files);
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.record(tx, prepared, { ticketId: ticket.id, uploadedById: user.id, isInternal });
        await this.history.event(
          {
            ticketId: ticket.id,
            actorId: user.id,
            action: 'ATTACHMENT_ADDED',
            newValue: prepared.map((p) => p.originalName).join(', '),
            description: `${user.name} attached ${prepared.length} file(s)${isInternal ? ' (staff only)' : ''}`,
            isInternal,
          },
          tx,
        );
      });
    } catch (error) {
      await this.cleanup(prepared);
      throw error;
    }
    return this.listForTicket(user, ticketId);
  }

  /**
   * Authorized download. The attachment is found by id, then the ticket scope is checked,
   * then customers are refused internal files. Every refusal is a 404 so nothing leaks.
   */
  async download(user: AuthUser, attachmentId: string) {
    const attachment = await this.prisma.ticketAttachment.findUnique({ where: { id: attachmentId } });
    if (!attachment) throw new NotFoundException('Attachment not found');
    await this.access.getAccessibleTicket(user, attachment.ticketId);
    if (user.role === 'CUSTOMER' && attachment.isInternal) throw new NotFoundException('Attachment not found');
    let data: Buffer;
    try {
      data = await this.storage.read(attachment.storedName);
    } catch {
      throw new NotFoundException('The file is no longer available in storage');
    }
    return { attachment, data };
  }
}
