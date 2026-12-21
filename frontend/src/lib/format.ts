import type { Priority, Role, SlaStatus, Status } from './types';

export const STATUS_LABEL: Record<Status, string> = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  WAITING_FOR_CUSTOMER: 'Waiting for customer',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export const PRIORITY_LABEL: Record<Priority, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', URGENT: 'Urgent' };

export const ROLE_LABEL: Record<Role, string> = { CUSTOMER: 'Customer', SUPPORT_STAFF: 'Support staff', ADMIN: 'Administrator' };

export const SLA_LABEL: Record<SlaStatus, string> = {
  NONE: 'No target',
  ON_TRACK: 'On track',
  AT_RISK: 'At risk',
  OVERDUE: 'Overdue',
  MET: 'Target met',
  BREACHED: 'Target missed',
};

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export const formatDateTime = (value?: string | null) => (value ? dateTime.format(new Date(value)) : '—');
export const formatDate = (value?: string | null) => (value ? dateOnly.format(new Date(value)) : '—');

export function timeAgo(value: string): string {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return formatDate(value);
}

/** 125 -> "2 h 5 min", 3000 -> "2 d 2 h" */
export function formatMinutes(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'Not enough data';
  const m = Math.round(Math.abs(value));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
  const d = Math.floor(h / 24);
  return `${d} d${h % 24 ? ` ${h % 24} h` : ''}`;
}

export function dueText(minutesToDue: number | null | undefined): string {
  if (minutesToDue === null || minutesToDue === undefined) return '';
  return minutesToDue >= 0 ? `due in ${formatMinutes(minutesToDue)}` : `${formatMinutes(minutesToDue)} overdue`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function homePath(role: Role): string {
  return role === 'ADMIN' ? '/admin' : role === 'SUPPORT_STAFF' ? '/staff' : '/customer';
}

export function ticketPath(role: Role, id: string): string {
  return `${homePath(role)}/tickets/${id}`;
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
