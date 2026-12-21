import { TicketStatus } from '@prisma/client';

/** TKT-YYYY-000001 */
export function formatReference(year: number, sequence: number): string {
  return `TKT-${year}-${String(sequence).padStart(6, '0')}`;
}

/**
 * Allowed status transitions (section 2 of the plan).
 * ASSIGNED is reached through the assign endpoint, OPEN through unassign,
 * and RESOLVED -> IN_PROGRESS through the reopen endpoint.
 */
export const TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['ASSIGNED', 'CLOSED'],
  ASSIGNED: ['IN_PROGRESS', 'OPEN', 'CLOSED'],
  IN_PROGRESS: ['WAITING_FOR_CUSTOMER', 'RESOLVED', 'OPEN'],
  WAITING_FOR_CUSTOMER: ['IN_PROGRESS', 'RESOLVED', 'OPEN'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: [],
};

/** Statuses that may be requested directly through POST /tickets/:id/status. */
export const STATUS_ENDPOINT_TARGETS: TicketStatus[] = ['IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED', 'CLOSED'];

export function canTransition(from: TicketStatus, to: TicketStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export const STATUS_LABEL: Record<TicketStatus, string> = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  WAITING_FOR_CUSTOMER: 'Waiting for customer',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};
