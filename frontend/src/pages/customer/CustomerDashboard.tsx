import { CheckCircle2, Clock, Inbox, MessageCircleQuestion, PlusCircle, Ticket as TicketIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { TicketTable } from '../../components/tickets/TicketTable';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, PageHeader, StatCard } from '../../components/ui/Layout';
import { useUser } from '../../context/AuthContext';
import type { Ticket } from '../../lib/types';
import { useApi } from '../../lib/useApi';

interface Data {
  cards: { total: number; open: number; inProgress: number; waitingForResponse: number; resolved: number; closed: number };
  recentTickets: Ticket[];
}

export function CustomerDashboard() {
  const user = useUser();
  const { data, loading, error, reload } = useApi<Data>('/dashboard');
  if (loading && !data) return <Spinner label="Loading your dashboard…" />;
  if (error || !data) return <ErrorState message={error ?? 'No data'} onRetry={reload} />;
  const c = data.cards;
  return (
    <div>
      <PageHeader
        title={`Hello, ${user.name.split(' ')[0]}`}
        subtitle="Here is the status of your support requests."
        actions={
          <Link to="/customer/tickets/new">
            <Button icon={<PlusCircle className="h-4 w-4" />}>Create ticket</Button>
          </Link>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Total tickets" value={c.total} icon={<TicketIcon className="h-5 w-5" />} tone="slate" to="/customer/tickets" />
        <StatCard label="Open" value={c.open} icon={<Inbox className="h-5 w-5" />} tone="blue" to="/customer/tickets?status=OPEN" hint="Open or assigned" />
        <StatCard label="In progress" value={c.inProgress} icon={<Clock className="h-5 w-5" />} tone="violet" to="/customer/tickets?status=IN_PROGRESS" />
        <StatCard label="Waiting for your response" value={c.waitingForResponse} icon={<MessageCircleQuestion className="h-5 w-5" />} tone="amber" to="/customer/tickets?status=WAITING_FOR_CUSTOMER" />
        <StatCard label="Resolved" value={c.resolved} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" to="/customer/tickets?status=RESOLVED" hint={`${c.closed} closed`} />
      </div>
      {c.waitingForResponse > 0 && (
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {c.waitingForResponse} ticket{c.waitingForResponse > 1 ? 's are' : ' is'} waiting for your reply. Replying moves the ticket back to our team.
        </div>
      )}
      <Card title="Recent activity" className="mt-6" actions={<Link className="text-sm font-medium text-blue-600 hover:text-blue-700" to="/customer/tickets">View all</Link>}>
        {data.recentTickets.length === 0 ? (
          <EmptyState title="No tickets yet" text="Need help? Create your first support ticket." action={<Link to="/customer/tickets/new"><Button icon={<PlusCircle className="h-4 w-4" />}>Create ticket</Button></Link>} />
        ) : (
          <TicketTable tickets={data.recentTickets} columns={['reference', 'subject', 'category', 'priority', 'status', 'updated']} linkFor={(t) => `/customer/tickets/${t.id}`} />
        )}
      </Card>
    </div>
  );
}
