import { useMemo } from 'react';
import type { TimelineRecord } from '@/timelines/types';
import { bucket, hoursOf, round1 } from '@/timelines/selectors';
import { EmptyState } from '@/components/ui';

/** Heatmap matrix of summed hours: rows = rowField values, cols = colField values. */
export function Matrix({
  records,
  rowField,
  colField,
  rowOrder,
  colOrder,
}: {
  records: TimelineRecord[];
  rowField: keyof TimelineRecord;
  colField: keyof TimelineRecord;
  rowOrder?: string[];
  colOrder?: string[];
}) {
  const { rows, cols, cells, rowTotals, colTotals, peak } = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    const rowSet = new Set<string>();
    const colSet = new Set<string>();
    for (const r of records) {
      const rk = bucket(r[rowField] as string | null);
      const ck = bucket(r[colField] as string | null);
      rowSet.add(rk);
      colSet.add(ck);
      const inner = map.get(rk) ?? new Map<string, number>();
      inner.set(ck, (inner.get(ck) ?? 0) + hoursOf(r));
      map.set(rk, inner);
    }
    const order = (set: Set<string>, ord?: string[]) =>
      ord ? ord.filter((x) => set.has(x)).concat([...set].filter((x) => !ord.includes(x))) : [...set].sort();
    const rows = order(rowSet, rowOrder);
    const cols = order(colSet, colOrder);
    let peak = 0;
    const rowTotals: Record<string, number> = {};
    const colTotals: Record<string, number> = {};
    for (const rk of rows) {
      for (const ck of cols) {
        const v = map.get(rk)?.get(ck) ?? 0;
        peak = Math.max(peak, v);
        rowTotals[rk] = (rowTotals[rk] ?? 0) + v;
        colTotals[ck] = (colTotals[ck] ?? 0) + v;
      }
    }
    return { rows, cols, cells: map, rowTotals, colTotals, peak: Math.max(1, peak) };
  }, [records, rowField, colField, rowOrder, colOrder]);

  if (rows.length === 0) return <EmptyState title="No data" hint="No entries match the current filters." />;

  const label = (s: string) => (s === '-' ? '—' : s);

  return (
    <div className="overflow-auto">
      <table className="border-collapse text-xs">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-white px-2 py-1.5 text-left font-semibold text-slate-500"></th>
            {cols.map((c) => (
              <th key={c} className="px-2 py-1.5 text-center font-semibold text-slate-500">{label(c)}</th>
            ))}
            <th className="px-2 py-1.5 text-right font-semibold text-slate-500">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-2 py-1 font-medium text-slate-600">{label(r)}</td>
              {cols.map((c) => {
                const v = round1(cells.get(r)?.get(c) ?? 0);
                const intensity = v / peak;
                return (
                  <td
                    key={c}
                    className="tabnum px-2 py-1 text-center text-slate-700"
                    style={{ backgroundColor: v > 0 ? `rgba(99,102,241,${0.08 + intensity * 0.5})` : undefined }}
                    title={`${label(r)} · ${label(c)}: ${v} h`}
                  >
                    {v > 0 ? v : ''}
                  </td>
                );
              })}
              <td className="tabnum px-2 py-1 text-right font-semibold text-slate-600">{round1(rowTotals[r] ?? 0)}</td>
            </tr>
          ))}
          <tr className="border-t border-slate-200">
            <td className="sticky left-0 z-10 bg-white px-2 py-1 font-semibold text-slate-500">Total</td>
            {cols.map((c) => (
              <td key={c} className="tabnum px-2 py-1 text-center font-semibold text-slate-500">{round1(colTotals[c] ?? 0)}</td>
            ))}
            <td className="px-2 py-1"></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
