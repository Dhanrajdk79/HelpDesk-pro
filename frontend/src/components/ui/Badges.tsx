import { AlertTriangle, CheckCircle2, Clock, Lock } from 'lucide-react';
import { PRIORITY_LABEL, SLA_LABEL, STATUS_LABEL, dueText } from '../../lib/format';
import type { Priority, Sla, Status } from '../../lib/types';

const base = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset';

const PRIORITY_STYLE: Record<Priority, string> = {
  LOW: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  MEDIUM: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  HIGH: 'bg-amber-50 text-amber-800 ring-amber-600/30',
  URGENT: 'bg-red-50 text-red-700 ring-red-600/30',
};

const STATUS_STYLE: Record<Status, string> = {
  OPEN: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  ASSIGNED: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  IN_PROGRESS: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  WAITING_FOR_CUSTOMER: 'bg-amber-50 text-amber-800 ring-amber-600/30',
  RESOLVED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  CLOSED: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

const DOT: Record<Priority, string> = { LOW: 'bg-slate-400', MEDIUM: 'bg-sky-500', HIGH: 'bg-amber-500', URGENT: 'bg-red-500' };

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`${base} ${PRIORITY_STYLE[priority]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${DOT[priority]}`} />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`${base} ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function SlaBadge({ sla, compact }: { sla?: Sla; compact?: boolean }) {
  if (!sla || sla.slaStatus === 'NONE') return <span className="text-xs text-slate-400">—</span>;
  const map = {
    ON_TRACK: { cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', Icon: Clock },
    AT_RISK: { cls: 'bg-amber-50 text-amber-800 ring-amber-600/30', Icon: AlertTriangle },
    OVERDUE: { cls: 'bg-red-50 text-red-700 ring-red-600/30', Icon: AlertTriangle },
    MET: { cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', Icon: CheckCircle2 },
    BREACHED: { cls: 'bg-red-50 text-red-700 ring-red-600/30', Icon: AlertTriangle },
  } as const;
  const { cls, Icon } = map[sla.slaStatus as keyof typeof map];
  return (
    <span className={`${base} ${cls}`} title={dueText(sla.minutesToDue)}>
      <Icon className="h-3 w-3" />
      {SLA_LABEL[sla.slaStatus]}
      {!compact && sla.minutesToDue !== null && <span className="font-normal opacity-80">· {dueText(sla.minutesToDue)}</span>}
    </span>
  );
}

export function InternalBadge() {
  return (
    <span className={`${base} bg-amber-100 text-amber-900 ring-amber-600/30`}>
      <Lock className="h-3 w-3" /> Internal
    </span>
  );
}

export function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <span className={`${base} bg-emerald-50 text-emerald-700 ring-emerald-600/20`}>Active</span>
  ) : (
    <span className={`${base} bg-slate-100 text-slate-500 ring-slate-500/20`}>Inactive</span>
  );
}
