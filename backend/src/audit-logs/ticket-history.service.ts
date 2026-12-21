import { Injectable } from '@nestjs/common';
import { Prisma, Role, TicketEventType, TicketStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient | PrismaService;

export interface EventInput {
  ticketId: string;
  actorId?: string | null;
  action: TicketEventType;
  description: string;
  oldValue?: string | null;
  newValue?: string | null;
  isInternal?: boolean;
}

/** Events customers never see in their ticket history. */
const INTERNAL_BY_DEFAULT: TicketEventType[] = [
  'INTERNAL_NOTE',
  'ASSIGNED',
  'REASSIGNED',
  'UNASSIGNED',
  'TEAM_CHANGED',
  'DUE_DATE_CHANGED',
  'ESCALATED',
];

/** Writes the append-only ticket timeline (TicketEvent) and status history (TicketStatusHistory). */
@Injectable()
export class TicketHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async event(input: EventInput, tx: Tx = this.prisma): Promise<void> {
    await tx.ticketEvent.create({
      data: {
        ticketId: input.ticketId,
        actorId: input.actorId ?? null,
        action: input.action,
        description: input.description,
        oldValue: input.oldValue ?? null,
        newValue: input.newValue ?? null,
        isInternal: input.isInternal ?? INTERNAL_BY_DEFAULT.includes(input.action),
      },
    });
  }

  async status(
    ticketId: string,
    fromStatus: TicketStatus | null,
    toStatus: TicketStatus,
    changedById: string | null,
    note: string | null,
    tx: Tx = this.prisma,
  ): Promise<void> {
    await tx.ticketStatusHistory.create({ data: { ticketId, fromStatus, toStatus, changedById, note } });
  }

  /** Chronological timeline. Customers get only customer-visible events. */
  async timeline(ticketId: string, viewerRole: Role) {
    return this.prisma.ticketEvent.findMany({
      where: { ticketId, ...(viewerRole === 'CUSTOMER' ? { isInternal: false } : {}) },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        action: true,
        description: true,
        oldValue: true,
        newValue: true,
        isInternal: viewerRole !== 'CUSTOMER',
        createdAt: true,
        actor: { select: { id: true, name: true, role: true } },
      },
    });
  }
}
