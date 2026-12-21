import { AlarmClock, CheckCircle2, Inbox, ListTodo, MessageCircleQuestion, Siren, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { TicketTable } from '../../components/tickets/TicketTable';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, PageHeader, StatCard } from '../../components/ui/Layout';
import { useUser } from '../../context/AuthContext';
import type { Ticket } from '../../lib/types';
import { useApi } from '../../lib/useApi';

interface Data {
  cards: { assignedToMe: number; unassigned: number; open: number; urgent: number; overdue: number; waitingForCustomer: number; resolvedToday: number };
  myTickets: Ticket[];
  unassignedTickets: Ticket[];
}

export function StaffDashboard() {
  const user = useUser();
  const { data, loading, error, reload } = useApi<Data>('/dashboard');
  if (loading && !data) return <Spinner label="Loading your queue…" />;
  if (error || !data) return <ErrorState message={error ?? 'No data'} onRetry={reload} />;
  const c = data.cards;
  const teams = user.memberships.map((m) => `${m.team.name}${m.isLead ? ' (lead)' : ''}`).join(', ');
  return (
    <div>
      <PageHeader title="Support dashboard" subtitle={teams ? `Your teams: ${teams}` : 'You are not in a team yet.'} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Assigned to me" value={c.assignedToMe} icon={<UserCheck className="h-5 w-5" />} tone="blue" to="/staff/mine" />
        <StatCard label="Unassigned" value={c.unassigned} icon={<Inbox className="h-5 w-5" />} tone="slate" to="/staff/unassigned" />
        <StatCard label="Open" value={c.open} icon={<ListTodo className="h-5 w-5" />} tone="indigo" to="/staff/queue?status=OPEN" hint="All active" />
        <StatCard label="Urgent" value={c.urgent} icon={<Siren className="h-5 w-5" />} tone="red" to="/staff/queue?priority=URGENT" />
        <StatCard label="Overdue" value={c.overdue} icon={<AlarmClock className="h-5 w-5" />} tone="red" to="/staff/overdue" />
        <StatCard label="Waiting for customer" value={c.waitingForCustomer} icon={<MessageCircleQuestion className="h-5 w-5" />} tone="amber" to="/staff/queue?status=WAITING_FOR_CUSTOMER" />
        <StatCard label="Resolved today" value={c.resolvedToday} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="My active tickets (soonest due first)" actions={<Link className="text-sm font-medium text-blue-600" to="/staff/mine">View all</Link>}>
          {data.myTickets.length ? <TicketTable tickets={data.myTickets} columns={['reference', 'subject', 'priority', 'status', 'sla']} linkFor={(t) => `/staff/tickets/${t.id}`} /> : <EmptyState title="Nothing assigned to you" text="Claim a ticket from the unassigned queue." />}
        </Card>
        <Card title="Waiting to be picked up" actions={<Link className="text-sm font-medium text-blue-600" to="/staff/unassigned">View all</Link>}>
          {data.unassignedTickets.length ? <TicketTable tickets={data.unassignedTickets} columns={['reference', 'subject', 'priority', 'team', 'sla']} linkFor={(t) => `/staff/tickets/${t.id}`} /> : <EmptyState title="The queue is empty" text="Every ticket has an owner." />}
        </Card>
      </div>
    </div>
  );
}
