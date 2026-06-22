import { useEffect, useMemo, useState } from 'react';
import type { TimelineRecord } from '@/timelines/types';
import { isActiveSession, nowHHMM, toMinutes } from '@/timelines/sessions';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, EmptyState } from '@/components/ui';

/**
 * An Excel-style linear DAY SHEET: one continuous time axis (08:00–18:00 by default), one row per
 * team member, each timed entry an absolutely-positioned block. Replaces the "shattered blocks" feel
 * with a single scannable grid. Dependency-free — pure divs + Tailwind + inline left/width %.
 *
 * "Timed" entries are those with a `time_in`. Active sessions (clocked in, not out) draw in emerald and
 * run their right edge to *now*. Untimed entries (hours only, no time_in) are counted in a footnote.
 */

/** A whole hour of minutes. */
const HOUR = 60;
/** Clamp the visible window to a sensible working span. */
const WINDOW_FLOOR = 6 * HOUR; // 06:00
const WINDOW_CEIL = 22 * HOUR; // 22:00
const DEFAULT_START = 8 * HOUR; // 08:00
const DEFAULT_END = 18 * HOUR; // 18:00

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const snap5 = (m: number) => Math.round(m / 5) * 5;
const floorHour = (m: number) => Math.floor(m / HOUR) * HOUR;
const ceilHour = (m: number) => Math.ceil(m / HOUR) * HOUR;
const fmtHHMM = (m: number) => {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
};

