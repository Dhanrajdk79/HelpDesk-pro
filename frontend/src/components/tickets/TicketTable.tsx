import { ArrowDown, ArrowUp, ArrowUpDown, Paperclip } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate, formatDateTime, timeAgo } from '../../lib/format';
import type { Ticket } from '../../lib/types';
import { PriorityBadge, SlaBadge, StatusBadge } from '../ui/Badges';

export type Column = 'reference' | 'subject' | 'customer' | 'category' | 'priority' | 'status' | 'assignee' | 'team' | 'due' | 'sla' | 'created' | 'updated';

const HEADERS: Record<Column, { label: string; sort?: string }> = {
  reference: { label: 'Reference', sort: 'reference' },
  subject: { label: 'Subject', sort: 'subject' },
  customer: { label: 'Customer' },
  category: { label: 'Category' },
  priority: { label: 'Priority', sort: 'priority' },
  status: { label: 'Status', sort: 'status' },
  assignee: { label: 'Assigned to' },
  team: { label: 'Team' },
  due: { label: 'Due', sort: 'dueAt' },
  sla: { label: 'SLA' },
  created: { label: 'Created', sort: 'createdAt' },
  updated: { label: 'Last updated', sort: 'updatedAt' },
};

interface Props {
  tickets: Ticket[];
  columns: Column[];
  linkFor: (t: Ticket) => string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  onSort?: (field: string) => void;
}

export function TicketTable({ tickets, columns, linkFor, sortBy, sortOrder, onSort }: Props) {
  const cell = (t: Ticket, c: Column) => {
    switch (c) {
      case 'reference':
        return (
          <Link to={linkFor(t)} className="whitespace-nowrap font-mono text-xs font-semibold text-blue-600 hover:underline">
            {t.reference}
          </Link>
        );
      case 'subject':
        return (
          <Link to={linkFor(t)} className="line-clamp-2 max-w-xs font-medium text-slate-900 hover:text-blue-700">
            {t.subject}
            {!!t.attachmentCount && <Paperclip className="ml-1 inline h-3 w-3 text-slate-400" />}
          </Link>
        );
      case 'customer':
        return t.customer?.name ?? '—';
      case 'category':
        return t.category.name;
      case 'priority':
        return <PriorityBadge priority={t.priority} />;
      case 'status':
        return <StatusBadge status={t.status} />;
      case 'assignee':
        return t.assignedTo?.name ?? <span className="text-slate-400">Unassigned</span>;
      case 'team':
        return t.team?.name ?? '—';
      case 'due':
        return <span className={t.sla?.isOverdue ? 'font-medium text-red-600' : ''}>{formatDateTime(t.dueAt)}</span>;
      case 'sla':
        return <SlaBadge sla={t.sla} compact />;
      case 'created':
        return <span title={formatDateTime(t.createdAt)}>{formatDate(t.createdAt)}</span>;
      case 'updated':
        return <span title={formatDateTime(t.updatedAt)}>{timeAgo(t.updatedAt)}</span>;
    }
  };

  return (
    <>
      {/* Tablet and desktop: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              {columns.map((c) => {
                const h = HEADERS[c];
                const active = h.sort && sortBy === h.sort;
                return (
                  <th key={c} className="table-th" scope="col" aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                    {h.sort && onSort ? (
                      <button className="inline-flex items-center gap-1 uppercase hover:text-slate-800" onClick={() => onSort(h.sort!)}>
                        {h.label}
                        {active ? sortOrder === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ArrowUpDown className="h-3 w-3 opacity-40" />}
                      </button>
                    ) : (
                      h.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {tickets.map((t) => (
              <tr key={t.id} className={`hover:bg-slate-50 ${t.sla?.isOverdue ? 'bg-red-50/40' : ''}`}>
                {columns.map((c) => (
                  <td key={c} className="table-td">
                    {cell(t, c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: cards */}
      <ul className="divide-y divide-slate-100 md:hidden">
        {tickets.map((t) => (
          <li key={t.id}>
            <Link to={linkFor(t)} className="block px-4 py-3 hover:bg-slate-50">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-blue-600">{t.reference}</span>
                <StatusBadge status={t.status} />
              </div>
              <p className="mt-1 font-medium text-slate-900">{t.subject}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <PriorityBadge priority={t.priority} />
                <span>{t.category.name}</span>
                {t.customer && <span>· {t.customer.name}</span>}
                {columns.includes('sla') && <SlaBadge sla={t.sla} compact />}
                <span className="ml-auto">{timeAgo(t.updatedAt)}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
