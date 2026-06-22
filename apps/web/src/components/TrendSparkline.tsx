import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts';

/** Tiny inline sparkline of period shop-drawing averages (0..1), for the dashboard table. */
export function TrendSparkline({ values, width = 96, height = 28 }: { values: number[]; width?: number; height?: number }) {
  if (values.length === 0) {
    return <span className="text-xs text-slate-300">no data</span>;
  }
  const data = values.map((v, i) => ({ i, v }));
  return (
    <div style={{ width, height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 2, bottom: 2, left: 0, right: 0 }}>
          <YAxis hide domain={[0, 1]} />
          <Line type="monotone" dataKey="v" stroke="#6366f1" strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
