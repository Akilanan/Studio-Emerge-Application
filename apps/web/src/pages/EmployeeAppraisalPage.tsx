import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet } from 'lucide-react';
import { EmployeesApi, ReportsApi, apiError } from '@/lib/api';
import type { AppraisalResponse } from '@/lib/types';
import { useAuth } from '@/auth/AuthContext';
import { currentFiscalYear, fiscalYearOptions, pct } from '@/lib/utils';
import { Button, Card, CardContent, EmptyState, Select, Skeleton } from '@/components/ui';
import { LevelBadge, ScoreGauge } from '@/components/score';
import { PeriodAccordion } from '@/components/PeriodAccordion';

export function EmployeeAppraisalPage({ employeeId }: { employeeId?: string } = {}) {
  const params = useParams();
  const id = employeeId ?? params.id ?? '';
  return <EmployeeAppraisalView id={id} />;
}

/** Reusable appraisal scorecard — also embedded in the timeline employee drilldown. */
export function EmployeeAppraisalView({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const { canEdit, isAdmin } = useAuth();
  const [year, setYear] = useState(currentFiscalYear());
  const [downloading, setDownloading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['appraisal', id, year],
    queryFn: () => EmployeesApi.appraisal(id, year),
  });

  const canExport = true; // Reports: all roles may export/download what they can see

  const handleExport = async () => {
    if (!data) return;
    setExportError(null);
    setDownloading(true);
    try {
      await ReportsApi.downloadEmployeeXlsx(id, year, data.employee.fullName);
    } catch (err) {
      setExportError(apiError(err));
    } finally {
      setDownloading(false);
    }
  };

  if (isLoading) return <AppraisalSkeleton />;
  if (isError) return <EmptyState title="Could not load performance" hint={apiError(error)} />;
  if (!data) return null;

  // Per-drawing max: Junior Detailer = 0.90; Senior Detailer & Architects = 1.00.
  const levelMax = data.employee.detailerLevel === 'JUNIOR' ? 0.9 : 1.0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          {isAdmin && !embedded && (
            <Link to="/employees" className="text-xs text-slate-400 hover:underline">← Employees</Link>
          )}
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-slate-800">{data.employee.fullName}</h1>
            <LevelBadge level={data.employee.detailerLevel} />
          </div>
          <p className="text-sm text-slate-400">
            {data.employee.employeeCode} · Rubric {data.rubricVersionLabel}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select className="w-36" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {fiscalYearOptions().map((y) => (
              <option key={y} value={y}>FY {y}–{y + 1}</option>
            ))}
          </Select>
          {canExport && (
            <Button variant="secondary" onClick={handleExport} loading={downloading}>
              <Download className="h-4 w-4" /> Export
            </Button>
          )}
        </div>
      </div>
      {exportError && <p className="text-xs text-score-bad">{exportError}</p>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="flex flex-col items-center justify-center">
          <CardContent className="flex flex-col items-center pt-8">
            <ScoreGauge value={data.yearly.total} max={data.yearly.max} label="Yearly performance" />
            <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-1 text-center text-sm">
              <div>
                <p className="text-xs text-slate-400">Shop avg</p>
                <p className="tabnum font-semibold text-slate-700">{pct(data.yearly.shopAverage)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">
                  {data.yearly.secondaryMetric === 'RFI_PREPARATION' ? 'RFI prep' : data.yearly.secondaryMetric === 'ERROR_DISCUSSION' ? 'Error disc.' : '2nd track'}
                </p>
                <p className="tabnum font-semibold text-slate-700">{pct(data.yearly.secondaryAverage)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardContent className="pt-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-700">Monthly trend</h3>
            <MonthlyChart data={data} levelMax={levelMax} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700">15-day periods</h3>
            {canEdit && (
              <Link to="/log" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
                <FileSpreadsheet className="h-4 w-4" /> Log evaluation
              </Link>
            )}
          </div>
          <PeriodAccordion months={data.months} levelMax={levelMax} />
        </CardContent>
      </Card>
    </div>
  );
}

function MonthlyChart({ data, levelMax }: { data: AppraisalResponse; levelMax: number }) {
  const points = data.months.flatMap((m) =>
    m.periods.map((p) => ({
      label: `${m.month.slice(0, 3)} ${p.label.includes('16') ? '16' : '1'}`,
      shop: p.shopAverage === null ? null : Math.round(p.shopAverage * 1000) / 10,
      secondary: p.secondaryPercent === null ? null : Math.round(p.secondaryPercent * 1000) / 10,
    })),
  );
  const hasAny = points.some((p) => p.shop !== null || p.secondary !== null);
  if (!hasAny) {
    return <EmptyState title="No evaluations logged yet" hint="Logged drawings will chart here across the fiscal year." />;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 8, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} interval={1} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} unit="%" />
          <Tooltip formatter={(v: number) => `${v}%`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine y={levelMax * 100} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: `Target ${levelMax * 100}%`, fontSize: 10, fill: '#94a3b8', position: 'right' }} />
          <Line connectNulls name="Shop drawing" type="monotone" dataKey="shop" stroke="#6366f1" strokeWidth={2} dot={{ r: 2 }} />
          <Line connectNulls name="Secondary" type="monotone" dataKey="secondary" stroke="#16a34a" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function AppraisalSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-10 w-64" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Skeleton className="h-64" />
        <Skeleton className="h-64 lg:col-span-2" />
      </div>
      <Skeleton className="h-40" />
    </div>
  );
}
