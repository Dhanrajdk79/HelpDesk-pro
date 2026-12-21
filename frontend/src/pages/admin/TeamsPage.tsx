import { Crown, Pencil, Plus, Power, UserMinus, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { ActiveBadge } from '../../components/ui/Badges';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, Field, PageHeader } from '../../components/ui/Layout';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import { ROLE_LABEL } from '../../lib/format';
import type { StaffOption, Team } from '../../lib/types';
import { useApi } from '../../lib/useApi';

export function TeamsPage() {
  const toast = useToast();
  const { data, loading, error, reload, setData } = useApi<Team[]>('/teams?includeInactive=true');
  const staff = useApi<StaffOption[]>('/users/staff?includeAdmins=true');
  const [editing, setEditing] = useState<Team | 'new' | null>(null);
  const [adding, setAdding] = useState<Record<string, string>>({});

  const replace = (team: Team) => setData((list) => list?.map((t) => (t.id === team.id ? team : t)) ?? null);

  const act = async (fn: () => Promise<{ data: Team }>, done: string) => {
    try {
      const r = await fn();
      replace(r.data);
      toast.success(done);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorState message={error ?? 'No data'} onRetry={reload} />;

  return (
    <div>
      <PageHeader
        title="Teams"
        subtitle="Group support staff, choose team leads and route categories to the right team."
        actions={
          <Button onClick={() => setEditing('new')} icon={<Plus className="h-4 w-4" />}>
            New team
          </Button>
        }
      />
      {data.length === 0 ? (
        <Card>
          <EmptyState icon={<UsersRound className="h-6 w-6" />} title="No teams yet" text="Create a team, then add support staff to it." />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {data.map((team) => {
            const memberIds = new Set(team.members.map((m) => m.user.id));
            const candidates = (staff.data ?? []).filter((s) => !memberIds.has(s.id));
            return (
              <Card
                key={team.id}
                title={
                  <span className="flex items-center gap-2">
                    {team.name} <ActiveBadge active={team.isActive} />
                  </span>
                }
                actions={
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(team)} aria-label={`Edit ${team.name}`} icon={<Pencil className="h-4 w-4" />} />
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={team.isActive ? `Deactivate ${team.name}` : `Activate ${team.name}`}
                      title={team.isActive ? 'Deactivate team' : 'Activate team'}
                      onClick={() => void act(() => api.patch<Team>(`/teams/${team.id}`, { isActive: !team.isActive }), team.isActive ? 'Team deactivated.' : 'Team activated.')}
                      icon={<Power className={`h-4 w-4 ${team.isActive ? 'text-red-600' : 'text-emerald-600'}`} />}
                    />
                  </div>
                }
              >
                <div className="px-4 py-3 sm:px-5">
                  <p className="text-sm text-slate-600">{team.description || 'No description.'}</p>
                  <p className="mt-1 text-xs text-slate-400">{team._count?.tickets ?? 0} tickets routed to this team</p>
                </div>
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {team.members.length === 0 && <li className="px-4 py-3 text-sm text-slate-500 sm:px-5">No members yet.</li>}
                  {team.members.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">
                          {m.user.name} {!m.user.isActive && <span className="text-xs font-normal text-slate-400">(inactive)</span>}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {ROLE_LABEL[m.user.role]} · {m.user.email}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => void act(() => api.post<Team>(`/teams/${team.id}/members`, { userId: m.user.id, isLead: !m.isLead }), m.isLead ? `${m.user.name} is no longer a lead.` : `${m.user.name} is now a team lead.`)}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${m.isLead ? 'bg-amber-100 text-amber-800' : 'text-slate-500 hover:bg-slate-100'}`}
                          title={m.isLead ? 'Remove lead role' : 'Make team lead'}
                        >
                          <Crown className="h-3 w-3" /> {m.isLead ? 'Lead' : 'Make lead'}
                        </button>
                        <Button size="sm" variant="ghost" aria-label={`Remove ${m.user.name}`} onClick={() => void act(() => api.delete<Team>(`/teams/${team.id}/members/${m.user.id}`), `${m.user.name} removed from ${team.name}.`)} icon={<UserMinus className="h-4 w-4 text-red-600" />} />
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
                  <select className="input" value={adding[team.id] ?? ''} onChange={(e) => setAdding((a) => ({ ...a, [team.id]: e.target.value }))} aria-label={`Add member to ${team.name}`}>
                    <option value="">Add a staff member…</option>
                    {candidates.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({ROLE_LABEL[s.role]})
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    disabled={!adding[team.id]}
                    onClick={() =>
                      void act(() => api.post<Team>(`/teams/${team.id}/members`, { userId: adding[team.id] }), 'Member added.').then(() => setAdding((a) => ({ ...a, [team.id]: '' })))
                    }
                  >
                    Add
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {editing && (
        <TeamModal
          team={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}

function TeamModal({ team, onClose, onSaved }: { team: Team | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(team?.name ?? '');
  const [description, setDescription] = useState(team?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (name.trim().length < 2) return setError('Enter a team name (at least 2 characters).');
    setSaving(true);
    setError(null);
    try {
      if (team) await api.patch(`/teams/${team.id}`, { name, description });
      else await api.post('/teams', { name, description });
      toast.success(team ? 'Team updated.' : 'Team created.');
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      title={team ? `Edit ${team.name}` : 'New team'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}
        <Field label="Team name" htmlFor="t-name">
          <input id="t-name" className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Description (optional)" htmlFor="t-desc">
          <textarea id="t-desc" className="input" rows={3} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
