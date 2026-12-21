import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Save } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '../../components/ui/Button';
import { Card, Field, PageHeader } from '../../components/ui/Layout';
import { useAuth, useUser } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import { formatDateTime, ROLE_LABEL } from '../../lib/format';
import { passwordSchema, phoneSchema } from '../../lib/validation';

const profileSchema = z.object({ name: z.string().trim().min(2, 'Enter your full name').max(80), phone: phoneSchema });
type ProfileForm = z.infer<typeof profileSchema>;

const passwordFormSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ['newPassword'], message: 'Choose a password different from the current one' });
type PasswordForm = z.infer<typeof passwordFormSchema>;

export function ProfilePage() {
  const user = useUser();
  const { refresh, setToken } = useAuth();
  const toast = useToast();

  const profile = useForm<ProfileForm>({ resolver: zodResolver(profileSchema), defaultValues: { name: user.name, phone: user.phone ?? '' } });
  const password = useForm<PasswordForm>({ resolver: zodResolver(passwordFormSchema) });

  const saveProfile = async (v: ProfileForm) => {
    try {
      await api.patch('/auth/profile', { name: v.name, phone: v.phone ?? '' });
      await refresh();
      toast.success('Profile updated.');
      profile.reset(v);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const changePassword = async (v: PasswordForm) => {
    try {
      const r = await api.patch<{ message: string; accessToken: string }>('/auth/password', { currentPassword: v.currentPassword, newPassword: v.newPassword });
      setToken(r.data.accessToken);
      toast.success('Password changed. Use the new password next time you sign in.');
      password.reset({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (e) {
      password.setError('currentPassword', { message: errorMessage(e) });
    }
  };

  const pe = profile.formState.errors;
  const we = password.formState.errors;
  return (
    <div className="max-w-3xl">
      <PageHeader title="My profile" subtitle="Your account details and password." />
      <div className="grid gap-6">
        <Card title="Account">
          <dl className="grid gap-4 px-4 py-4 text-sm sm:grid-cols-3 sm:px-5">
            <div>
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium text-slate-900 break-all">{user.email}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Role</dt>
              <dd className="font-medium text-slate-900">{ROLE_LABEL[user.role]}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Last sign-in</dt>
              <dd className="font-medium text-slate-900">{formatDateTime(user.lastLoginAt)}</dd>
            </div>
            {user.memberships.length > 0 && (
              <div className="sm:col-span-3">
                <dt className="text-slate-500">Teams</dt>
                <dd className="mt-1 flex flex-wrap gap-2">
                  {user.memberships.map((m) => (
                    <span key={m.team.id} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {m.team.name}
                      {m.isLead ? ' (lead)' : ''}
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </Card>

        <Card title="Personal details">
          <form onSubmit={profile.handleSubmit(saveProfile)} className="grid gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5" noValidate>
            <Field label="Full name" htmlFor="name" error={pe.name?.message}>
              <input id="name" className={`input ${pe.name ? 'input-error' : ''}`} {...profile.register('name')} />
            </Field>
            <Field label="Phone (optional)" htmlFor="phone" error={pe.phone?.message}>
              <input id="phone" type="tel" className={`input ${pe.phone ? 'input-error' : ''}`} {...profile.register('phone')} />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" loading={profile.formState.isSubmitting} disabled={!profile.formState.isDirty} icon={<Save className="h-4 w-4" />}>
                Save changes
              </Button>
            </div>
          </form>
        </Card>

        <Card title="Change password">
          <form onSubmit={password.handleSubmit(changePassword)} className="grid gap-4 px-4 py-4 sm:grid-cols-3 sm:px-5" noValidate>
            <Field label="Current password" htmlFor="currentPassword" error={we.currentPassword?.message}>
              <input id="currentPassword" type="password" autoComplete="current-password" className={`input ${we.currentPassword ? 'input-error' : ''}`} {...password.register('currentPassword')} />
            </Field>
            <Field label="New password" htmlFor="newPassword" error={we.newPassword?.message} hint="8 or more characters, with a letter and a number">
              <input id="newPassword" type="password" autoComplete="new-password" className={`input ${we.newPassword ? 'input-error' : ''}`} {...password.register('newPassword')} />
            </Field>
            <Field label="Confirm new password" htmlFor="confirm" error={we.confirm?.message}>
              <input id="confirm" type="password" autoComplete="new-password" className={`input ${we.confirm ? 'input-error' : ''}`} {...password.register('confirm')} />
            </Field>
            <div className="sm:col-span-3">
              <Button type="submit" loading={password.formState.isSubmitting} icon={<KeyRound className="h-4 w-4" />}>
                Change password
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
