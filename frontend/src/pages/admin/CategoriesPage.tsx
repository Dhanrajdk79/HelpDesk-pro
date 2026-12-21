import { FolderTree, Pencil, Plus, Power } from 'lucide-react';
import { useState } from 'react';
import { ActiveBadge } from '../../components/ui/Badges';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, Field, PageHeader } from '../../components/ui/Layout';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import type { Category, Team } from '../../lib/types';
import { useApi } from '../../lib/useApi';

export function CategoriesPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Category[]>('/categories?includeInactive=true');
  const teams = useApi<Team[]>('/teams');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);

  const toggle = async (c: Category) => {
    try {
      await api.patch(`/categories/${c.id}`, { isActive: !c.isActive });
      toast.success(c.isActive ? `"${c.name}" is now hidden from new tickets. Existing tickets keep it.` : `"${c.name}" is active again.`);
      void reload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div>
      <PageHeader
        title="Categories"
        subtitle="Customers pick a category when they raise a ticket. Each category can route to a default team."
        actions={
          <Button onClick={() => setEditing('new')} icon={<Plus className="h-4 w-4" />}>
            New category
          </Button>
        }
      />
      <Card>
        {loading && !data ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data || data.length === 0 ? (
          <EmptyState icon={<FolderTree className="h-6 w-6" />} title="No categories yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr>
                  <th className="table-th">Category</th>
                  <th className="table-th">Default team</th>
                  <th className="table-th">Tickets</th>
                  <th className="table-th">Status</th>
                  <th className="table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="table-td">
                      <p className="font-medium text-slate-900">{c.name}</p>
                      {c.description && <p className="text-xs text-slate-500">{c.description}</p>}
                    </td>
                    <td className="table-td text-slate-600">{c.defaultTeam?.name ?? 'None (general queue)'}</td>
                    <td className="table-td text-slate-600">{c._count?.tickets ?? 0}</td>
                    <td className="table-td">
                      <ActiveBadge active={c.isActive} />
                    </td>
                    <td className="table-td">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`} icon={<Pencil className="h-4 w-4" />} />
                        <Button size="sm" variant="ghost" onClick={() => void toggle(c)} aria-label={c.isActive ? `Deactivate ${c.name}` : `Activate ${c.name}`} icon={<Power className={`h-4 w-4 ${c.isActive ? 'text-red-600' : 'text-emerald-600'}`} />} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && (
        <CategoryModal
          category={editing === 'new' ? null : editing}
          teams={teams.data ?? []}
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

function CategoryModal({ category, teams, onClose, onSaved }: { category: Category | null; teams: Team[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [teamId, setTeamId] = useState(category?.defaultTeam?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (name.trim().length < 2) return setError('Enter a category name (at least 2 characters).');
    setSaving(true);
    setError(null);
    const body = { name, description, defaultTeamId: teamId || null };
    try {
      if (category) await api.patch(`/categories/${category.id}`, body);
      else await api.post('/categories', body);
      toast.success(category ? 'Category updated.' : 'Category created.');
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
      title={category ? `Edit ${category.name}` : 'New category'}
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
        <Field label="Name" htmlFor="c-name">
          <input id="c-name" className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Description (optional)" htmlFor="c-desc">
          <textarea id="c-desc" className="input" rows={3} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Default team" htmlFor="c-team" hint="New tickets in this category are routed to this team's queue.">
          <select id="c-team" className="input" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="">None (general queue)</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  );
}
