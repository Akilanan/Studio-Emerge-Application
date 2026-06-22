import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Radio, Square } from 'lucide-react';
import type { Team, TimelineRecord } from '@/timelines/types';
import { activeSessions, elapsedMs, formatDuration, clockOutHours, nowHHMM } from '@/timelines/sessions';
import { timelineEntriesKey } from '@/timelines/data';
import { TimelinesApi, apiError } from '@/lib/api';
import { Button } from '@/components/ui';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from '@/components/ui/toaster';

/** Re-render every `ms` so live timers tick. */
function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

const subtitle = (r: TimelineRecord) =>
  [r.projects, r.client, r.project_type].filter((v) => v && v !== '-').join(' · ');

/**
 * "Active now" — everyone currently clocked in on this team, with a live ticking timer and a one-click
 * Clock-out (fills in the time-out + hours). Reads from the unfiltered record set so sessions always
 * show regardless of dashboard filters. Renders nothing when no one is clocked in.
 */
export function ActiveSessions({
  records,
  team,
  onEdit,
}: {
  records: TimelineRecord[];
  team: Team;
  onEdit: (entry: TimelineRecord) => void;
}) {
  const now = useNow(1000);
  const qc = useQueryClient();
  const sessions = useMemo(() => activeSessions(records), [records]);

  const clockOut = useMutation({
    mutationFn: (r: TimelineRecord) =>
      TimelinesApi.updateEntry(r.id!, { timeOut: nowHHMM(new Date(now)), hours: clockOutHours(r, now) }),
    onSuccess: (_d, r) => {
      qc.invalidateQueries({ queryKey: timelineEntriesKey(team) });
      toast.success('Clocked out', `${r.name} · ${clockOutHours(r, now).toFixed(2)}h logged.`);
    },
    onError: (e) => toast.error('Could not clock out', apiError(e)),
  });

  if (sessions.length === 0) return null;

  return (
    <Card className="border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white">
      <CardContent className="pt-5">
        <div className="mb-3 flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          <Radio className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Active now</h3>
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
            {sessions.length} clocked in
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sessions.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-3 rounded-lg border border-emerald-100 bg-white px-3 py-2.5 shadow-sm"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-700">
                {initials(r.name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-slate-800">{r.name}</p>
                  <span className="tabnum shrink-0 text-sm font-bold text-emerald-700">
                    {formatDuration(elapsedMs(r, now))}
                  </span>
                </div>
                <p className="truncate text-xs text-slate-500">
                  {subtitle(r) || r.desc_of_work || 'Working'}
                  {r.time_in && <span className="text-slate-400"> · since {r.time_in}</span>}
                </p>
                <div className="mt-1.5 flex gap-1.5">
                  <Button
                    onClick={() => clockOut.mutate(r)}
                    loading={clockOut.isPending && clockOut.variables?.id === r.id}
                    className="h-7 bg-emerald-600 px-2.5 text-xs hover:bg-emerald-700 focus-visible:ring-emerald-500"
                  >
                    <Square className="h-3 w-3" /> Clock out
                  </Button>
                  <Button variant="ghost" onClick={() => onEdit(r)} className="h-7 px-2 text-xs">
                    <Pencil className="h-3 w-3" /> Edit
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
