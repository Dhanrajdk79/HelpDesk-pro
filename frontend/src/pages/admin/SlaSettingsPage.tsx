import { Pencil, Plus, Power, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ActiveBadge, PriorityBadge } from '../../components/ui/Badges';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, Field, PageHeader } from '../../components/ui/Layout';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import { formatMinutes, PRIORITY_LABEL } from '../../lib/format';
import { PRIORITIES, type EscalationRule, type Priority, type SlaRule } from '../../lib/types';
import { useApi } from '../../lib/useApi';

const CONDITION_LABEL: Record<EscalationRule['condition'], string> = {
  UNASSIGNED_FOR: 'Ticket stays unassigned for',
  NO_FIRST_RESPONSE: 'No first response for',
  OVERDUE_BY: 'Ticket is overdue by',
};
const ACTION_LABEL: Record<EscalationRule['action'], string> = {
  NOTIFY_ADMINS: 'Notify administrators',
  NOTIFY_TEAM_LEADS: 'Notify team leads',
  RAISE_PRIORITY: 'Raise priority one level',
};

type Unit = 'minutes' | 'hours' | 'days';
const FACTOR: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };

export function SlaSettingsPage() {
  const toast = useToast();
  const rules = useApi<SlaRule[]>('/sla-rules');
  const escalations = useApi<EscalationRule[]>('/escalation-rules');
  const [draft, setDraft] = useState<SlaRule[]>([]);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<EscalationRule | 'new' | null>(null);

  useEffect(() => {
    if (rules.data) setDraft(rules.data.map((r) => ({ ...r })));
  }, [rules.data]);

  const setValue = (priority: Priority, key: 'firstResponseMinutes' | 'resolutionMinutes' | 'warningPercent', value: number) =>
    setDraft((d) => d.map((r) => (r.priority === priority ? { ...r, [key]: value } : r)));

  const invalid = draft.find((r) => !(r.firstResponseMinutes >= 5) || !(r.resolutionMinutes >= 5) || r.firstResponseMinutes > r.resolutionMinutes || !(r.warningPercent >= 10 && r.warningPercent <= 99));

  const save = async () => {
    if (invalid) return toast.error(`Check the ${PRIORITY_LABEL[invalid.priority]} row: times must be at least 5 minutes, first response cannot exceed resolution, and the warning must be 10–99%.`);
    setSaving(true);
    try {
      await api.put('/sla-rules', { rules: draft.map(({ priority, firstResponseMinutes, resolutionMinutes, warningPercent }) => ({ priority, firstResponseMinutes, resolutionMinutes, warningPercent })) });
      toast.success('SLA targets saved. They apply to tickets created or re-prioritised from now on.');
      void rules.reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const toggleRule = async (r: EscalationRule) => {
    try {
      await api.patch(`/escalation-rules/${r.id}`, { isActive: !r.isActive });
      toast.success(r.isActive ? 'Rule turned off.' : 'Rule turned on.');
      void escalations.reload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div>
      <PageHeader title="SLA settings" subtitle="Response and resolution targets per priority, and the escalation rules applied to tickets that miss them." />
      <Card
        title="SLA targets"
        actions={
          <Button size="sm" onClick={save} loading={saving} icon={<Save className="h-4 w-4" />}>
            Save targets
          </Button>
        }
      >
        {rules.loading && !rules.data ? (
          <Spinner />
        ) : rules.error ? (
          <ErrorState message={rules.error} onRetry={rules.reload} />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr>
                  <th className="table-th">Priority</th>
                  <th className="table-th">First response (minutes)</th>
                  <th className="table-th">Resolution (minutes)</th>
                  <th className="table-th">Warn at (% of time used)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PRIORITIES.map((p) => {
                  const r = draft.find((x) => x.priority === p);
                  if (!r) return null;
                  return (
                    <tr key={p}>
                      <td className="table-td">
                        <PriorityBadge priority={p} />
                      </td>
                      <td className="table-td">
                        <input type="number" min={5} className="input w-32" value={r.firstResponseMinutes} onChange={(e) => setValue(p, 'firstResponseMinutes', Number(e.target.value))} aria-label={`${PRIORITY_LABEL[p]} first response minutes`} />
                        <span className="ml-2 text-xs text-slate-500">{formatMinutes(r.firstResponseMinutes)}</span>
                      </td>
                      <td className="table-td">
                        <input type="number" min={5} className="input w-32" value={r.resolutionMinutes} onChange={(e) => setValue(p, 'resolutionMinutes', Number(e.target.value))} aria-label={`${PRIORITY_LABEL[p]} resolution minutes`} />
                        <span className="ml-2 text-xs text-slate-500">{formatMinutes(r.resolutionMinutes)}</span>
                      </td>
                      <td className="table-td">
                        <input type="number" min={10} max={99} className="input w-24" value={r.warningPercent} onChange={(e) => setValue(p, 'warningPercent', Number(e.target.value))} aria-label={`${PRIORITY_LABEL[p]} warning percent`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:px-5">
          Due dates are set when a ticket is created, when its priority changes and when it is reopened. Existing due dates are not rewritten when you change these targets. SLA checks
          (warnings, overdue alerts, escalations and auto-close) run when dashboards load (at most once a minute), from the "Run SLA maintenance" button on the dashboard, or from an
          optional external scheduler. There is no always-on background job on the free hosting plan.
        </p>
      </Card>

      <Card
        className="mt-6"
        title="Escalation rules"
        actions={
          <Button size="sm" variant="secondary" onClick={() => setEditing('new')} icon={<Plus className="h-4 w-4" />}>
            New rule
          </Button>
        }
      >
        {escalations.loading && !escalations.data ? (
          <Spinner />
        ) : escalations.error ? (
          <ErrorState message={escalations.error} onRetry={escalations.reload} />
        ) : !escalations.data?.length ? (
          <EmptyState title="No escalation rules" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {escalations.data.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    {r.name} <ActiveBadge active={r.isActive} />
                  </p>
                  <p className="text-sm text-slate-600">
                    When: {CONDITION_LABEL[r.condition].toLowerCase()} {formatMinutes(r.thresholdMinutes)}
                    {r.priority ? ` (${PRIORITY_LABEL[r.priority]} tickets only)` : ' (any priority)'} · Then: {ACTION_LABEL[r.action].toLowerCase()}
                  </p>
                  {r.description && <p className="text-xs text-slate-500">{r.description}</p>}
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(r)} aria-label={`Edit ${r.name}`} icon={<Pencil className="h-4 w-4" />} />
                  <Button size="sm" variant="ghost" onClick={() => void toggleRule(r)} aria-label={r.isActive ? `Turn off ${r.name}` : `Turn on ${r.name}`} icon={<Power className={`h-4 w-4 ${r.isActive ? 'text-red-600' : 'text-emerald-600'}`} />} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:px-5">Each rule fires at most once per ticket. Escalations are recorded in the ticket history.</p>
      </Card>

      {editing && (
        <EscalationModal
          rule={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void escalations.reload();
          }}
        />
      )}
    </div>
  );
}

function EscalationModal({ rule, onClose, onSaved }: { rule: EscalationRule | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const initialUnit: Unit = rule && rule.thresholdMinutes % 1440 === 0 && rule.thresholdMinutes > 0 ? 'days' : rule && rule.thresholdMinutes % 60 === 0 && rule.thresholdMinutes > 0 ? 'hours' : 'minutes';
  const [name, setName] = useState(rule?.name ?? '');
  const [description, setDescription] = useState(rule?.description ?? '');
  const [condition, setCondition] = useState<EscalationRule['condition']>(rule?.condition ?? 'UNASSIGNED_FOR');
  const [action, setAction] = useState<EscalationRule['action']>(rule?.action ?? 'NOTIFY_ADMINS');
  const [priority, setPriority] = useState<string>(rule?.priority ?? '');
  const [unit, setUnit] = useState<Unit>(initialUnit);
  const [amount, setAmount] = useState(rule ? rule.thresholdMinutes / FACTOR[initialUnit] : 2);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (name.trim().length < 3) return setError('Enter a rule name (at least 3 characters).');
    const thresholdMinutes = Math.round(amount * FACTOR[unit]);
    if (!(thresholdMinutes >= 0)) return setError('Enter a valid time.');
    setSaving(true);
    setError(null);
    const body = { name: name.trim(), description, condition, action, priority: priority || null, thresholdMinutes };
    try {
      if (rule) await api.patch(`/escalation-rules/${rule.id}`, body);
      else await api.post('/escalation-rules', { ...body, isActive: true });
      toast.success('Escalation rule saved.');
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
      title={rule ? 'Edit escalation rule' : 'New escalation rule'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            Save rule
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
        <Field label="Rule name" htmlFor="e-name">
          <input id="e-name" className="input" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Condition" htmlFor="e-cond">
          <select id="e-cond" className="input" value={condition} onChange={(e) => setCondition(e.target.value as EscalationRule['condition'])}>
            {Object.entries(CONDITION_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}…
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Time" htmlFor="e-amount">
            <input id="e-amount" type="number" min={0} className="input" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          </Field>
          <Field label="Unit" htmlFor="e-unit">
            <select id="e-unit" className="input" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
              <option value="days">Days</option>
            </select>
          </Field>
        </div>
        <Field label="Applies to" htmlFor="e-prio">
          <select id="e-prio" className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">Any priority</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]} only
              </option>
            ))}
          </select>
        </Field>
        <Field label="Action" htmlFor="e-action">
          <select id="e-action" className="input" value={action} onChange={(e) => setAction(e.target.value as EscalationRule['action'])}>
            {Object.entries(ACTION_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Description (optional)" htmlFor="e-desc">
          <textarea id="e-desc" className="input" rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
