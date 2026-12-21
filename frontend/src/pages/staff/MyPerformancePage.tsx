import { AlarmClock, CheckCircle2, ListTodo, MessageSquare, StickyNote, Timer, Trophy, Zap } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SERIES } from '../../components/ui/Charts';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback';
import { Card, PageHeader, StatCard } from '../../components/ui/Layout';
import { formatMinutes } from '../../lib/format';
import type { Measured } from '../../lib/types';
import { useApi } from '../../lib/useApi';

interface Perf {
  activeAssigned: number;
  resolvedTotal: number;
  resolvedLast30Days: number;
  overdueAssigned: number;
  publicReplies: number;
  internalNotes: number;
  avgFirstResponseMinutes: Measured;
  avgResolutionMinutes: Measured;
  slaMetPercent: Measured;
  monthlyResolved: { month: string; resolved: number }[];
}

const measured = (m: Measured, fmt: (v: number) => string) => (m.value === null ? 'Not enough data' : fmt(m.value));

/** Support staff see only their own statistics (the API scopes this to the signed-in user). */
export function MyPerformancePage() {
  const { data, loading, error, reload } = useApi<Perf>('/reports/my-performance');
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorState message={error ?? 'No data'} onRetry={reload} />;
  const monthLabel = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  };
  return (
    <div>
      <PageHeader title="My performance" subtitle="Your own ticket statistics, calculated from live data." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Active assigned" value={data.activeAssigned} icon={<ListTodo className="h-5 w-5" />} tone="indigo" to="/staff/mine" />
        <StatCard label="Overdue assigned" value={data.overdueAssigned} icon={<AlarmClock className="h-5 w-5" />} tone="red" to="/staff/overdue" />
        <StatCard label="Resolved (30 days)" value={data.resolvedLast30Days} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" hint={`${data.resolvedTotal} in total`} />
        <StatCard label="SLA met" value={measured(data.slaMetPercent, (v) => `${v}%`)} icon={<Trophy className="h-5 w-5" />} tone="amber" hint={`n = ${data.slaMetPercent.sampleSize} resolved with a due date`} />
        <StatCard label="Avg first response" value={measured(data.avgFirstResponseMinutes, formatMinutes)} icon={<Zap className="h-5 w-5" />} tone="blue" hint={`n = ${data.avgFirstResponseMinutes.sampleSize}`} />
        <StatCard label="Avg resolution time" value={measured(data.avgResolutionMinutes, formatMinutes)} icon={<Timer className="h-5 w-5" />} tone="violet" hint={`n = ${data.avgResolutionMinutes.sampleSize}`} />
        <StatCard label="Public replies" value={data.publicReplies} icon={<MessageSquare className="h-5 w-5" />} tone="slate" />
        <StatCard label="Internal notes" value={data.internalNotes} icon={<StickyNote className="h-5 w-5" />} tone="amber" />
      </div>
      <Card title="Tickets I resolved per month (last 6 months)" className="mt-6">
        {data.monthlyResolved.length === 0 ? (
          <EmptyState title="No resolved tickets in the last 6 months" />
        ) : (
          <div className="h-64 p-4" role="img" aria-label={data.monthlyResolved.map((m) => `${m.month}: ${m.resolved}`).join(', ')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlyResolved} margin={{ top: 20, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: '#64748b', fontSize: 12 }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} labelFormatter={(m) => monthLabel(String(m))} formatter={(v) => [v, 'Resolved']} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="resolved" isAnimationActive={false} fill={SERIES.blue} radius={[4, 4, 0, 0]} maxBarSize={40}>
                  <LabelList dataKey="resolved" position="top" fill="#334155" fontSize={12} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
