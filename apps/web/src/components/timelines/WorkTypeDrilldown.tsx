import { useMemo, useState } from 'react';
import { Filter, Layers, X } from 'lucide-react';
import type { Team, TimelineRecord } from '@/timelines/types';
import { bucket, groupByField, round1, sumHours, topN } from '@/timelines/selectors';
import { isActiveSession } from '@/timelines/sessions';
import { cn } from '@/lib/utils';
import { Button, Dialog, EmptyState } from '@/components/ui';
import { CardContent, CardHeader, CardTitle } from '@/components/ui';
import { BarList } from './BarList';
import { TimeSeriesChart } from './TimeSeriesChart';
import { EntriesTable } from './EntriesTable';
import { Donut } from './Donut';

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="tabnum mt-0.5 text-xl font-bold text-slate-800">{value}</p>
      {sub && <p className="text-xs text-slate-400">{sub}</p>}
    </div>
  );
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('rounded-md px-2.5 py-1 text-xs font-medium transition-colors', active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
    >
      {children}
    </button>
  );
}

/**
 * The hour-wise split for a single work type ("what's inside Interior?"). Opened by clicking a slice in
 * the Work-type breakdown. Scoped to whatever the dashboard is currently showing, so it composes with
 * the active filters. Offers a one-click "Filter dashboard to this" to drill the whole page down to it.
 */
export function WorkTypeDrilldown({
  workType,
  records,
  team,
  onClose,
  onFilterToThis,
}: {
  workType: string;
  /** Already-filtered dashboard records. */
  records: TimelineRecord[];
  team: Team;
  onClose: () => void;
  onFilterToThis: (workType: string) => void;
}) {
  const [by, setBy] = useState<'date' | 'month'>('month');

  const mine = useMemo(() => records.filter((r) => bucket(r.desc_of_work) === workType), [records, workType]);

  const byPerson = useMemo(() => groupByField(mine, 'name'), [mine]);
  const byProject = useMemo(() => topN(groupByField(mine, 'projects'), 10), [mine]);
  const isArch = team === 'architecture';
  const thirdField: keyof TimelineRecord = isArch ? 'stages' : 'client';
  const byThird = useMemo(() => groupByField(mine, thirdField), [mine, thirdField]);
  const splitField: keyof TimelineRecord = isArch ? 'type_of_work' : 'project_type';
  const split = useMemo(() => groupByField(mine, splitField), [mine, splitField]);

  const total = sumHours(mine);
  // Count people / average over entries that have actually logged hours — in-progress clock-in sessions
  // carry 0 hours and would otherwise dilute the average and inflate the head-count.
  const logged = useMemo(() => mine.filter((r) => !isActiveSession(r)), [mine]);
  const people = byPerson.filter((p) => p.hours > 0).length;
  const projects = byProject.filter((p) => p.key !== '(blank)' && p.key !== '-' && p.key !== 'Other').length;
  const avg = logged.length ? round1(total / logged.length) : 0;

  return (
    <Dialog open onClose={onClose} className="max-w-4xl">
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Layers className="h-5 w-5 text-amber-500" /> {workType}
          </CardTitle>
          <p className="mt-0.5 text-sm text-slate-400">Work-type breakdown · hour-wise split</p>
        </div>
        <button onClick={onClose} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" title="Close">
          <X className="h-5 w-5" />
        </button>
      </CardHeader>
      <CardContent className="max-h-[78vh] space-y-5 overflow-y-auto">
        {mine.length === 0 ? (
          <EmptyState title="No entries" hint="No entries for this work type under the current filters." />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Total hours" value={total.toLocaleString()} sub={`${mine.length} entries`} />
              <Stat label="Avg / entry" value={`${avg} h`} />
              <Stat label="People" value={String(people)} />
              <Stat label="Projects" value={String(projects)} />
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-600">Hours over time</p>
                <div className="flex gap-1.5">
                  <Seg active={by === 'date'} onClick={() => setBy('date')}>By day</Seg>
                  <Seg active={by === 'month'} onClick={() => setBy('month')}>By month</Seg>
                </div>
              </div>
              <TimeSeriesChart records={mine} by={by} stacked={false} height={200} />
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-600">Hours by person</p>
                <BarList data={byPerson} max={12} color="#6366f1" />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-600">Hours by project</p>
                <BarList data={byProject} max={10} color="#0ea5e9" />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-600">{isArch ? 'By stage' : 'By client'}</p>
                <BarList data={byThird} max={10} color="#16a34a" />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-600">{isArch ? '2D vs 3D' : 'By project type'}</p>
                <Donut data={split} height={200} />
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold text-slate-600">All “{workType}” entries</p>
              <EntriesTable records={mine} team={team} />
            </div>
          </>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button onClick={() => { onFilterToThis(workType); onClose(); }} disabled={mine.length === 0}>
            <Filter className="h-4 w-4" /> Filter dashboard to this
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
