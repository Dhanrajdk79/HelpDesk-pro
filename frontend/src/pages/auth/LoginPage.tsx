import { zodResolver } from '@hookform/resolvers/zod';
import { LogIn } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Layout';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../lib/api';
import { homePath } from '../../lib/format';

const schema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});
type Form = z.infer<typeof schema>;

export function LoginPage() {
  const { login, user, sessionExpired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!formState.isSubmitting) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(t);
  }, [formState.isSubmitting]);

  if (user) return <Navigate to={homePath(user.role)} replace />;

  const onSubmit = async (values: Form) => {
    setError(null);
    try {
      const u = await login(values.email, values.password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== '/login' ? from : homePath(u.role), { replace: true });
    } catch (e) {
      setError(errorMessage(e, 'Login failed'));
    }
  };

  return (
    <AuthLayout title="Sign in" subtitle="Welcome back. Sign in to your HelpDesk Pro workspace.">
      {sessionExpired && <div className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Your session has expired. Please sign in again.</div>}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Email" htmlFor="email" error={formState.errors.email?.message}>
          <input id="email" type="email" autoComplete="email" className={`input ${formState.errors.email ? 'input-error' : ''}`} {...register('email')} />
        </Field>
        <Field label="Password" htmlFor="password" error={formState.errors.password?.message}>
          <input id="password" type="password" autoComplete="current-password" className={`input ${formState.errors.password ? 'input-error' : ''}`} {...register('password')} />
        </Field>
        <Button type="submit" className="w-full" loading={formState.isSubmitting} icon={<LogIn className="h-4 w-4" />}>
          Sign in
        </Button>
        {slow && <p className="text-center text-xs text-slate-500">Waking up the server… free hosting can take up to a minute on the first request.</p>}
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        New customer?{' '}
        <Link to="/register" className="font-medium text-blue-600 hover:text-blue-700">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
