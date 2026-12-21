import { Prisma, Role, TicketPriority } from '@prisma/client';
import { computeSla } from '../sla/sla.utils';

/** Everything a ticket view may need. Mapping below decides what each role actually receives. */
export const TICKET_INCLUDE = {
  customer: { select: { id: true, name: true, email: true, phone: true } },
  category: { select: { id: true, name: true } },
  team: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true, email: true } },
  _count: { select: { messages: true, attachments: true } },
} satisfies Prisma.TicketInclude;

export type TicketWithRelations = Prisma.TicketGetPayload<{ include: typeof TICKET_INCLUDE }>;

/**
 * Builds the API response field by field (never spreads the database row), so new
 * internal columns can never leak to customers by accident.
 */
export function mapTicket(t: TicketWithRelations, role: Role, warning: Partial<Record<TicketPriority, number>> = {}, now = new Date()) {
  const base = {
    id: t.id,
    reference: t.reference,
    subject: t.subject,
    description: t.description,
    priority: t.priority,
    status: t.status,
    category: t.category,
    team: t.team,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    resolvedAt: t.resolvedAt,
    closedAt: t.closedAt,
    resolutionSummary: t.resolutionSummary,
    reopenCount: t.reopenCount,
  };

  if (role === 'CUSTOMER') {
    return {
      ...base,
      assignedTo: t.assignedTo ? { name: t.assignedTo.name } : null,
      // Counts must not reveal internal notes, so customers get no message count here.
    };
  }

  const sla = computeSla(t, now, warning[t.priority] ?? 75);
  return {
    ...base,
    customer: t.customer,
    assignedTo: t.assignedTo,
    createdById: t.createdById,
    dueAt: t.dueAt,
    firstResponseDueAt: t.firstResponseDueAt,
    firstResponseAt: t.firstResponseAt,
    manualDueDate: t.manualDueDate,
    messageCount: t._count.messages,
    attachmentCount: t._count.attachments,
    sla,
  };
}
