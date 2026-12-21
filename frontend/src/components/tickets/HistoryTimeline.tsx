import { ArrowRightLeft, CheckCircle2, CircleDot, Flag, Lock, MessageSquare, Paperclip, RotateCcw, Siren, UserCheck } from 'lucide-react';
import { formatDateTime } from '../../lib/format';
import type { HistoryEvent } from '../../lib/types';

const ICON: Record<string, typeof CircleDot> = {
  CREATED: Flag,
  STATUS_CHANGED: ArrowRightLeft,
  PRIORITY_CHANGED: Siren,
  ASSIGNED: UserCheck,
  REASSIGNED: UserCheck,
  UNASSIGNED: UserCheck,
  PUBLIC_REPLY: MessageSquare,
  INTERNAL_NOTE: Lock,
  ATTACHMENT_ADDED: Paperclip,
  RESOLVED: CheckCircle2,
  REOPENED: RotateCcw,
  CLOSED: CheckCircle2,
  ESCALATED: Siren,
};

export function HistoryTimeline({ events }: { events: HistoryEvent[] }) {
  if (!events.length) return <p className="px-1 py-4 text-sm text-slate-500">No history yet.</p>;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {events.map((e) => {
        const Icon = ICON[e.action] ?? CircleDot;
        return (
          <li key={e.id} className="relative">
            <span className={`absolute -left-[31px] flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white ${e.isInternal ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
            <p className="text-sm text-slate-800">
              {e.description}
              {e.isInternal && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">Staff only</span>}
            </p>
            <p className="text-xs text-slate-500">
              {formatDateTime(e.createdAt)}
              {e.actor ? ` · ${e.actor.name}` : ' · System'}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
