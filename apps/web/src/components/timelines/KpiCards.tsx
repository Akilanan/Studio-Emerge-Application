import { useMemo } from 'react';
import { CalendarRange, Clock, FolderKanban, Layers, ListChecks, Users, Wallet } from 'lucide-react';
import type { TimelineRecord, Team } from '@/timelines/types';
import { activeMembers, activeProjects, avgHoursPerPersonPerDay, hoursOf, round1, sumHours } from '@/timelines/selectors';
import { Card, CardContent } from '@/components/ui/card';

function Kpi({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {icon}
          {label}
        </div>
        <div className="tabnum mt-2 text-2xl font-bold text-slate-800">{value}</div>
        {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}

export function KpiCards({
  records,
  team,
  isBillable = () => false,
}: {
  records: TimelineRecord[];
  team: Team;
  /** Classifier from the admin-managed billable-clients list (detailing only). */
  isBillable?: (r: TimelineRecord) => boolean;
}) {
  const m = useMemo(() => {
    const total = sumHours(records);
    const dates = records.map((r) => r.date).filter((d): d is string => !!d).sort();
    const billable = team === 'detailing' ? round1(records.filter((r) => isBillable(r)).reduce((s, r) => s + hoursOf(r), 0)) : 0;
    const internal = team === 'detailing' ? round1(records.filter((r) => !isBillable(r)).reduce((s, r) => s + hoursOf(r), 0)) : 0;
    return {
      total,
      entries: records.length,
      members: activeMembers(records).length,
      projects: activeProjects(records).length,
      avg: avgHoursPerPersonPerDay(records),
      dateMin: dates[0] ?? '—',
      dateMax: dates[dates.length - 1] ?? '—',
      billable,
      internal,
      billablePct: total > 0 ? Math.round((billable / total) * 100) : 0,
    };
  }, [records, team, isBillable]);

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
      <Kpi icon={<Clock className="h-4 w-4 text-brand-600" />} label="Total hours" value={m.total.toLocaleString()} sub={`${m.entries.toLocaleString()} entries`} />
      <Kpi icon={<ListChecks className="h-4 w-4 text-muted-foreground" />} label="Entries" value={m.entries.toLocaleString()} />
      <Kpi icon={<Users className="h-4 w-4 text-muted-foreground" />} label="Members" value={String(m.members)} sub="with logged time" />
      <Kpi icon={<FolderKanban className="h-4 w-4 text-muted-foreground" />} label="Projects" value={String(m.projects)} sub="active" />
      <Kpi icon={<Layers className="h-4 w-4 text-muted-foreground" />} label="Avg h/person/day" value={m.avg.toString()} />
      {team === 'detailing' ? (
        <Kpi icon={<Wallet className="h-4 w-4 text-score-good" />} label="Billable" value={`${m.billablePct}%`} sub={`${m.billable.toLocaleString()} h · Internal ${m.internal.toLocaleString()} h`} />
      ) : (
        <Kpi icon={<CalendarRange className="h-4 w-4 text-muted-foreground" />} label="Date range" value={m.dateMin.slice(5)} sub={`to ${m.dateMax.slice(5)}`} />
      )}
    </div>
  );
}
