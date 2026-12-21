import { zodResolver } from '@hookform/resolvers/zod';
import { Send } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { checkFiles, FilePicker } from '../../components/tickets/FilePicker';
import { Button } from '../../components/ui/Button';
import { ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, Field, PageHeader } from '../../components/ui/Layout';
import { useUser } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import { PRIORITY_LABEL, ticketPath } from '../../lib/format';
import { PRIORITIES, type Category, type Paginated, type Ticket, type User } from '../../lib/types';
import { useApi } from '../../lib/useApi';

const schema = z.object({
  customerId: z.string().optional(),
  categoryId: z.string().min(1, 'Choose a category'),
  subject: z.string().trim().min(5, 'At least 5 characters').max(150, 'At most 150 characters'),
  description: z.string().trim().min(10, 'Please describe the problem (at least 10 characters)').max(5000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
});
type Form = z.infer<typeof schema>;

const PRIORITY_HELP: Record<string, string> = {
  LOW: 'General question, no business impact',
  MEDIUM: 'Something is not working as expected',
  HIGH: 'Important feature broken, no workaround',
  URGENT: 'Service down or many users blocked',
};

export function CreateTicketPage() {
  const user = useUser();
  const admin = user.role === 'ADMIN';
  const navigate = useNavigate();
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const submitting = useRef(false);
  const categories = useApi<Category[]>('/categories');
  const customers = useApi<Paginated<User>>(admin ? '/users?role=CUSTOMER&isActive=true&pageSize=100' : null);

  const { register, handleSubmit, formState, watch, setError } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { priority: 'MEDIUM', categoryId: '', customerId: '' },
  });
  const priority = watch('priority');

  const onSubmit = async (v: Form) => {
    if (submitting.current) return; // guard against double submission
    if (admin && !v.customerId) return setError('customerId', { message: 'Choose the customer' });
    const problem = checkFiles(files);
    if (problem) return setFileError(problem);
    submitting.current = true;
    try {
      const form = new FormData();
      form.append('categoryId', v.categoryId);
      form.append('subject', v.subject);
      form.append('description', v.description);
      form.append('priority', v.priority);
      if (admin && v.customerId) form.append('customerId', v.customerId);
      files.forEach((f) => form.append('files', f));
      const res = await api.post<Ticket>('/tickets', form);
      toast.success(`Ticket ${res.data.reference} created. We will get back to you soon.`);
      navigate(ticketPath(user.role, res.data.id), { replace: true });
    } catch (e) {
      toast.error(errorMessage(e, 'Could not create the ticket'));
    } finally {
      submitting.current = false;
    }
  };

  if (categories.loading) return <Spinner />;
  if (categories.error) return <ErrorState message={categories.error} onRetry={categories.reload} />;
  const e = formState.errors;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={admin ? 'Create ticket for a customer' : 'Create a support ticket'}
        subtitle={admin ? 'Log a request received by phone or in person.' : 'Tell us what is going on and we will route it to the right team.'}
        back={{ to: admin ? '/admin/tickets' : '/customer/tickets', label: 'Back to tickets' }}
      />
      <Card>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 p-5 sm:p-6" noValidate>
          {admin && (
            <Field label="Customer" htmlFor="customerId" error={e.customerId?.message}>
              <select id="customerId" className={`input ${e.customerId ? 'input-error' : ''}`} {...register('customerId')}>
                <option value="">Choose a customer…</option>
                {customers.data?.data.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.email})
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Category" htmlFor="categoryId" error={e.categoryId?.message}>
              <select id="categoryId" className={`input ${e.categoryId ? 'input-error' : ''}`} {...register('categoryId')}>
                <option value="">Choose a category…</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Priority" htmlFor="priority" hint={PRIORITY_HELP[priority]}>
              <select id="priority" className="input" {...register('priority')}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Subject" htmlFor="subject" error={e.subject?.message}>
            <input id="subject" className={`input ${e.subject ? 'input-error' : ''}`} maxLength={150} placeholder="Short summary, e.g. “Invoice shows the wrong amount”" {...register('subject')} />
          </Field>
          <Field label="Description" htmlFor="description" error={e.description?.message}>
            <textarea id="description" rows={7} maxLength={5000} className={`input ${e.description ? 'input-error' : ''}`} placeholder="What happened, when it started, what you expected, and any error messages." {...register('description')} />
          </Field>
          <div>
            <span className="label">Attachments (optional)</span>
            <FilePicker
              files={files}
              onChange={(f) => {
                setFiles(f);
                setFileError(checkFiles(f));
              }}
              error={fileError}
            />
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => navigate(-1)}>
              Cancel
            </Button>
            <Button type="submit" loading={formState.isSubmitting} icon={<Send className="h-4 w-4" />}>
              Submit ticket
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
