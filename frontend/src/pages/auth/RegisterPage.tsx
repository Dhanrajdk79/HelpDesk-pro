import { zodResolver } from '@hookform/resolvers/zod';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Layout';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/api';
import { homePath } from '../../lib/format';
import { passwordSchema, phoneSchema } from '../../lib/validation';

const schema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name').max(80),
    email: z.string().trim().email('Enter a valid email address'),
    phone: phoneSchema,
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type Form = z.infer<typeof schema>;

export function RegisterPage() {
  const { register: signUp, user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) });
  if (user) return <Navigate to={homePath(user.role)} replace />;

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      await signUp({ name: v.name, email: v.email, password: v.password, ...(v.phone ? { phone: v.phone } : {}) });
      toast.success('Welcome! Your account has been created.');
      navigate('/customer', { replace: true });
    } catch (e) {
      setError(errorMessage(e, 'Registration failed'));
    }
  };

  const e = formState.errors;
  return (
    <AuthLayout title="Create a customer account" subtitle="Raise support requests and follow their progress online.">
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Full name" htmlFor="name" error={e.name?.message}>
          <input id="name" autoComplete="name" className={`input ${e.name ? 'input-error' : ''}`} {...register('name')} />
        </Field>
        <Field label="Email" htmlFor="email" error={e.email?.message}>
          <input id="email" type="email" autoComplete="email" className={`input ${e.email ? 'input-error' : ''}`} {...register('email')} />
        </Field>
        <Field label="Phone (optional)" htmlFor="phone" error={e.phone?.message}>
          <input id="phone" type="tel" autoComplete="tel" className={`input ${e.phone ? 'input-error' : ''}`} {...register('phone')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" htmlFor="password" error={e.password?.message} hint="8+ characters, a letter and a number">
            <input id="password" type="password" autoComplete="new-password" className={`input ${e.password ? 'input-error' : ''}`} {...register('password')} />
          </Field>
          <Field label="Confirm password" htmlFor="confirm" error={e.confirm?.message}>
            <input id="confirm" type="password" autoComplete="new-password" className={`input ${e.confirm ? 'input-error' : ''}`} {...register('confirm')} />
          </Field>
        </div>
        <Button type="submit" className="w-full" loading={formState.isSubmitting} icon={<UserPlus className="h-4 w-4" />}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-blue-600 hover:text-blue-700">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
