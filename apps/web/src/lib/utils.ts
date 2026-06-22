import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { scoreBand, type ScoreBand } from '@detailer/scoring';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a 0..1 fraction as a percent string. null -> em dash. */
export function pct(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined) return '—';
  return `${(value * 100).toFixed(decimals)}%`;
}

/** Format a score (0..1) against its max (0..1) as "62% / 90%"-style context. */
export function scoreOfMax(value: number | null | undefined, max: number, decimals = 0): string {
  if (value === null || value === undefined) return '—';
  return `${(value * 100).toFixed(decimals)}% of ${(max * 100).toFixed(0)}%`;
}

export interface ScoreColors {
  band: ScoreBand;
  text: string;
  pill: string;
  bar: string;
  ring: string;
}

/** Map a fraction-of-max (0..1) to consistent semantic colors (green/amber/red). */
export function scoreColors(fractionOfMax: number | null | undefined): ScoreColors {
  if (fractionOfMax === null || fractionOfMax === undefined) {
    return { band: 'BAD', text: 'text-slate-400', pill: 'bg-slate-100 text-slate-500', bar: 'bg-slate-300', ring: '#cbd5e1' };
  }
  const band = scoreBand(fractionOfMax);
  switch (band) {
    case 'GOOD':
      return { band, text: 'text-score-good', pill: 'bg-score-good-bg text-score-good', bar: 'bg-score-good', ring: '#16a34a' };
    case 'WARN':
      return { band, text: 'text-score-warn', pill: 'bg-score-warn-bg text-score-warn', bar: 'bg-score-warn', ring: '#d97706' };
    default:
      return { band, text: 'text-score-bad', pill: 'bg-score-bad-bg text-score-bad', bar: 'bg-score-bad', ring: '#dc2626' };
  }
}

/** The fiscal year (April–March) that a given calendar date falls in. */
export function currentFiscalYear(now = new Date()): number {
  const month = now.getUTCMonth(); // 0=Jan
  return month >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

/** Build a small list of selectable fiscal years around the current one. */
export function fiscalYearOptions(span = 3): number[] {
  const base = currentFiscalYear();
  return Array.from({ length: span }, (_, i) => base - (span - 1) + i);
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Period options (1..24) for a fiscal year with human labels — mirrors the API's periods.util. */
export function periodOptions(year: number): Array<{ index: number; label: string }> {
  return Array.from({ length: 24 }, (_, i) => {
    const periodIndex = i + 1;
    const monthOffset = Math.floor((periodIndex - 1) / 2);
    const isSecondHalf = (periodIndex - 1) % 2 === 1;
    const monthFromMarch = 3 + monthOffset;
    const calendarMonth = (monthFromMarch % 12) + 1;
    const calendarYear = monthFromMarch >= 12 ? year + 1 : year;
    const abbr = MONTH_ABBR[calendarMonth - 1];
    const startDay = isSecondHalf ? 16 : 1;
    const endDay = isSecondHalf ? new Date(Date.UTC(calendarYear, calendarMonth, 0)).getUTCDate() : 15;
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    return { index: periodIndex, label: `${abbr} ${pad(startDay)}–${pad(endDay)}` };
  });
}

/** Minutes -> "Xh Ym" (or "Ym"). */
export function formatMinutes(min: number | null | undefined): string {
  if (min === null || min === undefined) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
