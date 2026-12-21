import { Filter, PlusCircle, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TicketTable, type Column } from '../../components/tickets/TicketTable';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, PageHeader, Pagination } from '../../components/ui/Layout';
import { useUser } from '../../context/AuthContext';
import { query } from '../../lib/api';
import { PRIORITY_LABEL, STATUS_LABEL, ticketPath } from '../../lib/format';
import { PRIORITIES, STATUSES, type Category, type Paginated, type StaffOption, type Team, type Ticket } from '../../lib/types';
import { useApi } from '../../lib/useApi';

export type ListMode = 'customer' | 'queue' | 'mine' | 'unassigned' | 'overdue' | 'admin';

const MODES: Record<ListMode, { title: string; subtitle: string; preset: Record<string, string> }> = {
  customer: { title: 'My Tickets', subtitle: 'All support requests you have raised.', preset: {} },
  queue: { title: 'Ticket Queue', subtitle: 'Tickets for your teams, newest first.', preset: {} },
  mine: { title: 'Assigned to Me', subtitle: 'Active tickets you own.', preset: { assignedTo: 'me', status: 'ASSIGNED,IN_PROGRESS,WAITING_FOR_CUSTOMER' } },
  unassigned: { title: 'Unassigned Tickets', subtitle: 'Claim a ticket to start working on it.', preset: { assignedTo: 'unassigned', status: 'OPEN,ASSIGNED,IN_PROGRESS,WAITING_FOR_CUSTOMER' } },
  overdue: { title: 'Overdue Tickets', subtitle: 'Active tickets past their resolution target.', preset: { overdue: 'true' } },
  admin: { title: 'All Tickets', subtitle: 'Every ticket in the system.', preset: {} },
};

const FILTER_KEYS = ['search', 'status', 'priority', 'categoryId', 'teamId', 'assignedTo', 'overdue', 'dueFrom', 'dueTo', 'createdFrom', 'createdTo'];

