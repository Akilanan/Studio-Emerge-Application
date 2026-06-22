import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TimelineDashboard } from '@/components/timelines/TimelineDashboard';
import { BarList } from '@/components/timelines/BarList';
import { Donut } from '@/components/timelines/Donut';
import { Matrix } from '@/components/timelines/Matrix';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui';
import { BillableApi } from '@/lib/api';
import { billableNameSet, isBillableRecord } from '@/timelines/billable';
import { groupBy, groupByField, sumHours, type GroupSlice } from '@/timelines/selectors';
import type { TimelineRecord } from '@/timelines/types';

const LEVEL_ORDER = [
  'Basement', 'Level - 1', 'Level - 2', 'Level - 3', 'Level - 4', 'Level - 5',
  'Level - 6', 'Level - 7', 'Level - 8', 'Level - 9', 'Level - 10', 'Roof', '-',
];

const isQc = (d: string | null | undefined) => !!d && /^qc/i.test(d.trim());
const isRfi = (d: string | null | undefined) => !!d && /rfi/i.test(d);

/** Split hours into Billable vs Internal using the admin-managed billable-clients set. */
function billableSlices(f: TimelineRecord[], billableSet: Set<string>): GroupSlice[] {
  const split = groupBy(f, (r) => (isBillableRecord(r, billableSet) ? 'Billable' : 'Internal'));
  // Stable order (Billable first) regardless of which has more hours.
  const order = ['Billable', 'Internal'];
  return order
    .map((key) => split.find((s) => s.key === key) ?? { key, hours: 0, count: 0 })
    .filter((s) => s.hours > 0);
}

export function DetailingTimelinePage() {
  const { data: billableClients } = useQuery({ queryKey: ['billable-clients'], queryFn: BillableApi.list });
  const billableSet = useMemo(() => billableNameSet(billableClients), [billableClients]);
  return (
    <TimelineDashboard
      team="detailing"
      title="Detailing Timeline"
      subtitle="2026 daily time tracking · Jan 2 – Jun 10 · team of 10"
      teamViews={(f) => {
        const rfi = f.filter((r) => isRfi(r.desc_of_work));
        const qcSplit = groupBy(f, (r) => (isQc(r.desc_of_work) ? 'QC' : 'Production'));
        return (
          <>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card>
                <CardHeader><CardTitle className="text-base">Billable vs internal</CardTitle></CardHeader>
                <CardContent><Donut data={billableSlices(f, billableSet)} /></CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">Client breakdown</CardTitle></CardHeader>
                <CardContent><BarList data={groupByField(f, 'client')} max={10} color="#16a34a" /></CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">QC vs production</CardTitle></CardHeader>
                <CardContent><Donut data={qcSplit} /></CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader><CardTitle className="text-base">Revision spread (R0–R15)</CardTitle></CardHeader>
                <CardContent><BarList data={groupByField(f, 'rev')} max={16} color="#ec4899" /></CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">RFI activity</CardTitle></CardHeader>
                <CardContent>
                  {rfi.length === 0 ? (
                    <EmptyState title="No RFI entries" hint="No RFI work under the current filters." />
                  ) : (
                    <>
                      <p className="mb-3 text-sm text-slate-500">
                        <span className="tabnum text-lg font-bold text-slate-800">{sumHours(rfi).toLocaleString()} h</span> across {rfi.length} RFI entries
                      </p>
                      <BarList data={groupByField(rfi, 'desc_of_work')} max={8} color="#06b6d4" />
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Building × Level matrix (hours)</CardTitle>
              </CardHeader>
              <CardContent>
                <Matrix records={f} rowField="building_no" colField="level" colOrder={LEVEL_ORDER} />
              </CardContent>
            </Card>
          </>
        );
      }}
    />
  );
}