/** Re-render every minute so active blocks + the "now" line keep advancing. */
function useNowMinute(): string {
  const [now, setNow] = useState(() => nowHHMM(new Date()));
  useEffect(() => {
    const id = setInterval(() => setNow(nowHHMM(new Date())), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const ALL = '__all__';

interface Block {
  record: TimelineRecord;
  name: string;
  active: boolean;
  /** Snapped start/end minutes within the day. */
  start: number;
  end: number;
  label: string;
  title: string;
}

export function TimelineGrid({
  records,
  onEdit,
  canEdit,
}: {
  records: TimelineRecord[];
  onEdit: (entry: TimelineRecord) => void;
  canEdit: boolean;
}) {
  const nowLabel = useNowMinute();

  // Distinct dates present, newest first; the headline date defaults to the newest.
  const dates = useMemo(
    () => [...new Set(records.map((r) => r.date).filter(Boolean))].sort((a, b) => b.localeCompare(a)),
    [records],
  );
  const [date, setDate] = useState<string>(() => dates[0] ?? '');
  // If the data changes and the chosen date vanishes, fall back to the newest available.
  const activeDate = dates.includes(date) ? date : dates[0] ?? '';

  // Scope: all team (consolidated rows) vs a single member.
  const [scope, setScope] = useState<string>(ALL);

  const view = useMemo(
    () => computeDay(records, activeDate, nowLabel),
    [records, activeDate, nowLabel],
  );

  // Member options come from this day's timed entries (so the picker only offers people with blocks).
  const members = view.members;
  const effectiveScope = scope !== ALL && members.includes(scope) ? scope : ALL;
  const rows = effectiveScope === ALL ? members : [effectiveScope];
  const visibleBlocks =
    effectiveScope === ALL ? view.blocks : view.blocks.filter((b) => b.name === effectiveScope);

  const isToday = activeDate === todayLocal();
  const nowMin = toMinutes(nowLabel) ?? 0;
  // Show the marker while the clock is at/after the window start (no upper bound, so it
  // stays visible past the 22:00 ceiling); pin its position to the window edge.
  const showNowLine = isToday && nowMin >= view.windowStart;
  const nowMarkerMin = Math.min(nowMin, view.windowEnd);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
        <div>
          <CardTitle className="text-base">Day sheet</CardTitle>
          <p className="mt-0.5 text-xs text-slate-400">
            One continuous time axis · 5-minute increments · emerald = clocked in now.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Day"
            value={activeDate}
            onChange={(e) => setDate(e.target.value)}
            className="w-auto min-w-[10rem]"
          >
            {dates.length === 0 && <option value="">No dates</option>}
            {dates.map((d) => (
              <option key={d} value={d}>
                {formatDateLabel(d)}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Scope"
            value={effectiveScope}
            onChange={(e) => setScope(e.target.value)}
            className="w-auto min-w-[10rem]"
          >
            <option value={ALL}>All team ({members.length})</option>
            {members.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {view.blocks.length === 0 ? (
          <EmptyState
            title="No timed entries for this day"
            hint={
              view.untimed > 0
                ? `${view.untimed} entr${view.untimed === 1 ? 'y has' : 'ies have'} hours logged but no clock-in time.`
                : 'Clock in or log work with a time-in to see it on the grid.'
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <div className="min-w-[44rem]">
                {/* Hour tick header */}
                <div className="flex">
                  <div className="w-32 shrink-0" />
                  <div className="relative h-5 flex-1">
                    {view.hours.map((h) => (
                      <span
                        key={h}
                        className="absolute -translate-x-1/2 text-[10px] font-medium tabular-nums text-slate-400"
                        style={{ left: `${pctOf(h, view)}%` }}
                      >
                        {fmtHHMM(h)}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Rows */}
                <div className="mt-1 space-y-1.5">
                  {rows.map((name) => {
                    const rowBlocks = visibleBlocks.filter((b) => b.name === name);
                    return (
                      <div key={name} className="flex items-stretch">
                        <div
                          className="flex w-32 shrink-0 items-center pr-2 text-sm font-medium text-slate-700"
                          title={name}
                        >
                          <span className="truncate">{name}</span>
                        </div>
                        <div className="relative h-9 flex-1 rounded-md border border-slate-200 bg-slate-50/60">
                          {/* Hour gridlines */}
                          {view.hours.map((h) => (
                            <div
                              key={`h-${h}`}
                              className="absolute inset-y-0 w-px bg-slate-200"
                              style={{ left: `${pctOf(h, view)}%` }}
                            />
                          ))}
                          {/* 15-minute gridlines (lighter) */}
                          {view.quarters.map((q) => (
                            <div
                              key={`q-${q}`}
                              className="absolute inset-y-0 w-px bg-slate-100"
                              style={{ left: `${pctOf(q, view)}%` }}
                            />
                          ))}
                          {/* "Now" marker */}
                          {showNowLine && (
                            <div
                              className="absolute inset-y-0 z-20 w-0.5 bg-emerald-500"
                              style={{ left: `${pctOf(nowMarkerMin, view)}%` }}
                              title={`Now · ${nowLabel}`}
                            />
                          )}
                          {/* Blocks */}
                          {rowBlocks.map((b, i) => {
                            // Clamp endpoints to the window so a block running past the
                            // ceiling can't overflow the grid (width > 100%).
                            const s = clamp(b.start, view.windowStart, view.windowEnd);
                            const e = clamp(b.end, view.windowStart, view.windowEnd);
                            const left = ((s - view.windowStart) / view.windowMins) * 100;
                            const width = Math.max(0.8, ((e - s) / view.windowMins) * 100);
                            const interactive = canEdit;
                            return (
                              <div
                                key={b.record.id ?? `${b.name}-${b.start}-${i}`}
                                role={interactive ? 'button' : undefined}
                                tabIndex={interactive ? 0 : undefined}
                                onClick={interactive ? () => onEdit(b.record) : undefined}
                                onKeyDown={
                                  interactive
                                    ? (e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          onEdit(b.record);
                                        }
                                      }
                                    : undefined
                                }
                                title={b.title}
                                className={cn(
                                  'absolute top-1 bottom-1 z-10 flex items-center overflow-hidden rounded px-1.5 text-[11px] font-medium',
                                  b.active
                                    ? 'animate-pulse bg-emerald-500 text-white'
                                    : 'border border-brand-200 bg-brand-100 text-brand-700',
                                  interactive &&
                                    'cursor-pointer hover:ring-2 hover:ring-brand-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                                )}
                                style={{ left: `${left}%`, width: `${width}%` }}
                              >
                                {width > 6 && <span className="truncate">{b.label}</span>}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {view.untimed > 0 && (
              <p className="mt-3 text-xs text-slate-400">
                {view.untimed} untimed entr{view.untimed === 1 ? 'y' : 'ies'} (hours only, not shown on
                the grid).
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

interface DayView {
  members: string[];
  blocks: Block[];
  untimed: number;
  windowStart: number;
  windowEnd: number;
  windowMins: number;
  hours: number[];
  quarters: number[];
}

/** % position of an absolute minute value within the window. */
function pctOf(minute: number, v: { windowStart: number; windowMins: number }): number {
  return ((minute - v.windowStart) / v.windowMins) * 100;
}

/** Today's local date as yyyy-mm-dd (for the "now" line decision). */
function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDateLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const blockLabel = (r: TimelineRecord): string =>
  (r.projects && r.projects !== '-' ? r.projects : null) ?? r.desc_of_work ?? r.name;

/**
 * Build the per-day grid model: the visible time window, member rows, positioned blocks, and the
 * untimed count. Pure + deterministic given (records, date, now) — safe to memoize.
 */
function computeDay(records: TimelineRecord[], date: string, nowLabel: string): DayView {
  const empty: DayView = {
    members: [],
    blocks: [],
    untimed: 0,
    windowStart: DEFAULT_START,
    windowEnd: DEFAULT_END,
    windowMins: DEFAULT_END - DEFAULT_START,
    hours: hoursBetween(DEFAULT_START, DEFAULT_END),
    quarters: quartersBetween(DEFAULT_START, DEFAULT_END),
  };
  if (!date) return empty;

  const ofDay = records.filter((r) => r.date === date);
  const nowMin = toMinutes(nowLabel) ?? DEFAULT_END;

  const timed: Block[] = [];
  let untimed = 0;
  for (const r of ofDay) {
    const inMin = toMinutes(r.time_in);
    if (inMin === null) {
      // Has hours but no clock-in → untimed (not drawable on a time axis).
      if ((r.hours ?? 0) > 0) untimed += 1;
      continue;
    }
    const active = isActiveSession(r);
    // End = time_out, or for an active session, *now* (clamped to the window ceiling so an
    // active block never exceeds the grid); fall back to a short minimum block.
    const outMin = active ? Math.min(nowMin, WINDOW_CEIL) : toMinutes(r.time_out);
    const rawEnd = outMin !== null && outMin > inMin ? outMin : inMin + 5;
    const start = snap5(inMin);
    const end = Math.max(start + 5, snap5(rawEnd));
    const outDisplay = active ? nowLabel : r.time_out || nowLabel;
    const desc = (r.projects && r.projects !== '-' ? r.projects : null) ?? r.desc_of_work ?? '—';
    timed.push({
      record: r,
      name: r.name,
      active,
      start,
      end,
      label: blockLabel(r),
      title: `${r.name} · ${r.time_in}–${outDisplay} · ${(r.hours ?? 0)}h · ${desc}`,
    });
  }

  if (timed.length === 0) {
    return { ...empty, untimed };
  }

  const earliest = Math.min(...timed.map((b) => b.start));
  const latest = Math.max(...timed.map((b) => b.end));
  let windowStart = clamp(floorHour(earliest), WINDOW_FLOOR, WINDOW_CEIL - HOUR);
  let windowEnd = clamp(ceilHour(latest), WINDOW_FLOOR + HOUR, WINDOW_CEIL);
  if (windowEnd <= windowStart) {
    windowStart = DEFAULT_START;
    windowEnd = DEFAULT_END;
  }
  const windowMins = windowEnd - windowStart;

  // Member rows ordered by their first clock-in (earliest at top).
  const firstIn = new Map<string, number>();
  for (const b of timed) {
    const cur = firstIn.get(b.name);
    if (cur === undefined || b.start < cur) firstIn.set(b.name, b.start);
  }
  const members = [...firstIn.keys()].sort(
    (a, b) => (firstIn.get(a)! - firstIn.get(b)!) || a.localeCompare(b),
  );

  return {
    members,
    blocks: timed,
    untimed,
    windowStart,
    windowEnd,
    windowMins,
    hours: hoursBetween(windowStart, windowEnd),
    quarters: quartersBetween(windowStart, windowEnd),
  };
}

/** Hour tick marks within [start, end] inclusive. */
function hoursBetween(start: number, end: number): number[] {
  const out: number[] = [];
  for (let h = start; h <= end; h += HOUR) out.push(h);
  return out;
}

/** 15-minute marks strictly between the hour ticks (skips the on-the-hour positions). */
function quartersBetween(start: number, end: number): number[] {
  const out: number[] = [];
  for (let m = start; m <= end; m += 15) {
    if (m % HOUR !== 0) out.push(m);
  }
  return out;
}
