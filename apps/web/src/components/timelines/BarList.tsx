import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { GroupSlice } from '@/timelines/selectors';
import { EmptyState } from '@/components/ui';

/**
 * Ranked horizontal bar list (Tremor-style). Clean for many categories, clickable to filter or drill in.
 * `selected` highlights active keys; `onSelect` fires on a row click (e.g. toggle a filter / open a drilldown).
 * `onOpen`, when given, adds a trailing ↗ button per row (e.g. open a member's full profile) without
 * triggering the row's `onSelect`. The synthetic "Other" bucket is never interactive.
 */
export function BarList({
  data,
  max = 12,
  onSelect,
  onOpen,
  selected = [],
  color = '#6366f1',
  unit = 'h',
  emptyHint,
}: {
  data: GroupSlice[];
  max?: number;
  onSelect?: (key: string) => void;
  onOpen?: (key: string) => void;
  selected?: string[];
  color?: string;
  unit?: string;
  emptyHint?: string;
}) {
  const shown = data.slice(0, max);
  const peak = Math.max(1, ...shown.map((s) => s.hours));

  if (shown.length === 0) {
    return <EmptyState title="No data" hint={emptyHint ?? 'No entries match the current filters.'} />;
  }

  return (
    <div className="space-y-1.5">
      {shown.map((s) => {
        const isSel = selected.includes(s.key);
        const pct = Math.max(2, (s.hours / peak) * 100);
        const interactive = !!onSelect && s.key !== 'Other';
        const showOpen = !!onOpen && s.key !== 'Other';
        return (
          <div
            key={s.key}
            className={cn(
              'group relative flex items-center rounded-md text-left text-sm',
              isSel && 'ring-1 ring-brand-400',
            )}
            title={`${s.key}: ${s.hours} ${unit} · ${s.count} entries`}
          >
            <span
              className="pointer-events-none absolute inset-y-0 left-0 rounded-md"
              style={{ width: `${pct}%`, backgroundColor: color, opacity: isSel ? 0.28 : 0.14 }}
            />
            <button
              type="button"
              disabled={!interactive}
              onClick={interactive ? () => onSelect!(s.key) : undefined}
              className={cn(
                'relative z-10 flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-2.5 py-1.5',
                interactive && 'cursor-pointer hover:ring-1 hover:ring-slate-200',
              )}
            >
              <span className="truncate font-medium text-slate-700">{s.key}</span>
              <span className="tabnum whitespace-nowrap text-slate-500">
                {s.hours.toLocaleString()} {unit}
              </span>
            </button>
            {showOpen && (
              <button
                type="button"
                onClick={() => onOpen!(s.key)}
                title="Open full detail"
                className="relative z-10 mr-1 rounded-md p-1 text-slate-300 transition-colors hover:bg-white hover:text-brand-600 group-hover:text-slate-400"
              >
                <ArrowUpRight className="h-4 w-4" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
