import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, CalendarPlus, DraftingCompass, FileSpreadsheet, Play, Wallet } from 'lucide-react';
import type { TimelineRecord, Team } from '@/timelines/types';
import { useTimeline } from '@/timelines/data';
import { exportTimelineToFile } from '@/timelines/export';
import { groupByField, topN, sumHours } from '@/timelines/selectors';
import { applyFilters, emptyFilters, type FilterState } from '@/timelines/filters';
import { useAuth } from '@/auth/AuthContext';
import { BillableApi } from '@/lib/api';
import { normClient, billableNameSet } from '@/timelines/billable';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button, EmptyState, Skeleton } from '@/components/ui';
import { ManageBillableDialog } from './ManageBillableDialog';
import { TimelineEntryDialog } from './TimelineEntryDialog';
import { TimelineGrid } from './TimelineGrid';
import { ActiveSessions } from './ActiveSessions';
import { WorkTypeDrilldown } from './WorkTypeDrilldown';
import { KpiCards } from './KpiCards';
import { FilterBar } from './FilterBar';
import { BarList } from './BarList';
import { TimeSeriesChart } from './TimeSeriesChart';
import { EntriesTable } from './EntriesTable';

function Switcher({ team }: { team: Team }) {
  const tabs: Array<{ team: Team; to: string; label: string; icon: typeof Building2 }> = [
    { team: 'architecture', to: '/timelines/architecture', label: 'Architecture', icon: Building2 },
    { team: 'detailing', to: '/timelines/detailing', label: 'Detailing', icon: DraftingCompass },
  ];
  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
      {tabs.map((t) => (
        <Link
          key={t.team}
          to={t.to}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            t.team === team ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100',
          )}
        >
          <t.icon className="h-4 w-4" /> {t.label}
        </Link>
      ))}
    </div>
  );
}

