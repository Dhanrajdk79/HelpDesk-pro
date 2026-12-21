import { Paperclip, X } from 'lucide-react';
import { useRef } from 'react';
import { fileSize } from '../../lib/format';

export const MAX_FILES = 5;
export const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['pdf', 'jpg', 'jpeg', 'png'];

/** Client-side pre-check for a friendly message; the server validates every file again. */
export function checkFiles(files: File[]): string | null {
  if (files.length > MAX_FILES) return `You can attach at most ${MAX_FILES} files.`;
  for (const f of files) {
    const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED.includes(ext)) return `"${f.name}" is not allowed. Use PDF, JPG, JPEG or PNG.`;
    if (f.size > MAX_BYTES) return `"${f.name}" is larger than 5 MB.`;
  }
  return null;
}

export function FilePicker({ files, onChange, error }: { files: File[]; onChange: (files: File[]) => void; error?: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:border-blue-400 hover:text-blue-700">
          <Paperclip className="h-4 w-4" /> Attach files
        </button>
        <span className="text-xs text-slate-500">PDF, JPG, PNG · up to 5 MB each · max {MAX_FILES}</span>
        <input
          ref={input}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          className="hidden"
          onChange={(e) => {
            onChange([...files, ...Array.from(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
      {files.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
              <span className="max-w-[12rem] truncate">{f.name}</span>
              <span className="text-slate-400">{fileSize(f.size)}</span>
              <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="text-slate-400 hover:text-red-600">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
