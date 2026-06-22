import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TimelineRecord } from '@/timelines/types';
import { byDay, byMonth, stackedByPerson } from '@/timelines/selectors';
import { EmptyState } from '@/components/ui';

const PALETTE = ['#6366f1', '#16a34a', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#ef4444', '#64748b', '#0ea5e9', '#84cc16'];

export function TimeSeriesChart({
  records,
  by,
  stacked,
  height = 300,
}: {
  records: TimelineRecord[];
  by: 'date' | 'month';
  stacked: boolean;
  height?: number;
}) {
  const { rows, keys } = useMemo(() => {
    if (stacked) return stackedByPerson(records, by);
    const pts = by === 'date' ? byDay(records) : byMonth(records);
    return {
      rows: pts.map((p) => ({ x: 'date' in p ? (p as { date: string }).date : (p as { month: string }).month, Total: p.hours })),
      keys: ['Total'],
    };
  }, [records, by, stacked]);

  if (rows.length === 0) return <EmptyState title="No data" hint="No entries match the current filters." />;

  const fmtX = (x: string) => (by === 'date' ? x.slice(5) : x.slice(0, 3));
  const tickInterval = by === 'date' ? Math.ceil(rows.length / 12) : 0;

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {by === 'date' ? (
          <AreaChart data={rows} margin={{ top: 8, right: 12, left: -14, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
            <XAxis dataKey="x" tickFormatter={fmtX} interval={tickInterval} tick={{ fontSize: 10, fill: '#94a3b8' }} />
            <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} unit="h" />
            <Tooltip formatter={(v: number, n: string) => [`${v} h`, n]} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
            {stacked && <Legend wrapperStyle={{ fontSize: 11 }} />}
            {keys.map((k, i) => (
              <Area
                key={k}
                type="monotone"
                dataKey={k}
                stackId="1"
                stroke={PALETTE[i % PALETTE.length]}
                fill={PALETTE[i % PALETTE.length]}
                fillOpacity={stacked ? 0.55 : 0.18}
                strokeWidth={2}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        ) : (
          <BarChart data={rows} margin={{ top: 8, right: 12, left: -14, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
            <XAxis dataKey="x" tickFormatter={fmtX} tick={{ fontSize: 11, fill: '#94a3b8' }} />
            <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} unit="h" />
            <Tooltip formatter={(v: number, n: string) => [`${v} h`, n]} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
            {stacked && <Legend wrapperStyle={{ fontSize: 11 }} />}
            {keys.map((k, i) => (
              <Bar key={k} dataKey={k} stackId="1" fill={PALETTE[i % PALETTE.length]} radius={stacked ? 0 : [5, 5, 0, 0]} isAnimationActive={false} />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