export function TicketListPage({ mode }: { mode: ListMode }) {
  const user = useUser();
  const staff = user.role !== 'CUSTOMER';
  const cfg = MODES[mode];
  const [params, setParams] = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState(params.get('search') ?? '');

  const page = Number(params.get('page') ?? 1);
  const sortBy = params.get('sortBy') ?? (mode === 'overdue' ? 'dueAt' : 'createdAt');
  const sortOrder = (params.get('sortOrder') as 'asc' | 'desc') ?? (mode === 'overdue' ? 'asc' : 'desc');

  // Preset filters (e.g. "Assigned to me") are fixed for that page.
  const effective: Record<string, string> = { ...Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ''])), ...cfg.preset };
  const qs = query({ ...effective, page, pageSize: 10, sortBy, sortOrder });

  const { data, loading, error, reload } = useApi<Paginated<Ticket>>(`/tickets${qs}`);
  const { data: categories } = useApi<Category[]>('/categories');
  const { data: teams } = useApi<Team[]>(staff ? '/teams' : null);
  const { data: staffList } = useApi<StaffOption[]>(staff ? '/users/staff' : null);

  // Debounced search box
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('search') ?? '') !== search) update({ search });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function update(changes: Record<string, string | number | undefined>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, String(v));
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  }

  const onSort = (field: string) => update({ sortBy: field, sortOrder: sortBy === field && sortOrder === 'desc' ? 'asc' : 'desc' });

  const columns: Column[] = useMemo(
    () => (staff ? ['reference', 'subject', 'customer', 'category', 'priority', 'status', 'assignee', 'due', 'sla', 'created'] : ['reference', 'subject', 'category', 'priority', 'status', 'team', 'created', 'updated']),
    [staff],
  );

  const activeFilters = FILTER_KEYS.filter((k) => k !== 'search' && params.get(k) && !(k in cfg.preset)).length;
  const presetLocked = (k: string) => k in cfg.preset;

  return (
    <div>
      <PageHeader
        title={cfg.title}
        subtitle={cfg.subtitle}
        actions={
          user.role === 'CUSTOMER' ? (
            <Link to="/customer/tickets/new">
              <Button icon={<PlusCircle className="h-4 w-4" />}>Create ticket</Button>
            </Link>
          ) : user.role === 'ADMIN' && mode === 'admin' ? (
            <Link to="/admin/tickets/new">
              <Button icon={<PlusCircle className="h-4 w-4" />}>Ticket for a customer</Button>
            </Link>
          ) : undefined
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input aria-label="Search tickets" className="input pl-9" placeholder={staff ? 'Search reference, subject or customer…' : 'Search by reference or subject…'} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {!presetLocked('status') && (
            <select aria-label="Filter by status" className="input sm:w-48" value={params.get('status') ?? ''} onChange={(e) => update({ status: e.target.value })}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          )}
          <Button variant="secondary" onClick={() => setShowFilters((v) => !v)} icon={<Filter className="h-4 w-4" />}>
            Filters{activeFilters ? ` (${activeFilters})` : ''}
          </Button>
        </div>

        {showFilters && (
          <div className="grid gap-3 border-b border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm">
              <span className="label">Priority</span>
              <select className="input" value={params.get('priority') ?? ''} onChange={(e) => update({ priority: e.target.value })}>
                <option value="">Any priority</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="label">Category</span>
              <select className="input" value={params.get('categoryId') ?? ''} onChange={(e) => update({ categoryId: e.target.value })}>
                <option value="">Any category</option>
                {categories?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {staff && (
              <>
                <label className="text-sm">
                  <span className="label">Team</span>
                  <select className="input" value={params.get('teamId') ?? ''} onChange={(e) => update({ teamId: e.target.value })}>
                    <option value="">Any team</option>
                    {teams?.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!presetLocked('assignedTo') && (
                  <label className="text-sm">
                    <span className="label">Assigned employee</span>
                    <select className="input" value={params.get('assignedTo') ?? ''} onChange={(e) => update({ assignedTo: e.target.value })}>
                      <option value="">Anyone</option>
                      <option value="me">Me</option>
                      <option value="unassigned">Unassigned</option>
                      {staffList?.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!presetLocked('overdue') && (
                  <label className="text-sm">
                    <span className="label">Overdue</span>
                    <select className="input" value={params.get('overdue') ?? ''} onChange={(e) => update({ overdue: e.target.value })}>
                      <option value="">Any</option>
                      <option value="true">Overdue only</option>
                      <option value="false">Not overdue</option>
                    </select>
                  </label>
                )}
                <label className="text-sm">
                  <span className="label">Due from</span>
                  <input type="date" className="input" value={params.get('dueFrom') ?? ''} onChange={(e) => update({ dueFrom: e.target.value })} />
                </label>
                <label className="text-sm">
                  <span className="label">Due to</span>
                  <input type="date" className="input" value={params.get('dueTo') ?? ''} onChange={(e) => update({ dueTo: e.target.value })} />
                </label>
              </>
            )}
            <label className="text-sm">
              <span className="label">Created from</span>
              <input type="date" className="input" value={params.get('createdFrom') ?? ''} onChange={(e) => update({ createdFrom: e.target.value })} />
            </label>
            <label className="text-sm">
              <span className="label">Created to</span>
              <input type="date" className="input" value={params.get('createdTo') ?? ''} onChange={(e) => update({ createdTo: e.target.value })} />
            </label>
            <div className="flex items-end">
              <Button
                variant="ghost"
                icon={<RotateCcw className="h-4 w-4" />}
                onClick={() => {
                  setSearch('');
                  setParams(new URLSearchParams(), { replace: true });
                }}
              >
                Clear filters
              </Button>
            </div>
          </div>
        )}

        {loading && !data ? (
          <Spinner label="Loading tickets…" />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            title={search || activeFilters ? 'No tickets match your search' : 'No tickets here yet'}
            text={search || activeFilters ? 'Try different words or clear the filters.' : user.role === 'CUSTOMER' ? 'When you raise a support request it will show up here.' : 'Nothing needs your attention right now.'}
            action={
              user.role === 'CUSTOMER' && !search && !activeFilters ? (
                <Link to="/customer/tickets/new">
                  <Button icon={<PlusCircle className="h-4 w-4" />}>Create your first ticket</Button>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className={loading ? 'opacity-60 transition' : ''}>
            <TicketTable tickets={data.data} columns={columns} linkFor={(t) => ticketPath(user.role, t.id)} sortBy={sortBy} sortOrder={sortOrder} onSort={onSort} />
            <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={(p) => update({ page: p })} />
          </div>
        )}
      </Card>
    </div>
  );
}
