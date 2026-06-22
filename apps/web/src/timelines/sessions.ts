/**
 * Live "clock-in" session helpers. A session is an in-app entry someone started (has a start time)
 * but hasn't clocked out of yet (no end time, no hours). The server flags these with `active: true`;
 * we fall back to the same rule for safety. Mirrors `isActiveSession` in the API's timelines module.
 */
import type { TimelineRecord } from './types';

/** Is this record a live, not-yet-closed clock-in session? */
export function isActiveSession(r: TimelineRecord): boolean {
  if (r.source !== 'db') return false;
  if (r.active === true) return true;
  return !!r.time_in && !r.time_out && (r.hours ?? 0) === 0;
}

/** Just the active sessions, most recently started first. */
export function activeSessions(records: TimelineRecord[]): TimelineRecord[] {
  return records
    .filter(isActiveSession)
    .sort((a, b) => sessionKey(b).localeCompare(sessionKey(a)));
}

const sessionKey = (r: TimelineRecord) => `${r.date ?? ''} ${r.time_in ?? ''}`;

/** "HH:MM" → minutes since midnight, or null if malformed. */
export function toMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/**
 * The local Date the session started, reconstructed from its date + time_in.
 * Workers clock in on their own machine, so interpreting `date`+`time_in` as local time is correct.
 */
export function sessionStart(r: TimelineRecord): Date | null {
  const mins = toMinutes(r.time_in);
  if (mins === null || !r.date) return null;
  const [y, mo, d] = r.date.split('-').map(Number);
  if (!y || !mo || !d) return null;
  return new Date(y, mo - 1, d, Math.floor(mins / 60), mins % 60, 0, 0);
}

/** Elapsed milliseconds since clock-in, clamped at 0 (never negative). */
export function elapsedMs(r: TimelineRecord, now: number): number {
  const start = sessionStart(r);
  if (!start) return 0;
  return Math.max(0, now - start.getTime());
}

/** "2h 14m" / "47m" / "just now" — compact elapsed label. */
export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  if (totalMin < 1) return 'just now';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

/** Current local clock as "HH:MM" (for prefilling time-in / time-out fields). */
export function nowHHMM(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Today's local date as "yyyy-mm-dd". */
export function todayIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Decimal hours between two "HH:MM" times on the same day, rounded to 3dp, or null if not computable.
 * (Shared by the entry form and clock-out.)
 */
export function diffHours(inT: string, outT: string): number | null {
  const a = toMinutes(inT);
  const b = toMinutes(outT);
  if (a === null || b === null || b <= a) return null;
  return Math.round(((b - a) / 60) * 1000) / 1000;
}

/** Final hours for a clock-out: prefer the real elapsed wall-clock; fall back to the HH:MM diff. */
export function clockOutHours(r: TimelineRecord, now: number): number {
  const ms = elapsedMs(r, now);
  if (ms > 0) return Math.min(24, Math.round((ms / 3600000) * 1000) / 1000);
  const fallback = r.time_in ? diffHours(r.time_in, nowHHMM(new Date(now))) : null;
  return fallback ?? 0;
}
