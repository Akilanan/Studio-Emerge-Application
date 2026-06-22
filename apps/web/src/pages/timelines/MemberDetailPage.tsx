import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarRange, Clock, FolderKanban } from 'lucide-react';
import type { Team } from '@/timelines/types';
import { useTimeline } from '@/timelines/data';
import { activeProjects, distinctMonths, groupByField, sumHours, topN } from '@/timelines/selectors';
import { EmployeesApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Input, Select, Skeleton } from '@/components/ui';
import { BarList } from '@/components/timelines/BarList';
import { TimeSeriesChart } from '@/components/timelines/TimeSeriesChart';
import { EntriesTable } from '@/components/timelines/EntriesTable';
import { EmployeeAppraisalView } from '@/pages/EmployeeAppraisalPage';

const TEAM_LABEL: Record<Team, string> = { architecture: 'Architecture', detailing: 'Detailing' };

export function MemberDetailPage() {
  const params = useParams<{ team: string; name: string }>();
  const team = (params.team === 'detailing' ? 'detailing' : 'architecture') as Team;
  const name = decodeURIComponent(params.name ?? '');

  const { data: records = [], isLoading } = useTimeline(team);
  const { data: employees = [] } = useQuery({ queryKey: ['employees'], queryFn: () => EmployeesApi.list() });

  const [month, setMonth] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const months = useMemo(() => distinctMonths(records), [records]);
  const mine = useMemo(
    () =>
      records
        .filter((r) => r.name === name)
        .filter((r) => (!month || r.month === month) && (!from || (r.date ?? '') >= from) && (!to || (r.date ?? '') <= to)),
    [records, name, month, from, to],
  );

  const matchedEmployee = useMemo(
    () => employees.find((e) => e.fullName.toLowerCase() === name.toLowerCase()),
    [employees, name],
  );

  const dates = mine.map((r) => r.date).filter(Boolean).sort();

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`/timelines/${team}`}
          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to {TEAM_LABEL[team]} timeline
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-slate-800">{name}</h1>
          <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', team === 'detailing' ? 'bg-emerald-100 text-emerald-700' : 'bg-brand-100 text-brand-700')}>
            {TEAM_LABEL[team]} team
          </span>
          {matchedEmployee && <span className="text-xs text-slate-400">· {matchedEmployee.employeeCode}</span>}
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : mine.length === 0 && !month && !from && !to ? (
        <EmptyState title="No timeline entries" hint={`No logged time for "${name}" on the ${TEAM_LABEL[team]} team.`} />
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <MiniKpi icon={<Clock className="h-4 w-4 text-brand-600" />} label="Total hours" value={sumHours(mine).toLocaleString()} />
            <MiniKpi icon={<CalendarRange className="h-4 w-4 text-muted-foreground" />} label="Entries" value={String(mine.length)} />
            <MiniKpi icon={<FolderKanban className="h-4 w-4 text-muted-foreground" />} label="Projects" value={String(activeProjects(mine).length)} />
            <MiniKpi icon={<CalendarRange className="h-4 w-4 text-muted-foreground" />} label="Date range" value={dates[0]?.slice(5) ?? '—'} sub={`to ${dates[dates.length - 1]?.slice(5) ?? '—'}`} />
          </div>

          {/* Quick filters */}
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Month</label>
              <Select className="w-36" value={month} onChange={(e) => setMonth(e.target.value)}>
                <option value="">All months</option>
                {months.map((m) => <option key={m} value={m}>{m}</option>)}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">From</label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-36 py-1 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">To</label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-36 py-1 text-sm" />
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">Hours by project</CardTitle></CardHeader>
              <CardContent><BarList data={topN(groupByField(mine, 'projects'), 12)} max={12} color="#0ea5e9" /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">{team === 'detailing' ? 'Hours by client' : 'Project-type split'}</CardTitle></CardHeader>
              <CardContent><BarList data={groupByField(mine, team === 'detailing' ? 'client' : 'project_type')} max={12} color="#16a34a" /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Work-type mix</CardTitle></CardHeader>
              <CardContent><BarList data={topN(groupByField(mine, 'desc_of_work'), 12)} max={12} color="#f59e0b" /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Daily hours</CardTitle></CardHeader>
              <CardContent><TimeSeriesChart records={mine} by="date" stacked={false} height={240} /></CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Monthly hours</CardTitle></CardHeader>
            <CardContent><TimeSeriesChart records={mine} by="month" stacked={false} height={220} /></CardContent>
          </Card>

          {/* All entries */}
          <Card>
            <CardHeader><CardTitle className="text-base">All timeline entries</CardTitle></CardHeader>
            <CardContent><EntriesTable records={mine} team={team} /></CardContent>
          </Card>

          {/* Appraisal scorecard (if this person has an employee/appraisal record) */}
          {matchedEmployee && (
            <Card>
              <CardHeader><CardTitle className="text-base">Performance scorecard</CardTitle></CardHeader>
              <CardContent>
                <EmployeeAppraisalView id={matchedEmployee.id} embedded />
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function MiniKpi({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{icon}{label}</div>
        <div className="tabnum mt-2 text-xl font-bold text-slate-800">{value}</div>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}
