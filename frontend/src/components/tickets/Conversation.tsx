import { Lock, MessageSquare, Send } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage } from '../../lib/api';
import { formatDateTime, initials, ROLE_LABEL } from '../../lib/format';
import type { Message, MessageType, Role } from '../../lib/types';
import { InternalBadge } from '../ui/Badges';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/Feedback';
import { AttachmentList } from './AttachmentList';
import { checkFiles, FilePicker } from './FilePicker';

export function ConversationTimeline({ messages }: { messages: Message[] }) {
  if (!messages.length) return <EmptyState icon={<MessageSquare className="h-6 w-6" />} title="No messages yet" text="Replies will appear here." />;
  return (
    <ol className="space-y-4">
      {messages.map((m) => {
        const staff = m.sender.role !== 'CUSTOMER';
        const internal = m.type === 'INTERNAL_NOTE';
        return (
          <li key={m.id} className="flex gap-3">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${internal ? 'bg-amber-100 text-amber-800' : staff ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-700'}`}>{initials(m.sender.name)}</span>
            <div className={`min-w-0 flex-1 rounded-xl border px-4 py-3 ${internal ? 'border-amber-200 bg-amber-50' : staff ? 'border-blue-100 bg-blue-50/40' : 'border-slate-200 bg-white'}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="font-semibold text-slate-900">{m.sender.name}</span>
                <span className="text-slate-500">{ROLE_LABEL[m.sender.role]}</span>
                {internal && <InternalBadge />}
                <time className="ml-auto text-slate-400" dateTime={m.createdAt}>
                  {formatDateTime(m.createdAt)}
                </time>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{m.body}</p>
              <AttachmentList attachments={m.attachments} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

interface ReplyBoxProps {
  ticketId: string;
  role: Role;
  disabledReason?: string | null;
  onSent: () => void;
}

/** Reply form. Staff can switch to an internal note; customers can only send public replies. */
export function ReplyBox({ ticketId, role, disabledReason, onSent }: ReplyBoxProps) {
  const toast = useToast();
  const [body, setBody] = useState('');
  const [type, setType] = useState<MessageType>('PUBLIC_REPLY');
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const staff = role !== 'CUSTOMER';
  const effectiveType: MessageType = staff ? type : 'PUBLIC_REPLY';
  const blocked = effectiveType === 'PUBLIC_REPLY' ? disabledReason : null;

  const send = async () => {
    const problem = checkFiles(files);
    if (problem) return setFileError(problem);
    if (!body.trim()) return toast.error('Write a message first.');
    setSending(true);
    try {
      const form = new FormData();
      form.append('body', body.trim());
      form.append('type', effectiveType);
      files.forEach((f) => form.append('files', f));
      await api.post(`/tickets/${ticketId}/messages`, form);
      setBody('');
      setFiles([]);
      setFileError(null);
      toast.success(effectiveType === 'INTERNAL_NOTE' ? 'Internal note added' : 'Reply sent');
      onSent();
    } catch (e) {
      toast.error(errorMessage(e, 'Could not send the message'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`rounded-xl border p-4 ${effectiveType === 'INTERNAL_NOTE' ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200 bg-white'}`}>
      {staff && (
        <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-1 text-sm" role="tablist">
          <button role="tab" aria-selected={type === 'PUBLIC_REPLY'} onClick={() => setType('PUBLIC_REPLY')} className={`rounded-md px-3 py-1 font-medium ${type === 'PUBLIC_REPLY' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
            Public reply
          </button>
          <button role="tab" aria-selected={type === 'INTERNAL_NOTE'} onClick={() => setType('INTERNAL_NOTE')} className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-medium ${type === 'INTERNAL_NOTE' ? 'bg-white text-amber-800 shadow-sm' : 'text-slate-600'}`}>
            <Lock className="h-3.5 w-3.5" /> Internal note
          </button>
        </div>
      )}
      {blocked ? (
        <p className="text-sm text-slate-500">{blocked}</p>
      ) : (
        <>
          <label htmlFor="reply" className="sr-only">
            Message
          </label>
          <textarea
            id="reply"
            rows={4}
            maxLength={5000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={effectiveType === 'INTERNAL_NOTE' ? 'Visible to support staff only. The customer will never see this note.' : 'Write your reply…'}
            className="input resize-y"
          />
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <FilePicker
              files={files}
              onChange={(f) => {
                setFiles(f);
                setFileError(checkFiles(f));
              }}
              error={fileError}
            />
            <Button onClick={send} loading={sending} variant={effectiveType === 'INTERNAL_NOTE' ? 'secondary' : 'primary'} icon={<Send className="h-4 w-4" />}>
              {effectiveType === 'INTERNAL_NOTE' ? 'Add note' : 'Send reply'}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
