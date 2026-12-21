import { TicketPriority, TicketStatus } from '@prisma/client';

export interface SlaTargets {
  firstResponseMinutes: number;
  resolutionMinutes: number;
  warningPercent: number;
}

/** Demonstration targets from the project brief. Admins can change them in SLA Settings. */
export const DEFAULT_SLA: Record<TicketPriority, SlaTargets> = {
  LOW: { firstResponseMinutes: 24 * 60, resolutionMinutes: 72 * 60, warningPercent: 75 },
  MEDIUM: { firstResponseMinutes: 12 * 60, resolutionMinutes: 48 * 60, warningPercent: 75 },
  HIGH: { firstResponseMinutes: 4 * 60, resolutionMinutes: 24 * 60, warningPercent: 75 },
  URGENT: { firstResponseMinutes: 60, resolutionMinutes: 8 * 60, warningPercent: 75 },
};

export const ACTIVE_STATUSES: TicketStatus[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER'];

const MINUTE = 60_000;

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MINUTE);
}

/** Due dates are measured from a start time (creation, or the reopen time for the resolution target). */
export function computeDueDates(start: Date, targets: SlaTargets) {
  return {
    firstResponseDueAt: addMinutes(start, targets.firstResponseMinutes),
    dueAt: addMinutes(start, targets.resolutionMinutes),
  };
}

export type SlaStatus = 'NONE' | 'ON_TRACK' | 'AT_RISK' | 'OVERDUE' | 'MET' | 'BREACHED';

export interface SlaTicketFields {
  status: TicketStatus;
  createdAt: Date;
  dueAt: Date | null;
  firstResponseDueAt: Date | null;
  firstResponseAt: Date | null;
  resolvedAt: Date | null;
}

export interface SlaSnapshot {
  slaStatus: SlaStatus;
  isOverdue: boolean;
  isApproaching: boolean;
  firstResponseBreached: boolean;
  resolutionBreached: boolean;
  minutesToDue: number | null;
}

/**
 * Calculates SLA flags from stored timestamps at read time, so they are always current
 * even without a background scheduler.
 */
export function computeSla(t: SlaTicketFields, now: Date = new Date(), warningPercent = 75): SlaSnapshot {
  const active = ACTIVE_STATUSES.includes(t.status);
  const due = t.dueAt;
  const isOverdue = active && !!due && now.getTime() > due.getTime();

  let firstResponseBreached = false;
  if (t.firstResponseDueAt) {
    if (t.firstResponseAt) firstResponseBreached = t.firstResponseAt.getTime() > t.firstResponseDueAt.getTime();
    else firstResponseBreached = active && now.getTime() > t.firstResponseDueAt.getTime();
  }

  let resolutionBreached = false;
  if (due) {
    if (t.resolvedAt && !active) resolutionBreached = t.resolvedAt.getTime() > due.getTime();
    else resolutionBreached = isOverdue;
  }

  let isApproaching = false;
  if (active && due && !isOverdue) {
    const total = due.getTime() - t.createdAt.getTime();
    const used = now.getTime() - t.createdAt.getTime();
    isApproaching = total > 0 && used >= (total * warningPercent) / 100;
  }

  let slaStatus: SlaStatus = 'NONE';
  if (due) {
    if (!active) slaStatus = t.resolvedAt ? (resolutionBreached ? 'BREACHED' : 'MET') : 'NONE';
    else if (isOverdue) slaStatus = 'OVERDUE';
    else if (isApproaching) slaStatus = 'AT_RISK';
    else slaStatus = 'ON_TRACK';
  }

  return {
    slaStatus,
    isOverdue,
    isApproaching,
    firstResponseBreached,
    resolutionBreached,
    minutesToDue: due && active ? Math.round((due.getTime() - now.getTime()) / MINUTE) : null,
  };
}

const ORDER: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export function raisePriority(p: TicketPriority): TicketPriority {
  return ORDER[Math.min(ORDER.indexOf(p) + 1, ORDER.length - 1)];
}
