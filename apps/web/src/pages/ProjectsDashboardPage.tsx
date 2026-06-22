import { useMemo, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { ProjectsApi, StagesApi } from '@/lib/api';
import type { Project, StageVariance } from '@/lib/types';
import {
  Card,
  CardContent,
  EmptyState,
  KpiCard,
  PageHeader,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

/** Format an "hours" number compactly (e.g. 12, 12.5). */
const hrs = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
/** Signed hours for the variance column (e.g. +4, -2.5). */
const signedHrs = (v: number) => `${v > 0 ? '+' : ''}${hrs(v)}`;
/** percentConsumed comes from the API already as a percent number (e.g. 83.3 = 83.3%). */
const fmtPct = (v: number | null) => (v === null ? '—' : `${hrs(v)}%`);

/** Thin progress bar for % consumed — mirrors the StagesPage visual. */
function ConsumedBar({ percent }: { percent: number | null }) {
  const over = percent !== null && percent > 100;
  const width = percent === null ? 0 : Math.min(percent, 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${over ? 'bg-score-bad' : 'bg-brand-500'}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <span className={`tabular-nums w-12 shrink-0 text-right text-xs ${over ? 'text-score-bad' : 'text-slate-500'}`}>
        {fmtPct(percent)}
      </span>
    </div>
  );
}

export function ProjectsDashboardPage() {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const { data: projects, isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: () => ProjectsApi.list(),
  });

  const projectList: Project[] = projects ?? [];

  const results = useQueries({
    queries: projectList.map((p) => ({
      queryKey: ['stage-variance', p.id],
      queryFn: () => StagesApi.variance(p.id),
      enabled: projectList.length > 0,
    })),
  });

  const variancesLoading = results.some((r) => r.isLoading);
  const isLoading = projectsLoading || (projectList.length > 0 && variancesLoading);

  /** One aligned row per project: the project plus its loaded variance (if any). */
  const rows = useMemo(
    () =>
      projectList.map((project, i) => ({
        project,
        variance: results[i]?.data as StageVariance | undefined,
      })),
    [projectList, results],
  );

  const loadedVariances = useMemo(
    () => rows.map((r) => r.variance).filter((v): v is StageVariance => !!v),
    [rows],
  );

  const totals = useMemo(() => {
    const estimatedHours = loadedVariances.reduce((s, v) => s + v.totals.estimatedHours, 0);
    const actualHours = loadedVariances.reduce((s, v) => s + v.totals.actualHours, 0);
    const overBudget = loadedVariances.filter((v) => v.totals.actualHours > v.totals.estimatedHours).length;
    return { estimatedHours, actualHours, overBudget };
  }, [loadedVariances]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects Dashboard"
        subtitle="Allocated vs spent hours across every project"
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <KpiCard label="Projects" value={projectList.length} />
        <KpiCard label="Estimated h" value={hrs(totals.estimatedHours)} />
        <KpiCard label="Actual h" value={hrs(totals.actualHours)} />
        <KpiCard
          label="Over budget"
          value={totals.overBudget}
          accent={totals.overBudget > 0 ? 'text-red-600' : undefined}
        />
      </div>

      <Card>
        <CardContent className="pt-5">
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : projectList.length === 0 ? (
            <EmptyState title="No projects" hint="Create a project to see planned vs. actual hours here." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th></Th>
                  <Th>Project</Th>
                  <Th className="text-right">Stages</Th>
                  <Th className="text-right">Estimated h</Th>
                  <Th className="text-right">Actual h</Th>
                  <Th className="text-right">Variance</Th>
                  <Th className="w-48">% consumed</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ project, variance }) => {
                  const isOpen = expanded.has(project.id);
                  const t = variance?.totals;
                  const variancePos = (t?.variance ?? 0) > 0;
                  return (
                    <ProjectRows
                      key={project.id}
                      project={project}
                      variance={variance}
                      isOpen={isOpen}
                      onToggle={() => toggle(project.id)}
                      variancePos={variancePos}
                    />
                  );
                })}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ProjectRows({
  project,
  variance,
  isOpen,
  onToggle,
  variancePos,
}: {
  project: Project;
  variance: StageVariance | undefined;
  isOpen: boolean;
  onToggle: () => void;
  variancePos: boolean;
}) {
  const t = variance?.totals;
  const stages = variance?.stages ?? [];
  const canExpand = stages.length > 0;

  return (
    <>
      <tr className="hover:bg-slate-50">
        <Td className="w-8">
          {canExpand ? (
            <button
              type="button"
              onClick={onToggle}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label={isOpen ? 'Collapse' : 'Expand'}
            >
              {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          ) : null}
        </Td>
        <Td className="font-medium text-slate-700">{project.name}</Td>
        <Td className="tabular-nums text-right text-slate-500">{stages.length}</Td>
        <Td className="tabular-nums text-right text-slate-500">{t ? hrs(t.estimatedHours) : '—'}</Td>
        <Td className="tabular-nums text-right text-slate-500">{t ? hrs(t.actualHours) : '—'}</Td>
        <Td className={`tabular-nums text-right font-medium ${variancePos ? 'text-score-bad' : 'text-score-good'}`}>
          {t ? signedHrs(t.variance) : '—'}
        </Td>
        <Td>{t ? <ConsumedBar percent={t.percentConsumed} /> : <span className="text-xs text-slate-400">—</span>}</Td>
      </tr>
      {isOpen &&
        stages.map((s) => (
          <tr key={s.stageId} className="bg-slate-50/60">
            <Td></Td>
            <Td className="pl-6 text-slate-600">{s.name}</Td>
            <Td></Td>
            <Td className="tabular-nums text-right text-slate-500">{hrs(s.estimatedHours)}</Td>
            <Td className="tabular-nums text-right text-slate-500">{hrs(s.actualHours)}</Td>
            <Td className={`tabular-nums text-right ${s.over ? 'text-score-bad' : 'text-score-good'}`}>
              {signedHrs(s.variance)}
            </Td>
            <Td>
              <ConsumedBar percent={s.percentConsumed} />
            </Td>
          </tr>
        ))}
    </>
  );
}
