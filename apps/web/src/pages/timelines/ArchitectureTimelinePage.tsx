import { TimelineDashboard } from '@/components/timelines/TimelineDashboard';
import { BarList } from '@/components/timelines/BarList';
import { Donut } from '@/components/timelines/Donut';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { groupByField } from '@/timelines/selectors';

export function ArchitectureTimelinePage() {
  return (
    <TimelineDashboard
      team="architecture"
      title="Architecture Timeline"
      subtitle="2026 daily time tracking · Jan 2 – Jun 11 · team of 5"
      teamViews={(f) => (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Stage mix (CO / SD / DD / CD / CA)</CardTitle></CardHeader>
            <CardContent><BarList data={groupByField(f, 'stages')} max={8} color="#8b5cf6" /></CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">2D vs 3D</CardTitle></CardHeader>
            <CardContent><Donut data={groupByField(f, 'type_of_work')} /></CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Project-type split</CardTitle></CardHeader>
            <CardContent><Donut data={groupByField(f, 'project_type')} /></CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Revision distribution (R0–R4)</CardTitle></CardHeader>
            <CardContent><BarList data={groupByField(f, 'rev')} max={8} color="#ec4899" /></CardContent>
          </Card>
        </div>
      )}
    />
  );
}
