import { CheckCircle2, Clock, History, Lock, MessageSquare, Pencil, PlayCircle, RotateCcw, UserCheck, Users, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ConversationTimeline, ReplyBox } from '../../components/tickets/Conversation';
import { AttachmentList } from '../../components/tickets/AttachmentList';
import { HistoryTimeline } from '../../components/tickets/HistoryTimeline';
import { PriorityBadge, SlaBadge, StatusBadge } from '../../components/ui/Badges';
import { Button } from '../../components/ui/Button';
import { ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, Field, PageHeader } from '../../components/ui/Layout';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { useUser } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import { PRIORITY_LABEL, formatDateTime } from '../../lib/format';
import { PRIORITIES, type AppSettings, type AssignmentRow, type Attachment, type Category, type HistoryEvent, type Message, type StaffOption, type Status, type Team, type Ticket } from '../../lib/types';
import { useApi } from '../../lib/useApi';

type Tab = 'conversation' | 'history' | 'assignments';

function toLocalInput(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60_000).toISOString().slice(0, 16);
}

export function TicketDetailsPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const toast = useToast();
  const staff = user.role !== 'CUSTOMER';
  const admin = user.role === 'ADMIN';
  const [tab, setTab] = useState<Tab>('conversation');

  const ticketQ = useApi<Ticket>(`/tickets/${id}`, [id]);
  const messagesQ = useApi<Message[]>(`/tickets/${id}/messages`, [id]);
  const historyQ = useApi<HistoryEvent[]>(`/tickets/${id}/history`, [id]);
  const attachmentsQ = useApi<Attachment[]>(`/tickets/${id}/attachments`, [id]);
  const assignmentsQ = useApi<AssignmentRow[]>(staff ? `/tickets/${id}/assignments` : null, [id]);
  const settingsQ = useApi<AppSettings>('/settings');
  const staffQ = useApi<StaffOption[]>(staff ? '/users/staff' : null);
  const teamsQ = useApi<Team[]>(staff ? '/teams' : null);
  const categoriesQ = useApi<Category[]>(staff ? '/categories' : null);

  const [busy, setBusy] = useState<string | null>(null);
  const [modal, setModal] = useState<null | 'resolve' | 'reopen' | 'close' | 'adminClose' | 'edit' | 'waiting'>(null);
  const [text, setText] = useState('');
  const [edit, setEdit] = useState({ subject: '', description: '' });
  const [assign, setAssign] = useState<{ teamId: string; assigneeId: string; reason: string }>({ teamId: '', assigneeId: '', reason: '' });

  const t = ticketQ.data;
  const reloadAll = () => {
    void ticketQ.reload();
    void messagesQ.reload();
    void historyQ.reload();
    void attachmentsQ.reload();
    if (staff) void assignmentsQ.reload();
    window.dispatchEvent(new Event('notifications:changed'));
  };

  const run = async (key: string, fn: () => Promise<unknown>, success: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(success);
      setModal(null);
      setText('');
      reloadAll();
    } catch (e) {
      toast.error(errorMessage(e));
      if ((e as { response?: { status?: number } }).response?.status === 409) reloadAll();
    } finally {
      setBusy(null);
    }
  };

  const ticketFiles = useMemo(() => (attachmentsQ.data ?? []).filter((a) => !a.messageId), [attachmentsQ.data]);
  const isLead = !!t?.team && user.memberships.some((m) => m.isLead && m.team.id === t.team!.id);
  const canAssignOthers = admin || isLead || (!!t && !t.team && user.memberships.some((m) => m.isLead));
  const active = !!t && !['RESOLVED', 'CLOSED'].includes(t.status);

  if (ticketQ.loading && !t) return <Spinner label="Loading ticket…" />;
  if (ticketQ.error || !t) return <ErrorState message={ticketQ.error ?? 'Ticket not found'} onRetry={ticketQ.reload} />;

  const settings = settingsQ.data;
  const reopenDeadline = t.resolvedAt && settings ? new Date(new Date(t.resolvedAt).getTime() + settings.reopenWindowDays * 86_400_000) : null;
  const customerCanReopen = user.role === 'CUSTOMER' && t.status === 'RESOLVED' && !!settings?.customerReopenAllowed && !!reopenDeadline && reopenDeadline > new Date() && t.reopenCount < (settings?.maxReopens ?? 0);
  const customerCanEdit = user.role === 'CUSTOMER' && t.status === 'OPEN' && !!settings?.customerCanEditOpenTicket && !(messagesQ.data ?? []).some((m) => m.sender.role !== 'CUSTOMER');

  const staffForTeam = (staffQ.data ?? []).filter((s) => {
    const teamId = assign.teamId || t.team?.id;
    if (!teamId) return true;
    return s.role === 'ADMIN' || s.memberships.some((m) => m.team.id === teamId);
  });

  const setStatus = (status: Status, extra: Record<string, string> = {}) =>
    run(`status-${status}`, () => api.post(`/tickets/${t.id}/status`, { status, expectedUpdatedAt: t.updatedAt, ...extra }), 'Status updated');

  const replyBlocked = t.status === 'CLOSED' ? 'This ticket is closed. Create a new ticket if you need more help.' : null;

  return (
    <div>
      <PageHeader
        back={{ to: user.role === 'CUSTOMER' ? '/customer/tickets' : user.role === 'ADMIN' ? '/admin/tickets' : '/staff/queue', label: 'Back to tickets' }}
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono text-base text-blue-600 sm:text-lg">{t.reference}</span>
            <span>{t.subject}</span>
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={t.status} />
            <PriorityBadge priority={t.priority} />
            {staff && <SlaBadge sla={t.sla} />}
            <span className="text-slate-400">Opened {formatDateTime(t.createdAt)}</span>
          </span>
        }
        actions={
          <>
            {customerCanEdit && (
              <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => { setEdit({ subject: t.subject, description: t.description }); setModal('edit'); }}>
                Edit
              </Button>
            )}
            {admin && t.status !== 'CLOSED' && (
              <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => { setEdit({ subject: t.subject, description: t.description }); setModal('edit'); }}>
                Edit text
              </Button>
            )}
          </>
        }
      />

      {t.status === 'RESOLVED' && (
        <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div className="flex-1">
              <p className="font-medium text-emerald-900">This ticket was resolved on {formatDateTime(t.resolvedAt)}</p>
              {t.resolutionSummary && <p className="mt-1 whitespace-pre-wrap text-sm text-emerald-800">{t.resolutionSummary}</p>}
              {user.role === 'CUSTOMER' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="success" size="sm" onClick={() => setModal('close')}>
                    Yes, it is fixed — close ticket
                  </Button>
                  {customerCanReopen ? (
                    <Button variant="secondary" size="sm" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setModal('reopen')}>
                      Reopen ticket
                    </Button>
                  ) : (
                    <p className="text-xs text-emerald-800">The reopen window has passed or the reopen limit was reached. Create a new ticket if the problem continues.</p>
                  )}
                  {customerCanReopen && reopenDeadline && <span className="self-center text-xs text-emerald-700">You can reopen until {formatDateTime(reopenDeadline.toISOString())}.</span>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Description">
            <div className="px-4 py-4 sm:px-5">
              <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{t.description}</p>
              <AttachmentList attachments={ticketFiles} />
            </div>
          </Card>

          <div>
            <div className="mb-3 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
              {([
                ['conversation', 'Conversation', MessageSquare],
                ['history', 'History', History],
                ...(staff ? [['assignments', 'Assignments', Users]] : []),
              ] as [Tab, string, typeof History][]).map(([key, label, Icon]) => (
                <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium ${tab === key ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>

            {tab === 'conversation' && (
              <div className="space-y-4">
                {messagesQ.loading && !messagesQ.data ? <Spinner /> : messagesQ.error ? <ErrorState message={messagesQ.error} onRetry={messagesQ.reload} /> : <ConversationTimeline messages={messagesQ.data ?? []} />}
                <ReplyBox ticketId={t.id} role={user.role} disabledReason={replyBlocked} onSent={reloadAll} />
              </div>
            )}
            {tab === 'history' && <Card><div className="p-5">{historyQ.loading && !historyQ.data ? <Spinner /> : <HistoryTimeline events={historyQ.data ?? []} />}</div></Card>}
            {tab === 'assignments' && (
              <Card>
                {!assignmentsQ.data?.length ? (
                  <p className="p-5 text-sm text-slate-500">This ticket has never been assigned.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {assignmentsQ.data.map((a) => (
                      <li key={a.id} className="px-5 py-3 text-sm">
                        <p className="text-slate-800">
                          <span className="font-medium">{a.fromUser?.name ?? 'Unassigned'}</span> → <span className="font-medium">{a.toUser?.name ?? 'Unassigned'}</span>
                          {a.fromTeam?.id !== a.toTeam?.id && <span className="text-slate-500"> · team {a.fromTeam?.name ?? 'none'} → {a.toTeam?.name ?? 'none'}</span>}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatDateTime(a.createdAt)} · by {a.assignedBy.name}
                          {a.reason && ` · "${a.reason}"`}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>
        </div>

        <aside className="space-y-6">
          <Card title="Details">
            <dl className="divide-y divide-slate-100 text-sm">
              {[
                ['Category', t.category.name],
                ['Team', t.team?.name ?? '—'],
                ['Assigned to', t.assignedTo?.name ?? 'Not assigned yet'],
                ...(staff && t.customer ? [['Customer', `${t.customer.name} (${t.customer.email})`]] : []),
                ...(staff && t.customer?.phone ? [['Phone', t.customer.phone]] : []),
                ['Created', formatDateTime(t.createdAt)],
                ['Last updated', formatDateTime(t.updatedAt)],
                ...(staff
                  ? [
                      ['First response due', formatDateTime(t.firstResponseDueAt)],
                      ['First response', t.firstResponseAt ? formatDateTime(t.firstResponseAt) : t.sla?.firstResponseBreached ? 'Missed target' : 'Not yet'],
                      ['Resolution due', `${formatDateTime(t.dueAt)}${t.manualDueDate ? ' (manual)' : ''}`],
                    ]
                  : []),
                ['Resolved', formatDateTime(t.resolvedAt)],
                ['Closed', formatDateTime(t.closedAt)],
                ...(t.reopenCount ? [['Reopened', `${t.reopenCount} time(s)`]] : []),
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-5 py-2.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-right font-medium text-slate-800 [overflow-wrap:anywhere]">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>

          {staff && (
            <Card title="Actions">
              <div className="space-y-5 p-5">
                {/* Status */}
                <div className="flex flex-wrap gap-2">
                  {t.status === 'ASSIGNED' && (
                    <Button size="sm" icon={<PlayCircle className="h-4 w-4" />} loading={busy === 'status-IN_PROGRESS'} onClick={() => setStatus('IN_PROGRESS')}>
                      Start work
                    </Button>
                  )}
                  {t.status === 'WAITING_FOR_CUSTOMER' && (
                    <Button size="sm" variant="secondary" icon={<PlayCircle className="h-4 w-4" />} loading={busy === 'status-IN_PROGRESS'} onClick={() => setStatus('IN_PROGRESS')}>
                      Back to in progress
                    </Button>
                  )}
                  {t.status === 'IN_PROGRESS' && (
                    <Button size="sm" variant="secondary" icon={<Clock className="h-4 w-4" />} onClick={() => setModal('waiting')}>
                      Wait for customer
                    </Button>
                  )}
                  {(t.status === 'IN_PROGRESS' || t.status === 'WAITING_FOR_CUSTOMER') && (
                    <Button size="sm" variant="success" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setModal('resolve')}>
                      Resolve
                    </Button>
                  )}
                  {t.status === 'RESOLVED' && (
                    <>
                      <Button size="sm" variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setModal('reopen')}>
                        Reopen
                      </Button>
                      <Button size="sm" variant="secondary" icon={<XCircle className="h-4 w-4" />} loading={busy === 'status-CLOSED'} onClick={() => setStatus('CLOSED')}>
                        Close
                      </Button>
                    </>
                  )}
                  {admin && (t.status === 'OPEN' || t.status === 'ASSIGNED') && (
                    <Button size="sm" variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setModal('adminClose')}>
                      Close as duplicate/spam
                    </Button>
                  )}
                  {t.status === 'CLOSED' && <p className="text-sm text-slate-500">Closed tickets are final. You can still add internal notes.</p>}
                </div>

                {/* Assignment */}
                {active && (
                  <div className="space-y-2 border-t border-slate-100 pt-4">
                    <p className="text-sm font-medium text-slate-700">Assignment</p>
                    {!t.assignedTo && (
                      <Button size="sm" variant="secondary" className="w-full" icon={<UserCheck className="h-4 w-4" />} loading={busy === 'claim'} onClick={() => run('claim', () => api.post(`/tickets/${t.id}/assign`, { assigneeId: user.id }), 'You are now assigned to this ticket')}>
                        Assign to me
                      </Button>
                    )}
                    {canAssignOthers ? (
                      <>
                        <select aria-label="Team" className="input" value={assign.teamId || t.team?.id || ''} onChange={(e) => setAssign({ ...assign, teamId: e.target.value, assigneeId: '' })}>
                          <option value="">No team</option>
                          {(teamsQ.data ?? []).map((tm) => (
                            <option key={tm.id} value={tm.id}>
                              {tm.name}
                            </option>
                          ))}
                        </select>
                        <select aria-label="Assignee" className="input" value={assign.assigneeId} onChange={(e) => setAssign({ ...assign, assigneeId: e.target.value })}>
                          <option value="">Choose a person…</option>
                          {t.assignedTo && <option value="__none">Unassign (back to queue)</option>}
                          {staffForTeam.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                              {s.role === 'ADMIN' ? ' (admin)' : ''}
                              {s.id === t.assignedTo?.id ? ' · current' : ''}
                            </option>
                          ))}
                        </select>
                        {t.assignedTo && <input className="input" placeholder="Reason (required when reassigning)" value={assign.reason} onChange={(e) => setAssign({ ...assign, reason: e.target.value })} maxLength={500} />}
                        <Button
                          size="sm"
                          className="w-full"
                          disabled={!assign.assigneeId && !(assign.teamId && assign.teamId !== t.team?.id)}
                          loading={busy === 'assign'}
                          onClick={() =>
                            run(
                              'assign',
                              () =>
                                api.post(`/tickets/${t.id}/assign`, {
                                  assigneeId: assign.assigneeId === '__none' ? null : assign.assigneeId || (t.assignedTo?.id ?? null),
                                  ...(assign.teamId && assign.teamId !== t.team?.id ? { teamId: assign.teamId } : {}),
                                  ...(assign.reason ? { reason: assign.reason } : {}),
                                }),
                              'Assignment updated',
                            ).then(() => setAssign({ teamId: '', assigneeId: '', reason: '' }))
                          }
                        >
                          Save assignment
                        </Button>
                      </>
                    ) : (
                      <p className="flex items-start gap-1.5 text-xs text-slate-500">
                        <Lock className="mt-0.5 h-3 w-3" /> Only team leads and administrators can assign tickets to other people.
                      </p>
                    )}
                  </div>
                )}

                {/* Fields */}
                {t.status !== 'CLOSED' && (
                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <Field label="Priority" htmlFor="priority">
                      <select id="priority" className="input" value={t.priority} disabled={busy === 'priority'} onChange={(e) => run('priority', () => api.patch(`/tickets/${t.id}`, { priority: e.target.value, expectedUpdatedAt: t.updatedAt }), 'Priority updated')}>
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {PRIORITY_LABEL[p]}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Category" htmlFor="category">
                      <select id="category" className="input" value={t.category.id} disabled={busy === 'category'} onChange={(e) => run('category', () => api.patch(`/tickets/${t.id}`, { categoryId: e.target.value, expectedUpdatedAt: t.updatedAt }), 'Category updated')}>
                        {!(categoriesQ.data ?? []).some((c) => c.id === t.category.id) && <option value={t.category.id}>{t.category.name}</option>}
                        {(categoriesQ.data ?? []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Resolution due date" htmlFor="due" hint={t.manualDueDate ? 'Set manually' : 'Calculated from the SLA target'}>
                      <div className="flex gap-2">
                        <input
                          id="due"
                          type="datetime-local"
                          className="input"
                          defaultValue={toLocalInput(t.dueAt)}
                          key={t.dueAt ?? 'none'}
                          onBlur={(e) => {
                            if (!e.target.value || e.target.value === toLocalInput(t.dueAt)) return;
                            void run('due', () => api.patch(`/tickets/${t.id}`, { dueAt: new Date(e.target.value).toISOString(), expectedUpdatedAt: t.updatedAt }), 'Due date updated');
                          }}
                        />
                        {t.manualDueDate && (
                          <Button size="sm" variant="ghost" title="Reset to SLA" onClick={() => run('due', () => api.patch(`/tickets/${t.id}`, { dueAt: null }), 'Due date reset to SLA target')}>
                            Reset
                          </Button>
                        )}
                      </div>
                    </Field>
                  </div>
                )}
              </div>
            </Card>
          )}
        </aside>
      </div>

      {/* Modals */}
      <Modal
        open={modal === 'resolve'}
        title="Resolve ticket"
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button variant="success" loading={busy === 'status-RESOLVED'} disabled={text.trim().length < 10} onClick={() => setStatus('RESOLVED', { resolutionSummary: text.trim() })}>
              Resolve
            </Button>
          </>
        }
      >
        <Field label="Resolution summary (sent to the customer)" htmlFor="summary" hint="At least 10 characters">
          <textarea id="summary" rows={4} className="input" value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      </Modal>

      <Modal
        open={modal === 'waiting'}
        title="Wait for the customer"
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button loading={busy === 'status-WAITING_FOR_CUSTOMER'} onClick={() => setStatus('WAITING_FOR_CUSTOMER', text.trim() ? { note: text.trim() } : {})}>
              Set waiting
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">Use this after asking the customer a question. Their reply moves the ticket back to In progress automatically.</p>
        <Field label="Internal note for the history (optional)" htmlFor="waitnote">
          <input id="waitnote" className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
        </Field>
      </Modal>

      <Modal
        open={modal === 'reopen'}
        title="Reopen ticket"
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button loading={busy === 'reopen'} disabled={text.trim().length < 5} onClick={() => run('reopen', () => api.post(`/tickets/${t.id}/reopen`, { reason: text.trim() }), 'Ticket reopened')}>
              Reopen
            </Button>
          </>
        }
      >
        <Field label="Why are you reopening this ticket?" htmlFor="reason" hint="This is added to the conversation.">
          <textarea id="reason" rows={3} className="input" value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      </Modal>

      <ConfirmDialog
        open={modal === 'close'}
        title="Close this ticket?"
        message="Closing confirms the problem is solved. Closed tickets cannot be reopened; you would need to create a new ticket."
        confirmLabel="Close ticket"
        loading={busy === 'close'}
        onCancel={() => setModal(null)}
        onConfirm={() => run('close', () => api.post(`/tickets/${t.id}/close`), 'Ticket closed. Thank you!')}
      />

      <Modal
        open={modal === 'adminClose'}
        title="Close unresolved ticket"
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button variant="danger" loading={busy === 'status-CLOSED'} disabled={text.trim().length < 5} onClick={() => setStatus('CLOSED', { note: text.trim() })}>
              Close ticket
            </Button>
          </>
        }
      >
        <Field label="Reason (e.g. duplicate of TKT-…, spam)" htmlFor="closereason">
          <input id="closereason" className="input" value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      </Modal>

      <Modal
        open={modal === 'edit'}
        title="Edit ticket"
        size="lg"
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button
              loading={busy === 'edit'}
              disabled={edit.subject.trim().length < 5 || edit.description.trim().length < 10}
              onClick={() => run('edit', () => api.patch(`/tickets/${t.id}`, { subject: edit.subject.trim(), description: edit.description.trim(), expectedUpdatedAt: t.updatedAt }), 'Ticket updated')}
            >
              Save changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Subject" htmlFor="esubject">
            <input id="esubject" className="input" value={edit.subject} maxLength={150} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} />
          </Field>
          <Field label="Description" htmlFor="edesc">
            <textarea id="edesc" rows={6} className="input" value={edit.description} maxLength={5000} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
