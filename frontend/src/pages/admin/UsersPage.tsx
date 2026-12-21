import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Pencil, Plus, Power, Search, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { ActiveBadge } from '../../components/ui/Badges';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, Field, PageHeader, Pagination } from '../../components/ui/Layout';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { useUser } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage, query } from '../../lib/api';
import { formatDateTime, ROLE_LABEL } from '../../lib/format';
import type { Paginated, Role, Team, User } from '../../lib/types';
import { useApi } from '../../lib/useApi';
import { passwordSchema, phoneSchema } from '../../lib/validation';

const ROLES: Role[] = ['CUSTOMER', 'SUPPORT_STAFF', 'ADMIN'];

const baseSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(80),
  email: z.string().trim().email('Enter a valid email address'),
  phone: phoneSchema,
  role: z.enum(['CUSTOMER', 'SUPPORT_STAFF', 'ADMIN']),
  password: z.string().optional(),
});
type UserForm = z.infer<typeof baseSchema>;

export function UsersPage() {
  const me = useUser();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const role = params.get('role') ?? '';
  const status = params.get('isActive') ?? '';
  const page = Number(params.get('page') ?? 1);
  const { data, loading, error, reload } = useApi<Paginated<User>>(`/users${query({ page, pageSize: 20, search: params.get('search'), role, isActive: status })}`);
  const teams = useApi<Team[]>('/teams?includeInactive=true');

  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [toggle, setToggle] = useState<User | null>(null);
  const [resetFor, setResetFor] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('search') ?? '') !== search) setFilter('search', search);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  const doToggle = async () => {
    if (!toggle) return;
    setBusy(true);
    try {
      await api.patch(`/users/${toggle.id}/status`, { isActive: !toggle.isActive });
      toast.success(toggle.isActive ? `${toggle.name} was deactivated. Their open tickets were returned to the queue.` : `${toggle.name} was reactivated.`);
      setToggle(null);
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
        title="Users"
        subtitle="Create accounts, change roles and team membership, and deactivate users."
        actions={
          <Button onClick={() => setEditing('new')} icon={<Plus className="h-4 w-4" />}>
            New user
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
          </div>
          <select className="input sm:w-48" value={role} onChange={(e) => setFilter('role', e.target.value)} aria-label="Filter by role">
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          <select className="input sm:w-40" value={status} onChange={(e) => setFilter('isActive', e.target.value)} aria-label="Filter by status">
            <option value="">Any status</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </div>
        {loading && !data ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon={<Users className="h-6 w-6" />} title="No users match these filters" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr>
                    <th className="table-th">Name</th>
                    <th className="table-th">Role</th>
                    <th className="table-th">Teams</th>
                    <th className="table-th">Status</th>
                    <th className="table-th">Last sign-in</th>
                    <th className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.data.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="table-td">
                        <p className="font-medium text-slate-900">
                          {u.name} {u.id === me.id && <span className="text-xs text-slate-400">(you)</span>}
                        </p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="table-td">{ROLE_LABEL[u.role]}</td>
                      <td className="table-td text-slate-600">{u.memberships.length ? u.memberships.map((m) => `${m.team.name}${m.isLead ? ' (lead)' : ''}`).join(', ') : '—'}</td>
                      <td className="table-td">
                        <ActiveBadge active={u.isActive} />
                      </td>
                      <td className="table-td whitespace-nowrap text-slate-600">{formatDateTime(u.lastLoginAt)}</td>
                      <td className="table-td">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setEditing(u)} aria-label={`Edit ${u.name}`} icon={<Pencil className="h-4 w-4" />} />
                          <Button size="sm" variant="ghost" onClick={() => setResetFor(u)} aria-label={`Reset password for ${u.name}`} icon={<KeyRound className="h-4 w-4" />} />
                          {u.id !== me.id && (
                            <Button size="sm" variant="ghost" onClick={() => setToggle(u)} aria-label={u.isActive ? `Deactivate ${u.name}` : `Activate ${u.name}`} icon={<Power className={`h-4 w-4 ${u.isActive ? 'text-red-600' : 'text-emerald-600'}`} />} />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={(p) => setFilter('page', String(p))} />
          </>
        )}
      </Card>

      {editing && <UserModal user={editing === 'new' ? null : editing} teams={teams.data ?? []} isSelf={editing !== 'new' && editing.id === me.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
      {resetFor && <ResetPasswordModal user={resetFor} onClose={() => setResetFor(null)} />}
      <ConfirmDialog
        open={!!toggle}
        title={toggle?.isActive ? 'Deactivate user' : 'Activate user'}
        message={toggle?.isActive ? `${toggle?.name} will no longer be able to sign in. Their active tickets will become unassigned so the team can pick them up.` : `${toggle?.name} will be able to sign in again.`}
        confirmLabel={toggle?.isActive ? 'Deactivate' : 'Activate'}
        danger={toggle?.isActive}
        loading={busy}
        onConfirm={doToggle}
        onCancel={() => setToggle(null)}
      />
    </div>
  );
}

function UserModal({ user, teams, isSelf, onClose, onSaved }: { user: User | null; teams: Team[]; isSelf: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const schema = user ? baseSchema : baseSchema.extend({ password: passwordSchema });
  const { register, handleSubmit, watch, formState } = useForm<UserForm>({
    resolver: zodResolver(schema),
    defaultValues: { name: user?.name ?? '', email: user?.email ?? '', phone: user?.phone ?? '', role: user?.role ?? 'SUPPORT_STAFF', password: '' },
  });
  const [teamIds, setTeamIds] = useState<string[]>(user?.memberships.map((m) => m.team.id) ?? []);
  const [leadIds, setLeadIds] = useState<string[]>(user?.memberships.filter((m) => m.isLead).map((m) => m.team.id) ?? []);
  const [error, setError] = useState<string | null>(null);
  const role = watch('role');

  const onSubmit = async (v: UserForm) => {
    setError(null);
    const teamPart = v.role === 'CUSTOMER' ? { teamIds: [], leadTeamIds: [] } : { teamIds, leadTeamIds: leadIds.filter((id) => teamIds.includes(id)) };
    try {
      if (user) {
        await api.patch(`/users/${user.id}`, { name: v.name, email: v.email, phone: v.phone ?? '', ...(isSelf ? {} : { role: v.role }), ...teamPart });
        toast.success('User updated.');
      } else {
        await api.post('/users', { name: v.name, email: v.email, password: v.password, role: v.role, ...(v.phone ? { phone: v.phone } : {}), ...teamPart });
        toast.success('User created.');
      }
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const e = formState.errors;
  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  return (
    <Modal
      open
      size="lg"
      title={user ? `Edit ${user.name}` : 'New user'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit(onSubmit)} loading={formState.isSubmitting}>
            {user ? 'Save changes' : 'Create user'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
        {error && (
          <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2" role="alert">
            {error}
          </div>
        )}
        <Field label="Full name" htmlFor="u-name" error={e.name?.message}>
          <input id="u-name" className="input" {...register('name')} />
        </Field>
        <Field label="Email" htmlFor="u-email" error={e.email?.message}>
          <input id="u-email" type="email" className="input" {...register('email')} />
        </Field>
        <Field label="Phone (optional)" htmlFor="u-phone" error={e.phone?.message}>
          <input id="u-phone" className="input" {...register('phone')} />
        </Field>
        <Field label="Role" htmlFor="u-role" hint={isSelf ? 'You cannot change your own role.' : undefined}>
          <select id="u-role" className="input" disabled={isSelf} {...register('role')}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        {!user && (
          <Field label="Initial password" htmlFor="u-password" error={e.password?.message} hint="8 or more characters, with a letter and a number. Share it with the user privately.">
            <input id="u-password" type="password" autoComplete="new-password" className="input" {...register('password')} />
          </Field>
        )}
        {role !== 'CUSTOMER' && (
          <fieldset className="sm:col-span-2">
            <legend className="label">Teams</legend>
            {teams.length === 0 ? (
              <p className="text-sm text-slate-500">No teams yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {teams.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={teamIds.includes(t.id)} onChange={() => setTeamIds((l) => toggleIn(l, t.id))} />
                      {t.name} {!t.isActive && <span className="text-xs text-slate-400">(inactive)</span>}
                    </label>
                    <label className={`flex items-center gap-2 text-xs ${teamIds.includes(t.id) ? 'text-slate-600' : 'text-slate-300'}`}>
                      <input type="checkbox" disabled={!teamIds.includes(t.id)} checked={leadIds.includes(t.id) && teamIds.includes(t.id)} onChange={() => setLeadIds((l) => toggleIn(l, t.id))} />
                      Team lead
                    </label>
                  </div>
                ))}
              </div>
            )}
          </fieldset>
        )}
      </form>
    </Modal>
  );
}

function ResetPasswordModal({ user, onClose }: { user: User; onClose: () => void }) {
  const toast = useToast();
  const schema = z.object({ password: passwordSchema });
  const { register, handleSubmit, formState, setError } = useForm<{ password: string }>({ resolver: zodResolver(schema) });
  const onSubmit = async (v: { password: string }) => {
    try {
      await api.patch(`/users/${user.id}/password`, v);
      toast.success(`Password reset for ${user.name}. They can sign in with the new password.`);
      onClose();
    } catch (e) {
      setError('password', { message: errorMessage(e) });
    }
  };
  return (
    <Modal
      open
      title={`Reset password: ${user.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit(onSubmit)} loading={formState.isSubmitting}>
            Reset password
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Field label="New password" htmlFor="r-password" error={formState.errors.password?.message} hint="Share the new password with the user privately.">
          <input id="r-password" type="password" autoComplete="new-password" className="input" {...register('password')} />
        </Field>
      </form>
    </Modal>
  );
}
