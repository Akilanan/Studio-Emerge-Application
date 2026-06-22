import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ChevronRight,
  ClipboardList,
  DraftingCompass,
  Pencil,
  Ruler,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users as UsersIcon,
} from 'lucide-react';
import { EmployeesApi, EvaluationsApi, apiError } from '@/lib/api';
import { useAuth } from '@/auth/AuthContext';
import type { AppraisalLineItem, AppraisalResponse } from '@/lib/types';
import { currentFiscalYear, fiscalYearOptions, pct, scoreColors } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button, EmptyState, Select, Skeleton } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toaster';
import { LevelBadge, ScorePill } from '@/components/score';
import { EditEvaluationDialog, type EditableEval } from '@/components/EditEvaluationDialog';

interface FlatEval extends EditableEval {
  projectName: string;
  computedScore: number;
  maxScore: number;
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** Fraction-of-max, guarded against a zero max (mirrors ReportsPage). */
const fractionOf = (a: AppraisalResponse) => (a.yearly.max > 0 ? a.yearly.total / a.yearly.max : 0);

export function DashboardPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, canEdit } = useAuth();
  const [year, setYear] = useState(currentFiscalYear());
  const [editing, setEditing] = useState<EditableEval | null>(null);
  const [deleting, setDeleting] = useState<FlatEval | null>(null);

  const employeesQuery = useQuery({ queryKey: ['employees'], queryFn: () => EmployeesApi.list() });
  const employees = employeesQuery.data ?? [];

  const appraisalQueries = useQueries({
    queries: employees.map((e) => ({
      queryKey: ['appraisal', e.id, year],
      queryFn: () => EmployeesApi.appraisal(e.id, year),
      enabled: employees.length > 0,
    })),
  });

  const rows = useMemo(
    () => employees.map((e, i) => ({ employee: e, appraisal: appraisalQueries[i]?.data as AppraisalResponse | undefined })),
    [employees, appraisalQueries.map((q) => q.dataUpdatedAt).join(',')], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const deleteMutation = useMutation({
    mutationFn: (id: string) => EvaluationsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appraisal'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      setDeleting(null);
      toast.success('Evaluation deleted', 'Scores have been recalculated.');
    },
    onError: (e) => toast.error('Could not delete evaluation', apiError(e)),
  });

  const stats = useMemo(() => {
    const scored = rows
      .filter((r) => r.appraisal)
      .map((r) => ({ id: r.employee.id, name: r.employee.fullName, fraction: fractionOf(r.appraisal!) }));
    const evals = rows.reduce(
      (sum, r) => sum + (r.appraisal?.months.reduce((m, mo) => m + mo.periods.reduce((p, pe) => p + pe.drawings.length, 0), 0) ?? 0),
      0,
    );
    const avg = scored.length ? scored.reduce((s, x) => s + x.fraction, 0) / scored.length : null;
    const sorted = [...scored].sort((a, b) => a.fraction - b.fraction);
    const detailers = employees.filter((e) => e.detailerLevel === 'JUNIOR' || e.detailerLevel === 'SENIOR').length;
    const architects = employees.filter((e) => e.detailerLevel === 'JUNIOR_ARCHITECT' || e.detailerLevel === 'SENIOR_ARCHITECT').length;
    return { count: employees.length, detailers, architects, avg, evals, lowest: sorted[0], highest: sorted[sorted.length - 1] };
  }, [rows, employees]);

  const chartData = useMemo(
    () =>
      rows
        .filter((r) => r.appraisal)
        .map((r) => ({
          id: r.employee.id,
          name: r.employee.fullName,
          score: Math.round(fractionOf(r.appraisal!) * 1000) / 10,
        }))
        .sort((a, b) => b.score - a.score),
    [rows],
  );

  const latestEvals = useMemo<FlatEval[]>(() => {
    const items: FlatEval[] = [];
    for (const { employee, appraisal } of rows) {
      if (!appraisal) continue;
      for (const m of appraisal.months)
        for (const p of m.periods)
          for (const d of p.drawings)
            items.push({
              id: d.id,
              employeeId: employee.id,
              employeeName: employee.fullName,
              level: employee.detailerLevel,
              shopName: d.shopName,
              projectId: d.projectId,
              projectName: d.projectName,
              revision: d.revision,
              qcReviewer: d.qcReviewer,
              drawingDate: d.drawingDate,
              estimateMinutes: d.estimateMinutes,
              detailingMinutes: d.detailingMinutes,
              computedScore: d.computedScore,
              maxScore: d.maxScore,
              lineItems: d.lineItems as AppraisalLineItem[],
            });
    }
    items.sort((a, b) => (b.drawingDate ?? '').localeCompare(a.drawingDate ?? ''));
    return items.slice(0, 20);
  }, [rows]);

  const leaderboard = useMemo(
    () =>
      [...rows]
        .filter((r) => r.appraisal)
        .sort((a, b) => fractionOf(b.appraisal!) - fractionOf(a.appraisal!)),
    [rows],
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-brand-600">{greeting()}{user ? `, ${user.displayName.split(' ')[0]}` : ''}</p>
          <h1 className="text-3xl font-extrabold tracking-tight text-primary">Performance Dashboard</h1>
          <p className="text-sm text-muted-foreground">Detailer performance · Fiscal Year {year}–{year + 1}</p>
        </div>
        <Select className="w-36" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {fiscalYearOptions().map((y) => (
            <option key={y} value={y}>FY {y}–{y + 1}</option>
          ))}
        </Select>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <TeamCard
          detailers={stats.detailers}
          architects={stats.architects}
          onPick={(type) => navigate(`/employees?type=${type}`)}
        />
        <MetricCard
          title="Average Performance"
          value={stats.avg === null ? '—' : pct(stats.avg)}
          valueClassName={stats.avg === null ? '' : scoreColors(stats.avg).text}
          icon={<TrendingUp className="h-4 w-4 text-muted-foreground" />}
          description="Mean yearly score · view reports"
          onClick={() => navigate('/reports')}
        />
        <MetricCard
          title="Evaluations Logged"
          value={String(stats.evals)}
          icon={<ClipboardList className="h-4 w-4 text-muted-foreground" />}
          description="Shop drawings scored · log more"
          onClick={() => navigate('/log')}
        />
        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate('/reports')}
          className="cursor-pointer transition-all hover:border-brand-200 hover:shadow-md"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Activity Status</CardTitle>
            <Activity className="h-4 w-4 animate-pulse text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2 text-2xl font-bold">
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-green-500" />
              </span>
              Live
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Scores update as evaluations are logged</p>
          </CardContent>
        </Card>
      </div>

      {/* Chart + leaderboard */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg">Performance Scores</CardTitle>
            <CardDescription>Yearly performance % per detailer · click a bar to open their scorecard</CardDescription>
          </CardHeader>
          <CardContent>
            {employeesQuery.isLoading ? (
              <Skeleton className="h-72 w-full" />
            ) : chartData.length === 0 ? (
              <EmptyState title="No scored detailers yet" hint="Log evaluations to populate this chart." />
            ) : (
              <div className="h-72 w-full cursor-pointer">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <RechartsTooltip
                      cursor={{ fill: '#f1f5f9' }}
                      formatter={(v: number) => [`${v}%`, 'Performance']}
                      contentStyle={{ borderRadius: '0.5rem', borderColor: '#e2e8f0', fontSize: 12 }}
                    />
                    <Bar
                      dataKey="score"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={64}
                      onClick={(_data, index) => {
                        const id = chartData[index]?.id;
                        if (id) navigate(`/employees/${id}`);
                      }}
                    >
                      {chartData.map((d) => (
                        <Cell key={d.name} fill={scoreColors(d.score / 100).ring} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Leaderboard</CardTitle>
            <CardDescription>Ranked by yearly performance</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-72">
              <div className="divide-y divide-border">
                {employeesQuery.isLoading ? (
                  <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
                ) : leaderboard.length === 0 ? (
                  <p className="p-4 text-center text-sm text-muted-foreground">No detailers yet.</p>
                ) : (
                  leaderboard.map(({ employee, appraisal }, i) => (
                    <Link
                      key={employee.id}
                      to={`/employees/${employee.id}`}
                      className="flex items-center gap-3 p-3 transition-colors hover:bg-muted/50"
                    >
                      <span className="w-5 text-center text-sm font-semibold text-muted-foreground">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-700">{employee.fullName}</p>
                        <div className="mt-0.5"><LevelBadge level={employee.detailerLevel} short /></div>
                      </div>
                      <ScorePill value={appraisal!.yearly.total} max={appraisal!.yearly.max} />
                    </Link>
                  ))
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      </div>

      {/* Highest / lowest */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <HighlightCard
          icon={<TrendingUp className="h-5 w-5 text-score-good" />}
          label="Highest performer"
          name={stats.highest?.name}
          value={stats.highest ? pct(stats.highest.fraction) : '—'}
          employeeId={stats.highest?.id}
        />
        <HighlightCard
          icon={<TrendingDown className="h-5 w-5 text-score-bad" />}
          label="Needs attention"
          name={stats.lowest?.name}
          value={stats.lowest ? pct(stats.lowest.fraction) : '—'}
          employeeId={stats.lowest?.id}
        />
      </div>

      {/* Latest evaluations */}
      <Card className="max-h-[460px] overflow-hidden">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ClipboardList className="h-5 w-5 text-primary" /> Latest Evaluations
          </CardTitle>
          <CardDescription>
            Recently logged shop drawings across all detailers.
            {canEdit ? ' Click a row to open the scorecard, or use the edit / delete actions.' : ' Click a row to open the scorecard.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <ScrollArea className="h-[300px]">
            <div className="divide-y divide-border">
              {employeesQuery.isLoading ? (
                <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
              ) : latestEvals.length === 0 ? (
                <p className="p-4 text-center text-muted-foreground">No evaluations logged yet…</p>
              ) : (
                latestEvals.map((d) => (
                  <div key={d.id} className="flex items-center gap-2 p-4 transition-colors hover:bg-muted/50">
                    <button
                      onClick={() => navigate(`/employees/${d.employeeId}`)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                      title="Open scorecard"
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium text-slate-700">{d.shopName}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {d.projectName} · {d.employeeName}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-xs text-muted-foreground">{d.drawingDate ?? '—'}</span>
                        <ScorePill value={d.computedScore} max={d.maxScore} />
                      </div>
                    </button>
                    {canEdit && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          onClick={() => setEditing(d)}
                          title="Edit evaluation"
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-brand-600"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeleting(d)}
                          title="Delete evaluation"
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-score-bad"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </CardContent>
        <CardFooter className="pt-4 text-sm text-muted-foreground">
          <p>Showing the {Math.min(20, latestEvals.length)} most recent evaluations.</p>
        </CardFooter>
      </Card>

      {editing && <EditEvaluationDialog key={editing.id} evaluation={editing} onClose={() => setEditing(null)} />}

      <ConfirmDialog
        open={!!deleting}
        title={`Delete “${deleting?.shopName ?? ''}”?`}
        description="This removes the evaluation and recalculates the detailer's scores. This cannot be undone."
        confirmLabel="Delete evaluation"
        loading={deleteMutation.isPending}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

function TeamCard({
  detailers,
  architects,
  onPick,
}: {
  detailers: number;
  architects: number;
  onPick: (type: 'detailer' | 'architect') => void;
}) {
  const Row = ({ icon, label, count, type }: { icon: React.ReactNode; label: string; count: number; type: 'detailer' | 'architect' }) => (
    <button
      onClick={() => onPick(type)}
      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-50"
    >
      <span className="flex items-center gap-2 text-sm text-slate-600">{icon}{label}</span>
      <span className="tabnum flex items-center gap-1 text-lg font-bold text-slate-800">
        {count}
        <ChevronRight className="h-4 w-4 text-slate-300" />
      </span>
    </button>
  );
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">Team</CardTitle>
        <UsersIcon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent className="space-y-0.5">
        <Row icon={<Ruler className="h-4 w-4 text-brand-500" />} label="Detailers" count={detailers} type="detailer" />
        <Row icon={<DraftingCompass className="h-4 w-4 text-emerald-500" />} label="Architects" count={architects} type="architect" />
      </CardContent>
    </Card>
  );
}

function MetricCard({
  title,
  value,
  icon,
  description,
  valueClassName,
  onClick,
}: {
  title: string;
  value: string;
  icon?: React.ReactNode;
  description?: string;
  valueClassName?: string;
  onClick?: () => void;
}) {
  return (
    <Card
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      className={onClick ? 'cursor-pointer transition-all hover:border-brand-200 hover:shadow-md' : undefined}
    >
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {icon}
      </CardHeader>
      <CardContent>
        <div className={`tabnum text-2xl font-bold ${valueClassName ?? 'text-slate-800'}`}>{value}</div>
        {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
      </CardContent>
    </Card>
  );
}

function HighlightCard({
  icon,
  label,
  name,
  value,
  employeeId,
}: {
  icon: React.ReactNode;
  label: string;
  name?: string;
  value: string;
  employeeId?: string;
}) {
  const body = (
    <CardContent className="flex items-center justify-between pt-6">
      <div className="flex items-center gap-3">
        {icon}
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="text-lg font-semibold text-slate-800">{name ?? '—'}</p>
        </div>
      </div>
      <span className="tabnum text-2xl font-bold text-slate-700">{value}</span>
    </CardContent>
  );
  if (employeeId) {
    return (
      <Link to={`/employees/${employeeId}`} className="block">
        <Card className="cursor-pointer transition-all hover:border-brand-200 hover:shadow-md">{body}</Card>
      </Link>
    );
  }
  return <Card>{body}</Card>;
}
