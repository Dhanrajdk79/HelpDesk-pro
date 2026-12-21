import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, Field, PageHeader } from '../../components/ui/Layout';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import type { AppSettings } from '../../lib/types';
import { useApi } from '../../lib/useApi';

export function SettingsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi<AppSettings>('/settings');
  const [form, setForm] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data) setForm({ ...data });
  }, [data]);

  if (loading && !data) return <Spinner />;
  if (error || !form) return <ErrorState message={error ?? 'No data'} onRetry={reload} />;

  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));
  const num = (key: 'reopenWindowDays' | 'maxReopens' | 'autoCloseDays', max: number) => (
    <input type="number" min={0} max={max} className="input w-32" value={form[key]} onChange={(e) => set(key, Number(e.target.value))} id={key} />
  );

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/settings', form);
      toast.success('Settings saved.');
      void reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Settings"
        subtitle="Portal-wide options. Every change is recorded in the audit log."
        actions={
          <Button onClick={save} loading={saving} icon={<Save className="h-4 w-4" />}>
            Save settings
          </Button>
        }
      />
      <div className="grid gap-6">
        <Card title="General">
          <div className="grid gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5">
            <Field label="Company name" htmlFor="companyName">
              <input id="companyName" className="input" maxLength={80} value={form.companyName} onChange={(e) => set('companyName', e.target.value)} />
            </Field>
            <Field label="Support email (shown to customers)" htmlFor="supportEmail" hint="Display only. The portal does not send email.">
              <input id="supportEmail" type="email" className="input" value={form.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} />
            </Field>
          </div>
        </Card>
        <Card title="Customer ticket rules">
          <div className="grid gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5">
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="mt-1" checked={form.customerReopenAllowed} onChange={(e) => set('customerReopenAllowed', e.target.checked)} />
              <span>
                <span className="font-medium text-slate-900">Customers can reopen resolved tickets</span>
                <span className="block text-slate-500">Staff and administrators can always reopen.</span>
              </span>
            </label>
            <Field label="Reopen window (days after resolution)" htmlFor="reopenWindowDays">
              {num('reopenWindowDays', 90)}
            </Field>
            <Field label="Maximum reopens per ticket" htmlFor="maxReopens">
              {num('maxReopens', 20)}
            </Field>
            <Field label="Auto-close resolved tickets after (days)" htmlFor="autoCloseDays" hint="0 turns auto-close off.">
              {num('autoCloseDays', 90)}
            </Field>
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="mt-1" checked={form.customerCanEditOpenTicket} onChange={(e) => set('customerCanEditOpenTicket', e.target.checked)} />
              <span>
                <span className="font-medium text-slate-900">Customers can edit their ticket while it is still open</span>
                <span className="block text-slate-500">Only before staff have replied.</span>
              </span>
            </label>
          </div>
        </Card>
      </div>
    </div>
  );
}
