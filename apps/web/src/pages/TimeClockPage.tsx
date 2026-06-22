import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, LogIn, LogOut, Users } from 'lucide-react';
import { WorkSessionsApi, apiError } from '@/lib/api';
import type { ActiveSession, WorkSession } from '@/lib/types';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  KpiCard,
  PageHeader,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { toast } from '@/components/ui/toaster';
import { useAuth } from '@/auth/AuthContext';

/** Seconds -> "2h 15m" (drops the hour part when under an hour). */
function secondsToHhMm(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

/** Seconds -> "01:02:03". */
function secondsToClock(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

/** ISO timestamp -> "14:05" (local time). Em dash for empty/invalid. */
function hhmm(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
}

/** Seconds since the given ISO clock-in until `nowMs`. */
function elapsedSince(iso: string, nowMs: number): number {
  const start = new Date(iso).getTime();
  if (Number.isNaN(start)) return 0;
  return Math.max(0, Math.floor((nowMs - start) / 1000));
}

export function TimeClockPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const employeeId = user?.employeeId ?? null;
  const today = new Date().toISOString().slice(0, 10);

  // One interval drives every live timer on the page.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const {
    data: summary,
    isLoading: summaryLoading,
  } = useQuery({
    queryKey: ['day-summary', employeeId, today],
    queryFn: () => WorkSessionsApi.daySummary(employeeId as string, today),
    enabled: !!employeeId,
    // Keep "today" fresh if the same person clocks in/out from another device.
    refetchInterval: 30000,
  });

  const { data: activeSessions = [], isLoading: activeLoading } = useQuery({
    queryKey: ['active-sessions'],
    queryFn: () => WorkSessionsApi.active(),
    // Live "Active now" board — pick up other people clocking in/out without a manual refresh.
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['day-summary', employeeId, today] });
    qc.invalidateQueries({ queryKey: ['active-sessions'] });
  };

  const clockIn = useMutation({
    mutationFn: () => WorkSessionsApi.clockIn({}),
    onSuccess: () => {
      invalidate();
      toast.success('Clocked in', 'Your session has started.');
    },
    onError: (e) => toast.error('Could not clock in', apiError(e)),
  });

  const clockOut = useMutation({
    mutationFn: () => WorkSessionsApi.clockOut({}),
    onSuccess: () => {
      invalidate();
      toast.success('Clocked out', 'Your session has ended.');
    },
    onError: (e) => toast.error('Could not clock out', apiError(e)),
  });

  const sessions = summary?.sessions ?? [];
  const isOpen = summary?.open ?? false;

  // The currently-open session today (if any).
  const openSession: WorkSession | undefined = useMemo(
    () => sessions.find((s) => s.open),
    [sessions],
  );

  // Live elapsed for the big timer: prefer the matching ActiveSession's base if present,
  // otherwise compute straight from the open session's clockIn.
  const myActive: ActiveSession | undefined = useMemo(
    () => (employeeId ? activeSessions.find((a) => a.employeeId === employeeId) : undefined),
    [activeSessions, employeeId],
  );

  const liveElapsed = (() => {
    if (!isOpen || !openSession) return 0;
    return elapsedSince(openSession.clockIn, now);
  })();

  // Total worked today = closed-session total + the live open session's elapsed.
  const totalToday = (summary?.totalSeconds ?? 0) + (isOpen ? liveElapsed : 0);

  const sortedSessions = useMemo(
    () =>
      [...sessions].sort(
        (a, b) => new Date(a.clockIn).getTime() - new Date(b.clockIn).getTime(),
      ),
    [sessions],
  );

  const busy = clockIn.isPending || clockOut.isPending;

  if (!employeeId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Time Clock" subtitle="Clock in and out — breaks are separate sessions" />
        <EmptyState
          title="Your login isn't linked to an employee record"
          hint="Ask an admin to link your user account to an employee before you can clock in and out."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Time Clock" subtitle="Clock in and out — breaks are separate sessions" />

      {/* Big live timer */}
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-8 sm:flex-row sm:justify-between sm:py-6">
          <div className="flex items-center gap-4">
            <div
              className={
                isOpen
                  ? 'flex h-14 w-14 items-center justify-center rounded-full bg-score-good-bg text-score-good'
                  : 'flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400'
              }
            >
              <Clock className="h-7 w-7" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                {isOpen ? 'On the clock' : 'Not clocked in'}
              </p>
              <p className="font-mono text-4xl font-semibold tabular-nums text-slate-800">
                {isOpen ? secondsToClock(liveElapsed) : '00:00:00'}
              </p>
              {isOpen && openSession && (
                <p className="mt-0.5 text-xs text-slate-400">since {hhmm(openSession.clockIn)}</p>
              )}
            </div>
          </div>

          {isOpen ? (
            <Button
              variant="danger"
              className="h-12 px-6 text-base"
              loading={clockOut.isPending}
              disabled={busy}
              onClick={() => clockOut.mutate()}
            >
              <LogOut className="h-5 w-5" /> Clock out
            </Button>
          ) : (
            <Button
              className="h-12 px-6 text-base"
              loading={clockIn.isPending}
              disabled={busy}
              onClick={() => clockIn.mutate()}
            >
              <LogIn className="h-5 w-5" /> Clock in
            </Button>
          )}
        </CardContent>
      </Card>

      {/* KPIs */}
      {summaryLoading ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Total worked today" value={secondsToHhMm(totalToday)} hint="Across all sessions" />
          <KpiCard label="Sessions today" value={sessions.length} hint="Breaks split sessions" />
          <KpiCard
            label="Status"
            value={isOpen ? 'Working' : 'Clocked out'}
            accent={isOpen ? 'text-score-good' : undefined}
          />
        </div>
      )}

      {/* Today's segments */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Today's segments</CardTitle>
        </CardHeader>
        <CardContent>
          {summaryLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : sortedSessions.length === 0 ? (
            <EmptyState
              title="No sessions yet today"
              hint="Clock in above to start tracking your time."
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Clock in</Th>
                  <Th>Clock out</Th>
                  <Th>Duration</Th>
                </tr>
              </thead>
              <tbody>
                {sortedSessions.map((s) => {
                  const duration = s.open ? liveElapsed : s.durationSeconds;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <Td className="whitespace-nowrap text-slate-700">{hhmm(s.clockIn)}</Td>
                      <Td className="whitespace-nowrap text-slate-600">
                        {s.open ? <span className="text-score-good">— active</span> : hhmm(s.clockOut)}
                      </Td>
                      <Td className="whitespace-nowrap tabular-nums text-slate-700">
                        {secondsToHhMm(duration)}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Active now */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-brand-600" /> Active now
          </CardTitle>
        </CardHeader>
        <CardContent>
          {activeLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : activeSessions.length === 0 ? (
            <EmptyState title="Nobody is clocked in right now" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {activeSessions.map((a) => {
                // Re-derive elapsed from clockIn each tick; fall back to the server base.
                const base = elapsedSince(a.clockIn, now) || a.elapsedSeconds;
                return (
                  <li key={a.id} className="flex items-center justify-between gap-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-2 w-2 shrink-0 animate-pulse rounded-full bg-score-good" />
                      <span className="text-sm font-medium text-slate-700">
                        {a.employeeName ?? 'Unknown'}
                        {a.employeeId === employeeId && (
                          <span className="ml-1.5 text-xs font-normal text-slate-400">(you)</span>
                        )}
                      </span>
                    </div>
                    <span className="font-mono text-sm tabular-nums text-slate-600">
                      {secondsToClock(base)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
