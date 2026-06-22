import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import type { TimelineRecord, Team } from '@/timelines/types';
import { activeMembers, groupByField, sumHours, topN } from '@/timelines/selectors';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Select } from '@/components/ui';
import { BarList } from './BarList';
import { TimeSeriesChart } from './TimeSeriesChart';

export function PersonDrilldown({ records, team }: { records: TimelineRecord[]; team: Team }) {
  const members = useMemo(() => activeMembers(records), [records]);
  const [member, setMember] = useState<string>('');

  useEffect(() => {
    if (members.length && !members.includes(member)) setMember(members[0]!);
  }, [members, member]);

  const personRecords = useMemo(() => records.filter((r) => r.name === member), [records, member]);
  const projects = useMemo(() => topN(groupByField(personRecords, 'projects'), 8), [personRecords]);
  const workTypes = useMemo(() => topN(groupByField(personRecords, 'desc_of_work'), 8), [personRecords]);
  const latest = useMemo(
    () =>
      [...personRecords]
        .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')))
        .slice(0, 8)
        .map((r) => ({ date: r.date, hours: r.hours ?? 0, note: r.notes ?? r.note ?? r.desc_of_work ?? '—' })),
    [personRecords],
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-lg">Per-person drilldown</CardTitle>
        <div className="flex items-center gap-2">
          {member && (
            <Link
              to={`/timelines/${team}/member/${encodeURIComponent(member)}`}
              className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
            >
              Full detail <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
          <Select className="w-44" value={member} onChange={(e) => setMember(e.target.value)}>
            {members.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {personRecords.length === 0 ? (
          <EmptyState title="No data" hint="No entries for this member under the current filters." />
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-6 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Total hours</p>
                <p className="tabnum text-xl font-bold text-slate-800">{sumHours(personRecords).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Entries</p>
                <p className="tabnum text-xl font-bold text-slate-800">{personRecords.length}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Projects</p>
                <p className="tabnum text-xl font-bold text-slate-800">{projects.filter((p) => p.key !== '(blank)' && p.key !== '-' && p.key !== 'Other').length}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-600">Daily hours</p>
                <TimeSeriesChart records={personRecords} by="date" stacked={false} height={200} />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-600">Projects</p>
                <BarList data={projects} max={8} color="#16a34a" />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-600">Work-type mix</p>
                <BarList data={workTypes} max={8} color="#f59e0b" />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-600">Latest entries</p>
                <div className="divide-y divide-slate-100 text-sm">
                  {latest.map((l, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 py-1.5">
                      <div className="min-w-0">
                        <span className="text-xs text-slate-400">{l.date}</span>
                        <p className="truncate text-slate-600">{l.note}</p>
                      </div>
                      <span className="tabnum shrink-0 text-slate-500">{l.hours.toFixed(1)} h</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
