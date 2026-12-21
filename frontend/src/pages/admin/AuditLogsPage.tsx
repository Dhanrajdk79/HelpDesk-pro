import { FileClock } from 'lucide-react';
import { Fragment, useState } from 'react';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, PageHeader, Pagination } from '../../components/ui/Layout';
import { query } from '../../lib/api';
import { formatDateTime, ROLE_LABEL } from '../../lib/format';
import type { Paginated, Role } from '../../lib/types';
import { useApi } from '../../lib/useApi';

interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ipAddress: string | null;
  createdAt: string;
  actor: { id: string; name: string; email: string; role: Role } | null;
}

const ENTITY_TYPES = ['User', 'Team', 'TicketCategory', 'SlaRule', 'EscalationRule', 'AppSetting', 'System'];

/** Read-only, append-only log of administrative and security actions. */
export function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const { data, loading, error, reload } = useApi<Paginated<AuditLog>>(`/audit-logs${query({ page, pageSize: 25, entityType, action, from, to })}`);
  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <div>
      <PageHeader title="Audit logs" subtitle="Who changed what, and when. Entries cannot be edited or deleted." />
      <Card>
        <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-4">
          <select className="input" value={entityType} onChange={(e) => reset(() => setEntityType(e.target.value))} aria-label="Entity type">
            <option value="">All entities</option>
            {ENTITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input className="input" placeholder="Action contains…" value={action} onChange={(e) => reset(() => setAction(e.target.value))} aria-label="Action" />
          <input type="date" className="input" value={from} onChange={(e) => reset(() => setFrom(e.target.value))} aria-label="From date" />
          <input type="date" className="input" value={to} onChange={(e) => reset(() => setTo(e.target.value))} aria-label="To date" />
        </div>
        {loading && !data ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon={<FileClock className="h-6 w-6" />} title="No audit entries match these filters" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr>
                    <th className="table-th">When</th>
                    <th className="table-th">Who</th>
                    <th className="table-th">Action</th>
                    <th className="table-th">Entity</th>
                    <th className="table-th">IP</th>
                    <th className="table-th" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.data.map((log) => (
                    <Fragment key={log.id}>
                      <tr className="hover:bg-slate-50">
                        <td className="table-td whitespace-nowrap text-slate-600">{formatDateTime(log.createdAt)}</td>
                        <td className="table-td">{log.actor ? <span title={log.actor.email}>{log.actor.name} <span className="text-xs text-slate-400">({ROLE_LABEL[log.actor.role]})</span></span> : <span className="text-slate-400">System</span>}</td>
                        <td className="table-td font-mono text-xs text-slate-800">{log.action}</td>
                        <td className="table-td text-slate-600">
                          {log.entityType}
                          {log.entityId && <span className="block font-mono text-[11px] text-slate-400">{log.entityId.slice(0, 8)}…</span>}
                        </td>
                        <td className="table-td text-xs text-slate-500">{log.ipAddress ?? '—'}</td>
                        <td className="table-td text-right">
                          {(log.before != null || log.after != null) && (
                            <button className="text-xs font-medium text-blue-600 hover:underline" onClick={() => setOpen(open === log.id ? null : log.id)} aria-expanded={open === log.id}>
                              {open === log.id ? 'Hide' : 'Details'}
                            </button>
                          )}
                        </td>
                      </tr>
                      {open === log.id && (
                        <tr>
                          <td colSpan={6} className="bg-slate-50 px-4 py-3">
                            <div className="grid gap-3 sm:grid-cols-2">
                              {(['before', 'after'] as const).map((k) => (
                                <div key={k}>
                                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{k}</p>
                                  <pre className="max-h-60 overflow-auto rounded-lg bg-white p-3 text-xs text-slate-700 ring-1 ring-slate-200">{log[k] == null ? '—' : JSON.stringify(log[k], null, 2)}</pre>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
