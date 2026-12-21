import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, PageHeader, Pagination } from '../../components/ui/Layout';
import { useUser } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage, query } from '../../lib/api';
import { formatDateTime, ticketPath, timeAgo } from '../../lib/format';
import type { Notification, Paginated } from '../../lib/types';
import { useApi } from '../../lib/useApi';

const changed = () => window.dispatchEvent(new Event('notifications:changed'));

/** In-app notifications (the free replacement for email and SMS). */
export function NotificationsPage() {
  const user = useUser();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { data, loading, error, reload, setData } = useApi<Paginated<Notification>>(`/notifications${query({ page, pageSize: 20, unread: unreadOnly || undefined })}`);
  const [busy, setBusy] = useState(false);

  const markRead = async (n: Notification) => {
    if (n.isRead) return;
    try {
      await api.patch(`/notifications/${n.id}/read`);
      setData((d) => (d ? { ...d, data: d.data.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) } : d));
      changed();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const markAll = async () => {
    setBusy(true);
    try {
      const r = await api.patch<{ updated: number }>('/notifications/read-all');
      toast.success(r.data.updated ? `${r.data.updated} notification${r.data.updated === 1 ? '' : 's'} marked as read.` : 'Everything was already read.');
      changed();
      void reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Updates about your tickets. They are shown here in the app; no email or SMS is sent."
        actions={
          <Button variant="secondary" onClick={markAll} loading={busy} icon={<CheckCheck className="h-4 w-4" />}>
            Mark all as read
          </Button>
        }
      />
      <Card
        title={
          <div className="flex gap-1" role="tablist">
            {[false, true].map((u) => (
              <button
                key={String(u)}
                role="tab"
                aria-selected={unreadOnly === u}
                onClick={() => {
                  setUnreadOnly(u);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1 text-sm ${unreadOnly === u ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {u ? 'Unread' : 'All'}
              </button>
            ))}
          </div>
        }
      >
        {loading && !data ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon={<Bell className="h-6 w-6" />} title={unreadOnly ? 'No unread notifications' : 'No notifications yet'} text="You will see ticket updates here." />
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {data.data.map((n) => (
                <li key={n.id} className={`flex gap-3 px-4 py-3 sm:px-5 ${n.isRead ? '' : 'bg-blue-50/50'}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-blue-600'}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className={`text-sm ${n.isRead ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>{n.title}</p>
                      <time className="text-xs text-slate-400" title={formatDateTime(n.createdAt)} dateTime={n.createdAt}>
                        {timeAgo(n.createdAt)}
                      </time>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                    <div className="mt-1 flex gap-3 text-xs">
                      {n.ticket && (
                        <Link to={ticketPath(user.role, n.ticket.id)} onClick={() => void markRead(n)} className="font-medium text-blue-600 hover:underline">
                          Open {n.ticket.reference}
                        </Link>
                      )}
                      {!n.isRead && (
                        <button onClick={() => void markRead(n)} className="text-slate-500 hover:text-slate-800">
                          Mark as read
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            {data.meta.totalPages > 1 && <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={setPage} />}
          </>
        )}
      </Card>
    </div>
  );
}