export function TimelineDashboard({
  team,
  title,
  subtitle,
  teamViews,
}: {
  team: Team;
  title: string;
  subtitle: string;
  /** Team-specific charts, receiving the already-filtered records. */
  teamViews?: (filtered: TimelineRecord[]) => ReactNode;
}) {
  const navigate = useNavigate();
  const { canEdit, isAdmin } = useAuth();
  const { data: records, isLoading, isError, error } = useTimeline(team);
  const { data: billableClients } = useQuery({ queryKey: ['billable-clients'], queryFn: BillableApi.list });
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [overTime, setOverTime] = useState<{ by: 'date' | 'month'; stacked: boolean }>({ by: 'date', stacked: false });
  const [dialog, setDialog] = useState<null | { kind: 'live' | 'completed' } | { entry: TimelineRecord }>(null);
  const [workTypeDrill, setWorkTypeDrill] = useState<string | null>(null);
  const [billableFilter, setBillableFilter] = useState<'all' | 'billable' | 'internal'>('all');
  const [manageBillable, setManageBillable] = useState(false);

  const all = records ?? [];
  const filtered = useMemo(() => applyFilters(all, filters), [all, filters]);

  // Billable-vs-internal classification, driven by the admin-managed billable-clients list.
  const billableSet = useMemo(() => billableNameSet(billableClients), [billableClients]);
  const isBillable = (rec: TimelineRecord) => billableSet.has(normClient(rec.client));
  // The record set the whole dashboard (KPIs, grid, charts, team views, table) renders from.
  const shown = useMemo(
    () => (billableFilter === 'all' ? filtered : filtered.filter((r) => isBillable(r) === (billableFilter === 'billable'))),
    [filtered, billableFilter, billableSet],
  );

  const byMember = useMemo(() => groupByField(shown, 'name'), [shown]);
  const byProject = useMemo(() => topN(groupByField(shown, 'projects'), 14), [shown]);
  const byWorkType = useMemo(() => topN(groupByField(shown, 'desc_of_work'), 14), [shown]);

  const openMember = (name: string) => navigate(`/timelines/${team}/member/${encodeURIComponent(name)}`);
  const toggleIn = (key: keyof Pick<FilterState, 'members' | 'projects' | 'workTypes'>) => (value: string) =>
    setFilters((f) => ({
      ...f,
      [key]: f[key].includes(value) ? f[key].filter((x) => x !== value) : [...f[key], value],
    }));
  const toggleMember = toggleIn('members');
  const toggleProject = toggleIn('projects');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-brand-600">Timelines</p>
          <h1 className="text-2xl font-semibold text-slate-800">{title}</h1>
          <p className="text-sm text-slate-400">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Switcher team={team} />
          <Button onClick={() => setDialog({ kind: 'live' })}>
            <Play className="h-4 w-4" /> Clock in
          </Button>
          <Button variant="secondary" onClick={() => setDialog({ kind: 'completed' })}>
            <CalendarPlus className="h-4 w-4" /> Add entry
          </Button>
          <Button
            variant="secondary"
            disabled={shown.length === 0}
            onClick={() => exportTimelineToFile(shown, team)}
          >
            <FileSpreadsheet className="h-4 w-4" /> Export to Excel
          </Button>
          {isAdmin && (
            <Button variant="secondary" onClick={() => setManageBillable(true)}>
              <Wallet className="h-4 w-4" /> Manage billable clients
            </Button>
          )}
        </div>
      </div>

      {dialog && 'kind' in dialog && (
        <TimelineEntryDialog team={team} initialKind={dialog.kind} onClose={() => setDialog(null)} />
      )}
      {dialog && 'entry' in dialog && (
        <TimelineEntryDialog team={team} entry={dialog.entry} onClose={() => setDialog(null)} />
      )}
      {workTypeDrill && (
        <WorkTypeDrilldown
          workType={workTypeDrill}
          records={shown}
          team={team}
          onClose={() => setWorkTypeDrill(null)}
          onFilterToThis={(wt) => setFilters((f) => ({ ...f, workTypes: [wt] }))}
        />
      )}
      {manageBillable && (
        <ManageBillableDialog records={all} billableClients={billableClients ?? []} onClose={() => setManageBillable(false)} />
      )}

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : isError ? (
        <EmptyState title="Could not load timeline data" hint={(error as Error)?.message ?? 'Unknown error'} />
      ) : (
        <>
          <ActiveSessions records={all} team={team} onEdit={(entry) => setDialog({ entry })} />
          <KpiCards records={shown} team={team} isBillable={isBillable} />
          <FilterBar records={all} filters={filters} onChange={setFilters} team={team} />

          {/* Billable-vs-internal segmented filter — narrows everything below to the chosen class. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 p-1 text-xs">
              {(['all', 'billable', 'internal'] as const).map((opt) => (
                <Seg key={opt} active={billableFilter === opt} onClick={() => setBillableFilter(opt)}>
                  {opt === 'all' ? 'All clients' : opt === 'billable' ? 'Billable' : 'Internal'}
                </Seg>
              ))}
            </div>
            <p className="text-xs text-slate-400">
              {billableFilter === 'all' ? (
                <>Showing all <span className="font-medium text-slate-600">{shown.length.toLocaleString()}</span> entries · {sumHours(shown).toLocaleString()} h</>
              ) : (
                <>
                  <span className="font-medium text-slate-600">{shown.length.toLocaleString()}</span>{' '}
                  {billableFilter === 'billable' ? 'billable' : 'internal'} entries · {sumHours(shown).toLocaleString()} h
                </>
              )}
            </p>
          </div>

          {/* Headline view: the Excel-style day sheet. */}
          <TimelineGrid records={shown} canEdit={canEdit} onEdit={(entry) => setDialog({ entry })} />

          {teamViews?.(shown)}

          {/* Generic bar/line charts — demoted below the day sheet + team views. */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-1">
              <CardHeader><CardTitle className="text-base">Hours by team member</CardTitle></CardHeader>
              <CardContent>
                <BarList data={byMember} max={12} onSelect={toggleMember} selected={filters.members} onOpen={openMember} color="#6366f1" />
                <p className="mt-2 text-xs text-slate-400">Click a name to filter the whole dashboard to that member · <span className="text-brand-600">↗</span> opens their full profile.</p>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base">Hours over time</CardTitle>
                <div className="flex items-center gap-1.5 text-xs">
                  <Seg active={overTime.by === 'date'} onClick={() => setOverTime((o) => ({ ...o, by: 'date' }))}>By day</Seg>
                  <Seg active={overTime.by === 'month'} onClick={() => setOverTime((o) => ({ ...o, by: 'month' }))}>By month</Seg>
                  <Seg active={overTime.stacked} onClick={() => setOverTime((o) => ({ ...o, stacked: !o.stacked }))}>Stack by person</Seg>
                </div>
              </CardHeader>
              <CardContent>
                <TimeSeriesChart records={shown} by={overTime.by} stacked={overTime.stacked} />
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">Hours by project</CardTitle></CardHeader>
              <CardContent>
                <BarList data={byProject} max={14} onSelect={toggleProject} selected={filters.projects} color="#0ea5e9" />
                <p className="mt-2 text-xs text-slate-400">Click a project to filter the whole dashboard.</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Work-type mix</CardTitle></CardHeader>
              <CardContent>
                <BarList data={byWorkType} max={14} onSelect={(k) => setWorkTypeDrill(k)} selected={filters.workTypes} color="#f59e0b" />
                <p className="mt-2 text-xs text-slate-400">Click a work type to see its full hour-wise breakdown.</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">All entries</CardTitle></CardHeader>
            <CardContent>
              <EntriesTable records={shown} team={team} onEdit={(entry) => setDialog({ entry })} />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('rounded-md px-2.5 py-1 font-medium transition-colors', active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
    >
      {children}
    </button>
  );
}
