import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { MessageType, Prisma } from '@prisma/client';
import { ATTACHMENT_SELECT, AttachmentsService } from '../attachments/attachments.service';
import { UploadedFileLike } from '../attachments/file-validation';
import { TicketHistoryService } from '../audit-logs/ticket-history.service';
import { AuthUser } from '../common/types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { CreateMessageDto } from './dto/message.dto';

const messageSelect = (customer: boolean) =>
  ({
    id: true,
    ticketId: true,
    body: true,
    type: true,
    createdAt: true,
    updatedAt: true,
    sender: { select: { id: true, name: true, role: true } },
    attachments: { where: customer ? { isInternal: false } : {}, select: ATTACHMENT_SELECT, orderBy: { createdAt: 'asc' } },
  }) satisfies Prisma.TicketMessageSelect;

/**
 * Conversation. INTERNAL_NOTE rows are filtered out in the database query for customers,
 * so internal text never leaves the server in a customer response.
 */
@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TicketAccessService,
    private readonly history: TicketHistoryService,
    private readonly notifications: NotificationsService,
    private readonly attachments: AttachmentsService,
  ) {}

  async list(user: AuthUser, ticketId: string) {
    await this.access.getAccessibleTicket(user, ticketId);
    const customer = user.role === 'CUSTOMER';
    return this.prisma.ticketMessage.findMany({
      where: { ticketId, ...(customer ? { type: 'PUBLIC_REPLY' } : {}) },
      orderBy: { createdAt: 'asc' },
      select: messageSelect(customer),
    });
  }

  async create(user: AuthUser, ticketId: string, dto: CreateMessageDto, files?: UploadedFileLike[]) {
    const ticket = await this.access.getAccessibleTicket(user, ticketId);
    const type: MessageType = dto.type ?? 'PUBLIC_REPLY';
    const customer = user.role === 'CUSTOMER';

    if (customer && type === 'INTERNAL_NOTE') throw new ForbiddenException('Customers cannot add internal notes');
    if (type === 'PUBLIC_REPLY' && ticket.status === 'CLOSED') {
      throw new BadRequestException('This ticket is closed. Please create a new ticket if you need more help.');
    }

    const isInternal = type === 'INTERNAL_NOTE';
    const prepared = await this.attachments.prepare(files);
    try {
      const message = await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        const created = await tx.ticketMessage.create({ data: { ticketId, senderId: user.id, body: dto.body, type, createdAt: now } });
        await this.attachments.record(tx, prepared, { ticketId, messageId: created.id, uploadedById: user.id, isInternal });

        const ticketData: Prisma.TicketUncheckedUpdateInput = { updatedAt: now };
        // BR-17: the first PUBLIC reply from support records the first response time.
        if (!customer && type === 'PUBLIC_REPLY' && !ticket.firstResponseAt) ticketData.firstResponseAt = now;
        // BR-12: a customer reply moves "Waiting for customer" back to "In progress".
        if (customer && ticket.status === 'WAITING_FOR_CUSTOMER') {
          ticketData.status = 'IN_PROGRESS';
          await this.history.status(ticketId, 'WAITING_FOR_CUSTOMER', 'IN_PROGRESS', user.id, 'Customer replied', tx);
          await this.history.event({ ticketId, actorId: user.id, action: 'STATUS_CHANGED', oldValue: 'WAITING_FOR_CUSTOMER', newValue: 'IN_PROGRESS', description: 'Status changed from Waiting for customer to In progress after the customer replied' }, tx);
        }
        await tx.ticket.update({ where: { id: ticketId }, data: ticketData });

        await this.history.event(
          {
            ticketId,
            actorId: user.id,
            action: isInternal ? 'INTERNAL_NOTE' : 'PUBLIC_REPLY',
            // The note text is never copied into history or notifications.
            description: isInternal ? `${user.name} added an internal note` : `${user.name} replied${prepared.length ? ` with ${prepared.length} attachment(s)` : ''}`,
            isInternal,
          },
          tx,
        );

        if (isInternal) {
          await this.notifications.notify(
            { recipientIds: [ticket.assignedToId], ticketId, type: 'INTERNAL_NOTE_ADDED', title: `Internal note on ${ticket.reference}`, message: `${user.name} added an internal note.`, excludeUserId: user.id },
            tx,
          );
        } else if (customer) {
          const recipients = ticket.assignedToId ? [ticket.assignedToId] : await this.notifications.teamMemberIds(ticket.teamId, false, tx);
          await this.notifications.notify(
            { recipientIds: recipients, ticketId, type: 'CUSTOMER_REPLIED', title: `Customer replied on ${ticket.reference}`, message: dto.body.slice(0, 140), excludeUserId: user.id },
            tx,
          );
        } else {
          await this.notifications.notify(
            { recipientIds: [ticket.customerId], ticketId, type: 'STAFF_REPLIED', title: `New reply on ${ticket.reference}`, message: dto.body.slice(0, 140) },
            tx,
          );
        }
        return created;
      });
      return this.prisma.ticketMessage.findUniqueOrThrow({ where: { id: message.id }, select: messageSelect(customer) });
    } catch (error) {
      await this.attachments.cleanup(prepared);
      throw error;
    }
  }
}
