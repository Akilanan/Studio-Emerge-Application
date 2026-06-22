import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { GroupSlice } from '@/timelines/selectors';
import { EmptyState } from '@/components/ui';

const PALETTE = ['#6366f1', '#16a34a', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#ef4444', '#64748b', '#0ea5e9', '#84cc16'];

/** Donut chart for small-cardinality splits (2D vs 3D, billable vs internal, QC vs production…). */
export function Donut({ data, height = 240, unit = 'h' }: { data: GroupSlice[]; height?: number; unit?: string }) {
  if (data.length === 0 || data.every((d) => d.hours === 0)) {
    return <EmptyState title="No data" hint="No entries match the current filters." />;
  }
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="hours"
            nameKey="key"
            innerRadius="55%"
            outerRadius="80%"
            paddingAngle={1}
            isAnimationActive={false}
          >
            {data.map((d, i) => (
              <Cell key={d.key} fill={PALETTE[i % PALETTE.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(v: number, n: string) => [`${v} ${unit}`, n]} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
