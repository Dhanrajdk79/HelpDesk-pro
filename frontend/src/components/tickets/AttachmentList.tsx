import { Download, FileText, Image as ImageIcon, Lock } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadFile, errorMessage } from '../../lib/api';
import { fileSize } from '../../lib/format';
import type { Attachment } from '../../lib/types';

/** Files are fetched through the authorized API endpoint (never a public URL). */
export function AttachmentList({ attachments }: { attachments: Attachment[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  if (!attachments.length) return null;

  const open = async (a: Attachment) => {
    setBusy(a.id);
    try {
      await downloadFile(`/attachments/${a.id}/download`, a.originalName);
    } catch (e) {
      toast.error(errorMessage(e, 'Download failed'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {attachments.map((a) => (
        <li key={a.id}>
          <button
            onClick={() => open(a)}
            disabled={busy === a.id}
            className={`inline-flex max-w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs hover:bg-slate-50 disabled:opacity-60 ${a.isInternal ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200 bg-white'}`}
            title={`Download ${a.originalName}`}
          >
            {a.mimeType === 'application/pdf' ? <FileText className="h-4 w-4 text-red-500" /> : <ImageIcon className="h-4 w-4 text-blue-500" />}
            <span className="truncate font-medium text-slate-700">{a.originalName}</span>
            <span className="text-slate-400">{fileSize(a.sizeBytes)}</span>
            {a.isInternal && <Lock className="h-3 w-3 text-amber-700" />}
            <Download className="h-3.5 w-3.5 text-slate-400" />
          </button>
        </li>
      ))}
    </ul>
  );
}
