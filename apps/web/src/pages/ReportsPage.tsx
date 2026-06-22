import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FileDown,
  Printer,
  Search,
} from 'lucide-react';
import type { DetailerLevel } from '@detailer/scoring';
import { ReportsApi, apiError } from '@/lib/api';
import type { YearlyReportRow } from '@/lib/types';
import { currentFiscalYear, fiscalYearOptions, pct, scoreColors } from '@/lib/utils';
import { DETAILER_LEVELS, LEVEL_LABEL } from '@/lib/levels';
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { LevelBadge, ScorePill } from '@/components/score';

type SortKey = 'fullName' | 'employeeCode' | 'detailerLevel' | 'shopAverage' | 'secondaryAverage' | 'appraisal';
type Band = 'GOOD' | 'WARN' | 'BAD';
const NUMERIC_KEYS: SortKey[] = ['shopAverage', 'secondaryAverage', 'appraisal'];

const frac = (r: YearlyReportRow) => (r.yearlyMax > 0 ? r.yearlyTotal / r.yearlyMax : 0);

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function ReportsPage() {
  const [year, setYear] = useState(currentFiscalYear());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'ALL' | DetailerLevel>('ALL');
  const [bandFilter, setBandFilter] = useState<'ALL' | Band>('ALL');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'appraisal', dir: 'desc' });

  const { data, isLoading } = useQuery({ queryKey: ['reports', 'yearly', year], queryFn: () => ReportsApi.yearly(year) });
  const allRows = data?.rows ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((r) => {
      const matchesQ = !q || r.fullName.toLowerCase().includes(q) || r.employeeCode.toLowerCase().includes(q);
      const matchesLevel = levelFilter === 'ALL' || r.detailerLevel === levelFilter;
      const matchesBand = bandFilter === 'ALL' || scoreColors(frac(r)).band === bandFilter;
      return matchesQ && matchesLevel && matchesBand;
    });
  }, [allRows, search, levelFilter, bandFilter]);

  const sorted = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    const val = (r: YearlyReportRow): string | number => {
      switch (sort.key) {
        case 'fullName': return r.fullName.toLowerCase();
        case 'employeeCode': return r.employeeCode.toLowerCase();
        case 'detailerLevel': return r.detailerLevel;
        case 'shopAverage': return r.shopAverage ?? -1;
        case 'secondaryAverage': return r.secondaryAverage ?? -1;
        case 'appraisal': return frac(r);
      }
    };
    return [...filtered].sort((a, b) => {
      const av = val(a);
      const bv = val(b);
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return 0;
    });
  }, [filtered, sort]);

  const summary = useMemo(() => {
    const avg = (sel: (r: YearlyReportRow) => number | null) => {
      const vals = filtered.map(sel).filter((v): v is number => v !== null && !Number.isNaN(v));
      return vals.length ? vals.reduce((s, x) => s + x, 0) / vals.length : null;
    };
    const dist: Record<Band, number> = { GOOD: 0, WARN: 0, BAD: 0 };
    for (const r of filtered) dist[scoreColors(frac(r)).band as Band]++;
    return {
      n: filtered.length,
      avgAppraisal: avg(frac),
      avgShop: avg((r) => r.shopAverage),
      avgSecondary: avg((r) => r.secondaryAverage),
      dist,
    };
  }, [filtered]);

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: NUMERIC_KEYS.includes(key) ? 'desc' : 'asc' }));

  const download = async (id: string, name: string) => {
    setError(null);
    setBusyId(id);
    try {
      await ReportsApi.downloadEmployeeXlsx(id, year, name);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = () => {
    const header = ['Detailer', 'Code', 'Level', 'Shop avg %', 'Secondary %', 'Performance %'];
    const body = sorted.map((r) => [
      r.fullName,
      r.employeeCode,
      LEVEL_LABEL[r.detailerLevel],
      r.shopAverage === null ? '' : (r.shopAverage * 100).toFixed(1),
      r.secondaryAverage === null ? '' : (r.secondaryAverage * 100).toFixed(1),
      (frac(r) * 100).toFixed(1),
    ]);
    const csv = [header, ...body].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `Performance-Report-FY${year}-${year + 1}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const hasData = allRows.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">Reports</h1>
          <p className="text-sm text-slate-400">Yearly performance scores · filter, sort, export, and regenerate the source workbook</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={exportCsv} disabled={!sorted.length}>
            <FileDown className="h-4 w-4" /> CSV
          </Button>
          <Button variant="secondary" onClick={() => window.print()} disabled={!hasData}>
            <Printer className="h-4 w-4" /> Print
          </Button>
          <Select className="w-36" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {fiscalYearOptions().map((y) => <option key={y} value={y}>FY {y}–{y + 1}</option>)}
          </Select>
        </div>
      </div>

      {error && <p className="text-sm text-score-bad">{error}</p>}

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard label="Detailers shown" value={String(summary.n)} hint={`of ${allRows.length} total`} />
        <SummaryCard
          label="Avg performance"
          value={pct(summary.avgAppraisal)}
          valueClass={summary.avgAppraisal === null ? undefined : scoreColors(summary.avgAppraisal).text}
        />
        <SummaryCard label="Avg shop drawing" value={pct(summary.avgShop)} />
        <SummaryCard label="Avg secondary" value={pct(summary.avgSecondary)} />
      </div>

      {/* Distribution */}
      {summary.n > 0 && (
        <Card>
          <CardContent className="pt-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-slate-600">Score distribution</p>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <Legend className="bg-score-good" label={`Good ${summary.dist.GOOD}`} />
                <Legend className="bg-score-warn" label={`Watch ${summary.dist.WARN}`} />
                <Legend className="bg-score-bad" label={`Low ${summary.dist.BAD}`} />
              </div>
            </div>
            <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
              <Segment value={summary.dist.GOOD} total={summary.n} className="bg-score-good" />
              <Segment value={summary.dist.WARN} total={summary.n} className="bg-score-warn" />
              <Segment value={summary.dist.BAD} total={summary.n} className="bg-score-bad" />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder="Search by name or code…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select className="w-44" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value as 'ALL' | DetailerLevel)}>
          <option value="ALL">All levels</option>
          {DETAILER_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
        </Select>
        <Select className="w-40" value={bandFilter} onChange={(e) => setBandFilter(e.target.value as 'ALL' | Band)}>
          <option value="ALL">All scores</option>
          <option value="GOOD">Good (≥80%)</option>
          <option value="WARN">Watch (50–79%)</option>
          <option value="BAD">Low (&lt;50%)</option>
        </Select>
      </div>

      <Card>
        <CardContent className="pt-5">
          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : !hasData ? (
            <EmptyState title="No data for this year" hint="Try another fiscal year." />
          ) : sorted.length === 0 ? (
            <EmptyState title="No detailers match your filters" hint="Clear the search, level, or score filters." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <SortTh label="Detailer" k="fullName" sort={sort} onSort={toggleSort} />
                  <SortTh label="Code" k="employeeCode" sort={sort} onSort={toggleSort} />
                  <SortTh label="Level" k="detailerLevel" sort={sort} onSort={toggleSort} />
                  <SortTh label="Shop avg" k="shopAverage" sort={sort} onSort={toggleSort} align="right" />
                  <SortTh label="Secondary" k="secondaryAverage" sort={sort} onSort={toggleSort} align="right" />
                  <SortTh label="Performance" k="appraisal" sort={sort} onSort={toggleSort} align="right" />
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.employeeId} className="hover:bg-slate-50">
                    <Td>
                      <Link to={`/employees/${r.employeeId}`} className="font-medium text-brand-700 hover:underline">
                        {r.fullName}
                      </Link>
                    </Td>
                    <Td className="text-slate-400">{r.employeeCode}</Td>
                    <Td><LevelBadge level={r.detailerLevel} /></Td>
                    <Td className="tabnum text-right text-slate-500">{pct(r.shopAverage)}</Td>
                    <Td className="tabnum text-right text-slate-500">{pct(r.secondaryAverage)}</Td>
                    <Td className="text-right"><ScorePill value={r.yearlyTotal} max={r.yearlyMax} /></Td>
                    <Td className="text-right">
                      <Button variant="ghost" loading={busyId === r.employeeId} onClick={() => download(r.employeeId, r.fullName)}>
                        <Download className="h-4 w-4" /> Excel
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryCard({ label, value, hint, valueClass }: { label: string; value: string; hint?: string; valueClass?: string }) {
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
        <p className={`tabnum mt-1 text-2xl font-bold ${valueClass ?? 'text-slate-800'}`}>{value}</p>
        {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${className}`} />
      {label}
    </span>
  );
}

function Segment({ value, total, className }: { value: number; total: number; className: string }) {
  if (value <= 0) return null;
  return <div className={className} style={{ width: `${(value / total) * 100}%` }} title={`${value}`} />;
}

function SortTh({
  label,
  k,
  sort,
  onSort,
  align = 'left',
}: {
  label: string;
  k: SortKey;
  sort: { key: SortKey; dir: 'asc' | 'desc' };
  onSort: (k: SortKey) => void;
  align?: 'left' | 'right';
}) {
  const active = sort.key === k;
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <Th className={align === 'right' ? 'text-right' : undefined}>
      <button
        onClick={() => onSort(k)}
        className={`inline-flex items-center gap-1 transition-colors hover:text-slate-700 ${active ? 'text-slate-700' : ''} ${
          align === 'right' ? 'flex-row-reverse' : ''
        }`}
      >
        {label} <Icon className="h-3 w-3" />
      </button>
    </Th>
  );
}
