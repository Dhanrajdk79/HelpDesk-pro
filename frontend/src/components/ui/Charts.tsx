import { Bar, BarChart, CartesianGrid, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/** Validated categorical slots (light mode) from the chart palette; text stays in text inks. */
export const SERIES = { blue: '#257de0', orange: '#f47230' };
const AXIS = '#64748b';
const GRID = '#e2e8f0';

const tooltipStyle = { borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12, color: '#0f172a' };

/** Horizontal bars for one measure across items (single series: no legend, values labelled). */
export function BarListChart({ data, height }: { data: { label: string; value: number }[]; height?: number }) {
  const h = height ?? Math.max(120, data.length * 36 + 24);
  return (
    <div style={{ height: h }} role="img" aria-label={data.map((d) => `${d.label}: ${d.value}`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 36, bottom: 4, left: 8 }} barCategoryGap={8}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" allowDecimals={false} tick={{ fill: AXIS, fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={130} tick={{ fill: '#334155', fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={tooltipStyle} formatter={(v) => [v, 'Tickets']} />
          <Bar dataKey="value" isAnimationActive={false} fill={SERIES.blue} radius={[0, 4, 4, 0]} maxBarSize={22}>
            <LabelList dataKey="value" position="right" fill="#334155" fontSize={12} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Monthly created vs resolved (two series, one axis, legend + tooltip). */
export function TrendChart({ data }: { data: { month: string; created: number; resolved: number }[] }) {
  const label = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  };
  return (
    <div style={{ height: 260 }} role="img" aria-label={`Monthly tickets: ${data.map((d) => `${d.month} created ${d.created}, resolved ${d.resolved}`).join('; ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="month" tickFormatter={label} tick={{ fill: AXIS, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: AXIS, fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(m) => label(String(m))} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: '#334155' }} />
          <Line isAnimationActive={false} type="linear" dataKey="created" name="Created" stroke={SERIES.blue} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 5 }} />
          <Line isAnimationActive={false} type="linear" dataKey="resolved" name="Resolved" stroke={SERIES.orange} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
