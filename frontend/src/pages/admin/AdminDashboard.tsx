import { AlarmClock, CheckCircle2, Inbox, ListTodo, MessageCircleQuestion, PlayCircle, Siren, Ticket as TicketIcon, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TicketTable } from '../../components/tickets/TicketTable';
import { Button } from '../../components/ui/Button';
import { BarListChart } from '../../components/ui/Charts';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, PageHeader, StatCard } from '../../components/ui/Layout';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import { PRIORITY_LABEL, STATUS_LABEL } from '../../lib/format';
import { PRIORITIES, STATUSES, type Priority, type Status, type Ticket } from '../../lib/types';
import { useApi } from '../../lib/useApi';

interface Data {
  cards: { total: number; open: number; unassigned: number; urgent: number; overdue: number; waitingForCustomer: number; resolvedToday: number; activeStaff: number; customers: number };
  byStatus: { status: Status; count: number }[];
  activeByPriority: { priority: Priority; count: number }[];
  workload: { id: string; name: string; role: string; activeTickets: number }[];
  recentTickets: Ticket[];
  overdueTickets: Ticket[];
}

export function AdminDashboard() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Data>('/dashboard');
  const [running, setRunning] = useState(false);
  if (loading && !data) return <Spinner label="Loading dashboard…" />;
  if (error || !data) return <ErrorState message={error ?? 'No data'} onRetry={reload} />;
  const c = data.cards;

  const runMaintenance = async () => {
    setRunning(true);
    try {
      const r = await api.post<{ autoClosed: number; warningsSent: number; overdueAlerts: number; escalations: number }>('/sla/maintenance');
      toast.success(`Maintenance done: ${r.data.autoClosed} auto-closed, ${r.data.warningsSent} deadline warnings, ${r.data.overdueAlerts} overdue alerts, ${r.data.escalations} escalations.`);
      void reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Admin dashboard"
        subtitle="Live overview of the whole support operation."
        actions={
          <Button variant="secondary" loading={running} onClick={runMaintenance} icon={<PlayCircle className="h-4 w-4" />} title="Applies auto-close, SLA warnings, overdue alerts and escalation rules now">
            Run SLA maintenance
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="All tickets" value={c.total} icon={<TicketIcon className="h-5 w-5" />} tone="slate" to="/admin/tickets" />
        <StatCard label="Active" value={c.open} icon={<ListTodo className="h-5 w-5" />} tone="indigo" to="/admin/tickets?status=OPEN" />
        <StatCard label="Unassigned" value={c.unassigned} icon={<Inbox className="h-5 w-5" />} tone="blue" to="/admin/tickets?assignedTo=unassigned" />
        <StatCard label="Urgent" value={c.urgent} icon={<Siren className="h-5 w-5" />} tone="red" to="/admin/tickets?priority=URGENT" />
        <StatCard label="Overdue" value={c.overdue} icon={<AlarmClock className="h-5 w-5" />} tone="red" to="/admin/tickets?overdue=true" />
        <StatCard label="Waiting" value={c.waitingForCustomer} icon={<MessageCircleQuestion className="h-5 w-5" />} tone="amber" to="/admin/tickets?status=WAITING_FOR_CUSTOMER" />
        <StatCard label="Resolved today" value={c.resolvedToday} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
        <StatCard label="Active staff" value={c.activeStaff} icon={<Users className="h-5 w-5" />} tone="violet" to="/admin/users?role=SUPPORT_STAFF" hint={`${c.customers} customers`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Tickets by status">
          <div className="p-4">
            <BarListChart data={STATUSES.map((s) => ({ label: STATUS_LABEL[s], value: data.byStatus.find((r) => r.status === s)?.count ?? 0 }))} />
          </div>
        </Card>
        <Card title="Active tickets by priority">
          <div className="p-4">
            <BarListChart data={PRIORITIES.map((p) => ({ label: PRIORITY_LABEL[p], value: data.activeByPriority.find((r) => r.priority === p)?.count ?? 0 }))} />
          </div>
        </Card>
        <Card title="Staff workload (active tickets)">
          <ul className="divide-y divide-slate-100">
            {data.workload.map((w) => (
              <li key={w.id} className="flex items-center justify-between px-5 py-2.5 text-sm">
                <span className="text-slate-800">
                  {w.name} {w.role === 'ADMIN' && <span className="text-xs text-slate-400">(admin)</span>}
                </span>
                <span className="font-semibold text-slate-900">{w.activeTickets}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Overdue tickets" actions={<Link className="text-sm font-medium text-blue-600" to="/admin/tickets?overdue=true">View all</Link>}>
          {data.overdueTickets.length ? <TicketTable tickets={data.overdueTickets} columns={['reference', 'subject', 'priority', 'assignee', 'sla']} linkFor={(t) => `/admin/tickets/${t.id}`} /> : <EmptyState title="No overdue tickets" text="Every active ticket is within its target." />}
        </Card>
        <Card title="Newest tickets" actions={<Link className="text-sm font-medium text-blue-600" to="/admin/tickets">View all</Link>}>
          <TicketTable tickets={data.recentTickets} columns={['reference', 'subject', 'customer', 'priority', 'status']} linkFor={(t) => `/admin/tickets/${t.id}`} />
        </Card>
      </div>
    </div>
  );
}
