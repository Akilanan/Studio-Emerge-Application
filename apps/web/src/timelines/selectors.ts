/**
 * Pure aggregation helpers over TimelineRecord[]. Bucketing rule (verified to reproduce every spec total):
 *   null / undefined / '' -> '(blank)';  '-' is kept literal;  hours null -> 0.
 */
import type { TimelineRecord } from './types';

export const BLANK = '(blank)';

export const MONTH_ORDER = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function bucket(v: string | null | undefined): string {
  return v === null || v === undefined || v === '' ? BLANK : v;
}

export function hoursOf(r: TimelineRecord): number {
  return r.hours ?? 0;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function sumHours(records: TimelineRecord[]): number {
  return round1(records.reduce((s, r) => s + hoursOf(r), 0));
}

export interface GroupSlice {
  key: string;
  hours: number;
  count: number;
}

/** Group + sum hours by a record field (using the bucketing rule), sorted by hours desc. */
export function groupByField(records: TimelineRecord[], field: keyof TimelineRecord): GroupSlice[] {
  return groupBy(records, (r) => bucket(r[field] as string | null | undefined));
}

export function groupBy(records: TimelineRecord[], keyFn: (r: TimelineRecord) => string): GroupSlice[] {
  const m = new Map<string, { hours: number; count: number }>();
  for (const r of records) {
    const k = keyFn(r);
    const cur = m.get(k) ?? { hours: 0, count: 0 };
    cur.hours += hoursOf(r);
    cur.count += 1;
    m.set(k, cur);
  }
  return [...m.entries()]
    .map(([key, v]) => ({ key, hours: round1(v.hours), count: v.count }))
    .sort((a, b) => b.hours - a.hours);
}

/** Keep the top N slices and fold the rest into an "Other" bucket. */
export function topN(slices: GroupSlice[], n: number, otherLabel = 'Other'): GroupSlice[] {
  if (slices.length <= n) return slices;
  const top = slices.slice(0, n);
  const rest = slices.slice(n);
  return [
    ...top,
    {
      key: otherLabel,
      hours: round1(rest.reduce((s, x) => s + x.hours, 0)),
      count: rest.reduce((s, x) => s + x.count, 0),
    },
  ];
}

/** Distinct bucketed values for a field, ordered by total hours desc (for filter options). */
export function distinctValues(records: TimelineRecord[], field: keyof TimelineRecord): string[] {
  return groupByField(records, field).map((s) => s.key);
}

/** Distinct months present, in calendar order. */
export function distinctMonths(records: TimelineRecord[]): string[] {
  const present = new Set(records.map((r) => r.month));
  return MONTH_ORDER.filter((m) => present.has(m));
}

export interface DayPoint {
  date: string;
  hours: number;
}

export function byDay(records: TimelineRecord[]): DayPoint[] {
  const m = new Map<string, number>();
  for (const r of records) {
    if (!r.date) continue; // a handful of records may lack a date; they still count in totals, not the time series
    m.set(r.date, (m.get(r.date) ?? 0) + hoursOf(r));
  }
  return [...m.entries()].map(([date, hours]) => ({ date, hours: round1(hours) })).sort((a, b) => a.date.localeCompare(b.date));
}

export interface MonthPoint {
  month: string;
  hours: number;
}

export function byMonth(records: TimelineRecord[]): MonthPoint[] {
  const m = new Map<string, number>();
  for (const r of records) m.set(r.month, (m.get(r.month) ?? 0) + hoursOf(r));
  return MONTH_ORDER.filter((mo) => m.has(mo)).map((month) => ({ month, hours: round1(m.get(month)!) }));
}

/** Time series stacked by person: [{ date, [name]: hours, ... }], plus the ordered key list. */
export function stackedByPerson(
  records: TimelineRecord[],
  by: 'date' | 'month',
): { rows: Array<Record<string, string | number>>; keys: string[] } {
  const members = groupByField(records, 'name').map((s) => s.key); // ordered by hours desc
  const buckets = new Map<string, Record<string, number>>();
  for (const r of records) {
    const x = by === 'date' ? r.date : r.month;
    if (!x) continue;
    const row = buckets.get(x) ?? {};
    row[r.name] = (row[r.name] ?? 0) + hoursOf(r);
    buckets.set(x, row);
  }
  const orderedX =
    by === 'date'
      ? [...buckets.keys()].sort((a, b) => a.localeCompare(b))
      : MONTH_ORDER.filter((mo) => buckets.has(mo));
  const rows = orderedX.map((x) => {
    const row: Record<string, string | number> = { x };
    const data = buckets.get(x)!;
    for (const k of members) row[k] = round1(data[k] ?? 0);
    return row;
  });
  return { rows, keys: members };
}

/** Active members = distinct names with > 0 logged hours. */
export function activeMembers(records: TimelineRecord[]): string[] {
  return groupByField(records, 'name')
    .filter((s) => s.hours > 0)
    .map((s) => s.key);
}

/** Active projects = distinct non-blank, non-"-" project values. */
export function activeProjects(records: TimelineRecord[]): string[] {
  return groupByField(records, 'projects')
    .map((s) => s.key)
    .filter((k) => k !== BLANK && k !== '-');
}

/** KPI: average hours per active person per active day. */
export function avgHoursPerPersonPerDay(records: TimelineRecord[]): number {
  const total = sumHours(records);
  const people = activeMembers(records).length;
  const days = new Set(records.map((r) => r.date)).size;
  if (!people || !days) return 0;
  return round1(total / people / days);
}
