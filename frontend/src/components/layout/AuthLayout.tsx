import { CheckCircle2, Headset } from 'lucide-react';
import type { ReactNode } from 'react';

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-slate-900 p-10 text-slate-300 lg:flex">
        <div className="flex items-center gap-2.5 text-white">
          <span className="rounded-lg bg-blue-600 p-2">
            <Headset className="h-6 w-6" />
          </span>
          <span className="text-xl font-semibold">HelpDesk Pro</span>
        </div>
        <div>
          <h2 className="max-w-md text-3xl font-semibold leading-tight text-white">Every request tracked, owned and resolved.</h2>
          <ul className="mt-8 space-y-3 text-sm">
            {['Raise and follow support tickets in one place', 'Clear ownership with team queues and SLA targets', 'Full history of every change and conversation'].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 text-blue-400" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-slate-500">Demo application · fictional data only</p>
      </div>
      <div className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <span className="rounded-lg bg-blue-600 p-1.5 text-white">
              <Headset className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold">HelpDesk Pro</span>
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
