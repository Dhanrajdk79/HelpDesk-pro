import { AlarmClock, CheckCircle2, Download, Inbox, ListTodo, RotateCcw, ShieldAlert, ShieldCheck, Ticket as TicketIcon, Timer, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { BarListChart, TrendChart } from '../../components/ui/Charts';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, PageHeader, Pagination, StatCard } from '../../components/ui/Layout';
import { useToast } from '../../context/ToastContext';
import { downloadFile, errorMessage, query } from '../../lib/api';
import { formatDateTime, formatMinutes, PRIORITY_LABEL, ROLE_LABEL, STATUS_LABEL, ticketPath } from '../../lib/format';
import { PRIORITIES, STATUSES, type Category, type Measured, type Paginated, type Priority, type Role, type StaffOption, type Status, type Team } from '../../lib/types';
import { useApi } from '../../lib/useApi';

interface Overview {
  generatedAt: string;
  summary: {
    totalTickets: number;
    openTickets: number;
    resolvedTickets: number;
    overdueTickets: number;
    slaBreachedTickets: number;
    firstResponseBreachedTickets: number;
    slaCompliancePercent: Measured;
    avgFirstResponseMinutes: Measured;
    avgResolutionMinutes: Measured;
  };
  byStatus: { status: Status; count: number }[];
  byPriority: { priority: Priority; count: number }[];
  byCategory: { categoryId: string; name: string; count: number }[];
  byTeam: { teamId: string | null; name: string; count: number }[];
  staff: { staffId: string; name: string; role: Role; isActive: boolean; assignedTickets: number; resolvedTickets: number; avgFirstResponseMinutes: number | null; avgResolutionMinutes: number | null; slaMetPercent: number | null }[];
  monthly: { month: string; created: number; resolved: number }[];
}

interface Activity {
  id: string;
  action: string;
  description: string;
  createdAt: string;
  actor: { id: string; name: string; role: Role };
  ticket: { id: string; reference: string; subject: string };
}

interface Filters {
  from: string;
  to: string;
  teamId: string;
  staffId: string;
  categoryId: string;
  status: string;
  priority: string;
}

const EMPTY: Filters = { from: '', to: '', teamId: '', staffId: '', categoryId: '', status: '', priority: '' };
const EXPORTS: { type: string; label: string }[] = [
  { type: 'summary', label: 'Summary' },
  { type: 'tickets', label: 'Tickets' },
  { type: 'status', label: 'By status' },
  { type: 'priority', label: 'By priority' },
  { type: 'category', label: 'By category' },
  { type: 'team', label: 'By team' },
  { type: 'staff', label: 'Staff performance' },
  { type: 'monthly', label: 'Monthly trend' },
];

const show = (m: Measured, fmt: (v: number) => string) => (m.value === null ? 'Not enough data' : fmt(m.value));

