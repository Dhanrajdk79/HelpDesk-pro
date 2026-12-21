export type Role = 'CUSTOMER' | 'SUPPORT_STAFF' | 'ADMIN';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type Status = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'WAITING_FOR_CUSTOMER' | 'RESOLVED' | 'CLOSED';
export type MessageType = 'PUBLIC_REPLY' | 'INTERNAL_NOTE';
export type SlaStatus = 'NONE' | 'ON_TRACK' | 'AT_RISK' | 'OVERDUE' | 'MET' | 'BREACHED';

export const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const STATUSES: Status[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED', 'CLOSED'];

export interface Membership {
  isLead: boolean;
  team: { id: string; name: string; isActive?: boolean };
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  memberships: Membership[];
}

export interface Ref {
  id: string;
  name: string;
}

export interface Sla {
  slaStatus: SlaStatus;
  isOverdue: boolean;
  isApproaching: boolean;
  firstResponseBreached: boolean;
  resolutionBreached: boolean;
  minutesToDue: number | null;
}

export interface Ticket {
  id: string;
  reference: string;
  subject: string;
  description: string;
  priority: Priority;
  status: Status;
  category: Ref;
  team: Ref | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  resolutionSummary: string | null;
  reopenCount: number;
  assignedTo: { id?: string; name: string; email?: string } | null;
  // staff/admin only
  customer?: { id: string; name: string; email: string; phone: string | null };
  dueAt?: string | null;
  firstResponseDueAt?: string | null;
  firstResponseAt?: string | null;
  manualDueDate?: boolean;
  messageCount?: number;
  attachmentCount?: number;
  sla?: Sla;
}

export interface Attachment {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  isInternal: boolean;
  messageId: string | null;
  createdAt: string;
  uploadedBy: { id: string; name: string; role: Role };
}

export interface Message {
  id: string;
  ticketId: string;
  body: string;
  type: MessageType;
  createdAt: string;
  sender: { id: string; name: string; role: Role };
  attachments: Attachment[];
}

export interface HistoryEvent {
  id: string;
  action: string;
  description: string;
  oldValue: string | null;
  newValue: string | null;
  isInternal?: boolean;
  createdAt: string;
  actor: { id: string; name: string; role: Role } | null;
}

export interface AssignmentRow {
  id: string;
  reason: string | null;
  createdAt: string;
  fromUser: Ref | null;
  toUser: Ref | null;
  fromTeam: Ref | null;
  toTeam: Ref | null;
  assignedBy: Ref & { role: Role };
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  ticket: { id: string; reference: string } | null;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  defaultTeam: Ref | null;
  _count?: { tickets: number };
}

export interface Team {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  members: { id: string; isLead: boolean; user: { id: string; name: string; email: string; role: Role; isActive: boolean } }[];
  _count?: { tickets: number };
}

export interface StaffOption {
  id: string;
  name: string;
  email: string;
  role: Role;
  memberships: { isLead: boolean; team: Ref }[];
}

export interface SlaRule {
  id: string | null;
  priority: Priority;
  firstResponseMinutes: number;
  resolutionMinutes: number;
  warningPercent: number;
}

export interface EscalationRule {
  id: string;
  name: string;
  description: string | null;
  condition: 'UNASSIGNED_FOR' | 'NO_FIRST_RESPONSE' | 'OVERDUE_BY';
  priority: Priority | null;
  thresholdMinutes: number;
  action: 'NOTIFY_ADMINS' | 'NOTIFY_TEAM_LEADS' | 'RAISE_PRIORITY';
  isActive: boolean;
}

export interface AppSettings {
  companyName: string;
  supportEmail: string;
  customerReopenAllowed: boolean;
  reopenWindowDays: number;
  maxReopens: number;
  autoCloseDays: number;
  customerCanEditOpenTicket: boolean;
}

export interface Measured {
  value: number | null;
  sampleSize: number;
}
