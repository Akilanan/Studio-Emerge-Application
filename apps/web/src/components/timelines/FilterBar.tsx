import { useMemo } from 'react';
import { Filter, X } from 'lucide-react';
import type { TimelineRecord, Team } from '@/timelines/types';
import { distinctMonths, distinctValues } from '@/timelines/selectors';
import { activeFilterCount, emptyFilters, type FilterState } from '@/timelines/filters';
import { cn } from '@/lib/utils';
import { Button, Input } from '@/components/ui';
import { MultiSelect } from './MultiSelect';

/** Composable filter bar — month chips, date range, and multi-selects. All filters narrow together. */
export function FilterBar({
  records,
  filters,
  onChange,
  team,
}: {
  records: TimelineRecord[];
  filters: FilterState;
  onChange: (f: FilterState) => void;
  team: Team;
}) {
  const months = useMemo(() => distinctMonths(records), [records]);
  const members = useMemo(() => distinctValues(records, 'name'), [records]);
  const projects = useMemo(() => distinctValues(records, 'projects'), [records]);
  const workTypes = useMemo(() => distinctValues(records, 'desc_of_work'), [records]);
  const clients = useMemo(() => (team === 'detailing' ? distinctValues(records, 'client') : []), [records, team]);

  const set = (patch: Partial<FilterState>) => onChange({ ...filters, ...patch });
  const toggleMonth = (m: string) =>
    set({ months: filters.months.includes(m) ? filters.months.filter((x) => x !== m) : [...filters.months, m] });

  const count = activeFilterCount(filters);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
          <Filter className="h-4 w-4 text-slate-400" /> Filters
          {count > 0 && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs text-brand-700">{count} active</span>}
        </div>
        {count > 0 && (
          <Button variant="ghost" onClick={() => onChange(emptyFilters)} className="h-7 px-2 text-xs">
            <X className="h-3.5 w-3.5" /> Clear all
          </Button>
        )}
      </div>

      {/* Month chips */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {months.map((m) => {
          const on = filters.months.includes(m);
          return (
            <button
              key={m}
              type="button"
              onClick={() => toggleMonth(m)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
              )}
            >
              {m.slice(0, 3)}
            </button>
          );
        })}
      </div>

      {/* Date range + multi-selects */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">From</label>
          <Input type="date" value={filters.dateFrom} onChange={(e) => set({ dateFrom: e.target.value })} className="h-9 w-36 py-1 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">To</label>
          <Input type="date" value={filters.dateTo} onChange={(e) => set({ dateTo: e.target.value })} className="h-9 w-36 py-1 text-sm" />
        </div>
        <MultiSelect label="Member" options={members} selected={filters.members} onChange={(v) => set({ members: v })} />
        <MultiSelect label="Project" options={projects} selected={filters.projects} onChange={(v) => set({ projects: v })} />
        <MultiSelect label="Work type" options={workTypes} selected={filters.workTypes} onChange={(v) => set({ workTypes: v })} />
        {team === 'detailing' && (
          <MultiSelect label="Client" options={clients} selected={filters.clients} onChange={(v) => set({ clients: v })} />
        )}
      </div>
    </div>
  );
}