export function ReportsPage() {
  const toast = useToast();
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const qs = useMemo(() => query({ ...filters }), [filters]);
  const { data, loading, error, reload } = useApi<Overview>(`/reports/overview${qs}`);
  const teams = useApi<Team[]>('/teams?includeInactive=true');
  const categories = useApi<Category[]>('/categories?includeInactive=true');
  const staff = useApi<StaffOption[]>('/users/staff?includeAdmins=true');
  const [activityPage, setActivityPage] = useState(1);
  const activity = useApi<Paginated<Activity>>(`/reports/staff-activity${query({ page: activityPage, pageSize: 10, staffId: filters.staffId, from: filters.from, to: filters.to })}`);
  const [exporting, setExporting] = useState<string | null>(null);

  const set = (key: keyof Filters, value: string) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setActivityPage(1);
  };
  const dateError = filters.from && filters.to && filters.from > filters.to ? 'The start date must be before the end date.' : null;

  const exportCsv = async (type: string) => {
    setExporting(type);
    try {
      await downloadFile(`/reports/export/${type}${qs}`, `helpdesk-${type}-report.csv`);
    } catch (e) {
      toast.error(errorMessage(e, 'Export failed'));
    } finally {
      setExporting(null);
    }
  };

  const select = (key: keyof Filters, label: string, options: { value: string; label: string }[]) => (
    <select className="input" value={filters[key]} onChange={(e) => set(key, e.target.value)} aria-label={label}>
      <option value="">{label}: all</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );

  return (
    <div>
      <PageHeader title="Reports" subtitle="Calculated live from the database. Filters apply to tickets by their creation date." />

      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-slate-500">
            From
            <input type="date" className="input mt-1" value={filters.from} onChange={(e) => set('from', e.target.value)} />
          </label>
          <label className="text-xs text-slate-500">
            To
            <input type="date" className="input mt-1" value={filters.to} onChange={(e) => set('to', e.target.value)} />
          </label>
          <div className="self-end">{select('teamId', 'Team', (teams.data ?? []).map((t) => ({ value: t.id, label: t.name })))}</div>
          <div className="self-end">{select('staffId', 'Staff', (staff.data ?? []).map((s) => ({ value: s.id, label: s.name })))}</div>
          <div className="self-end">{select('categoryId', 'Category', (categories.data ?? []).map((c) => ({ value: c.id, label: c.name })))}</div>
          <div className="self-end">{select('status', 'Status', STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })))}</div>
          <div className="self-end">{select('priority', 'Priority', PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] })))}</div>
          <div className="self-end">
            <Button variant="secondary" className="w-full" onClick={() => setFilters(EMPTY)} icon={<RotateCcw className="h-4 w-4" />}>
              Reset
            </Button>
          </div>
        </div>
        {dateError && (
          <p className="px-4 pb-3 text-sm text-red-600" role="alert">
            {dateError}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3">
          <span className="text-xs font-medium text-slate-500">Export CSV (uses these filters):</span>
          {EXPORTS.map((x) => (
            <Button key={x.type} size="sm" variant="secondary" loading={exporting === x.type} onClick={() => void exportCsv(x.type)} icon={<Download className="h-3.5 w-3.5" />}>
              {x.label}
            </Button>
          ))}
        </div>
      </Card>

      {loading && !data ? (
        <Spinner label="Calculating reports…" />
      ) : error || !data ? (
        <ErrorState message={error ?? 'No data'} onRetry={reload} />
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Total tickets" value={data.summary.totalTickets} icon={<TicketIcon className="h-5 w-5" />} tone="slate" />
            <StatCard label="Open (active)" value={data.summary.openTickets} icon={<ListTodo className="h-5 w-5" />} tone="indigo" />
            <StatCard label="Resolved or closed" value={data.summary.resolvedTickets} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
            <StatCard label="Overdue now" value={data.summary.overdueTickets} icon={<AlarmClock className="h-5 w-5" />} tone="red" />
            <StatCard label="SLA breached" value={data.summary.slaBreachedTickets} icon={<ShieldAlert className="h-5 w-5" />} tone="red" hint={`${data.summary.firstResponseBreachedTickets} missed first response`} />
            <StatCard label="SLA compliance" value={show(data.summary.slaCompliancePercent, (v) => `${v}%`)} icon={<ShieldCheck className="h-5 w-5" />} tone="emerald" hint={`n = ${data.summary.slaCompliancePercent.sampleSize}`} />
            <StatCard label="Avg first response" value={show(data.summary.avgFirstResponseMinutes, formatMinutes)} icon={<Zap className="h-5 w-5" />} tone="blue" hint={`n = ${data.summary.avgFirstResponseMinutes.sampleSize}`} />
            <StatCard label="Avg resolution time" value={show(data.summary.avgResolutionMinutes, formatMinutes)} icon={<Timer className="h-5 w-5" />} tone="violet" hint={`n = ${data.summary.avgResolutionMinutes.sampleSize}`} />
          </div>

          {data.summary.totalTickets === 0 ? (
            <Card className="mt-6">
              <EmptyState icon={<Inbox className="h-6 w-6" />} title="No tickets match these filters" text="Change or reset the filters to see results." />
            </Card>
          ) : (
            <>
              <Card title="Created vs resolved per month" className="mt-6">
                <div className="p-4">
                  <TrendChart data={data.monthly} />
                </div>
              </Card>
              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <Card title="Tickets by status">
                  <div className="p-4">
                    <BarListChart data={data.byStatus.map((r) => ({ label: STATUS_LABEL[r.status], value: r.count }))} />
                  </div>
                </Card>
                <Card title="Tickets by priority">
                  <div className="p-4">
                    <BarListChart data={data.byPriority.map((r) => ({ label: PRIORITY_LABEL[r.priority], value: r.count }))} />
                  </div>
                </Card>
                <Card title="Tickets by category">
                  <div className="p-4">
                    <BarListChart data={data.byCategory.map((r) => ({ label: r.name, value: r.count }))} />
                  </div>
                </Card>
                <Card title="Tickets by team">
                  <div className="p-4">
                    <BarListChart data={data.byTeam.map((r) => ({ label: r.name, value: r.count }))} />
                  </div>
                </Card>
              </div>
            </>
          )}

          <Card title="Staff performance" className="mt-6">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr>
                    <th className="table-th">Staff member</th>
                    <th className="table-th text-right">Assigned</th>
                    <th className="table-th text-right">Resolved</th>
                    <th className="table-th text-right">Avg first response</th>
                    <th className="table-th text-right">Avg resolution</th>
                    <th className="table-th text-right">Resolved within SLA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.staff.map((s) => (
                    <tr key={s.staffId}>
                      <td className="table-td">
                        <span className="font-medium text-slate-900">{s.name}</span> <span className="text-xs text-slate-400">{ROLE_LABEL[s.role]}{s.isActive ? '' : ', inactive'}</span>
                      </td>
                      <td className="table-td text-right">{s.assignedTickets}</td>
                      <td className="table-td text-right">{s.resolvedTickets}</td>
                      <td className="table-td text-right">{s.avgFirstResponseMinutes === null ? '—' : formatMinutes(s.avgFirstResponseMinutes)}</td>
                      <td className="table-td text-right">{s.avgResolutionMinutes === null ? '—' : formatMinutes(s.avgResolutionMinutes)}</td>
                      <td className="table-td text-right">{s.slaMetPercent === null ? '—' : `${s.slaMetPercent}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Card title="Staff activity" className="mt-6">
        {activity.loading && !activity.data ? (
          <Spinner />
        ) : activity.error ? (
          <ErrorState message={activity.error} onRetry={activity.reload} />
        ) : !activity.data?.data.length ? (
          <EmptyState title="No staff activity for these filters" />
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {activity.data.data.map((a) => (
                <li key={a.id} className="flex flex-col gap-0.5 px-4 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <span className="min-w-0">
                    <span className="font-medium text-slate-900">{a.actor.name}</span>{' '}
                    <span className="text-slate-600">{a.description.startsWith(a.actor.name) ? a.description.slice(a.actor.name.length).trim() : a.description}</span>{' '}
                    <Link to={ticketPath('ADMIN', a.ticket.id)} className="font-medium text-blue-600 hover:underline">
                      {a.ticket.reference}
                    </Link>
                  </span>
                  <time className="shrink-0 text-xs text-slate-400">{formatDateTime(a.createdAt)}</time>
                </li>
              ))}
            </ul>
            <Pagination page={activity.data.meta.page} totalPages={activity.data.meta.totalPages} total={activity.data.meta.total} onChange={setActivityPage} />
          </>
        )}
      </Card>

      <Card title="How these numbers are calculated" className="mt-6">
        <ul className="list-disc space-y-1 py-4 pl-9 pr-5 text-sm text-slate-600">
          <li>Open (active) counts tickets in Open, Assigned, In progress or Waiting for customer. Resolved counts Resolved and Closed.</li>
          <li>Average first response is the mean of (first staff public reply − created), over tickets that have one. Average resolution is the mean of (resolved − created), over resolved tickets. n is the number of tickets in each average.</li>
          <li>Overdue now counts active tickets whose due date has passed. SLA breached also counts tickets resolved after their due date.</li>
          <li>SLA compliance is the share of resolved tickets (with a due date) resolved on or before it.</li>
          <li>When n is 0 the report shows "Not enough data" rather than 0. Times are shown in minutes, hours or days; the CSV exports give exact minutes.</li>
        </ul>
        {data && <p className="border-t border-slate-100 px-5 py-2 text-xs text-slate-400">Generated {formatDateTime(data.generatedAt)}</p>}
      </Card>
    </div>
  );
}
