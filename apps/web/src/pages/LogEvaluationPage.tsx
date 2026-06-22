import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import {
  computeDrawingScore,
  DEFAULT_RUBRIC,
  type DetailerLevel,
  type DrawingInput,
} from '@detailer/scoring';
import { EmployeesApi, PeriodsApi, ProjectsApi, RubricApi, apiError } from '@/lib/api';
import { useAuth } from '@/auth/AuthContext';
import { toast } from '@/components/ui/toaster';
import { LEVEL_LABEL, LEVEL_SHORT } from '@/lib/levels';
import { countsForLevel, countsForLevelFromRubric, rubricViewToSnapshot } from '@/lib/kra';
import { logEvaluationSchema, type LogEvaluationForm } from '@/lib/schemas';
import { currentFiscalYear, fiscalYearOptions, formatMinutes, pct, periodOptions } from '@/lib/utils';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FieldError,
  Input,
  Label,
  Select,
} from '@/components/ui';
import { ScorePill } from '@/components/score';
import { KraBreakdownTable } from '@/components/KraBreakdownTable';

export function LogEvaluationPage() {
  const qc = useQueryClient();
  const { isReadOnly } = useAuth();
  const [year, setYear] = useState(currentFiscalYear());
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const { data: employees = [] } = useQuery({ queryKey: ['employees'], queryFn: () => EmployeesApi.list() });
  const { data: projects = [] } = useQuery({ queryKey: ['projects'], queryFn: () => ProjectsApi.list() });
  const { data: rubric } = useQuery({ queryKey: ['rubric', 'active'], queryFn: () => RubricApi.active() });

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<LogEvaluationForm>({
    resolver: zodResolver(logEvaluationSchema),
    defaultValues: {
      employeeId: '',
      periodIndex: 1,
      projectId: '',
      shopName: '',
      estimateMinutes: 0,
      detailingMinutes: 0,
      counts: {},
    },
  });

  const values = watch();
  const selectedEmployee = employees.find((e) => e.id === values.employeeId);
  const level: DetailerLevel = selectedEmployee?.detailerLevel ?? 'JUNIOR';

  // Count inputs are derived from the ACTIVE rubric (a metric is an input if it has a weight > 0 for the
  // level and its inputType is COUNT). Fall back to the static list only while the rubric is loading.
  const countFields = useMemo(
    () => (rubric ? countsForLevelFromRubric(rubric, level) : countsForLevel(level)),
    [rubric, level],
  );
  // The snapshot the live preview scores against: the active rubric (so custom metrics affect the score),
  // falling back to the seed rubric until the active one has loaded.
  const previewRubric = useMemo(() => (rubric ? rubricViewToSnapshot(rubric) : DEFAULT_RUBRIC), [rubric]);

  // ---- Live preview (client-side engine, scored against the active rubric) ----
  const preview = useMemo(() => {
    const counts: DrawingInput['counts'] = {};
    for (const f of countFields) {
      const v = values.counts?.[f.key];
      if (v !== undefined && v !== null && !Number.isNaN(Number(v))) counts[f.key] = Number(v);
    }
    try {
      return computeDrawingScore(
        {
          level,
          counts,
          estimateMinutes: Number(values.estimateMinutes) || 0,
          detailingMinutes: Number(values.detailingMinutes) || 0,
        },
        previewRubric,
      );
    } catch {
      return null;
    }
  }, [values.counts, values.estimateMinutes, values.detailingMinutes, level, countFields, previewRubric]);

  const delay = Math.max(0, (Number(values.detailingMinutes) || 0) - (Number(values.estimateMinutes) || 0));

  const mutation = useMutation({
    mutationFn: async (form: LogEvaluationForm) => {
      // Send every COUNT metric for the level, defaulting missing inputs to 0, so the record carries the
      // full set of keys (custom metrics included) rather than just the ones the reviewer touched.
      const counts: Record<string, number> = {};
      for (const f of countFields) counts[f.key] = Number(form.counts?.[f.key]) || 0;
      const period = await PeriodsApi.create({ employeeId: form.employeeId, year, periodIndex: form.periodIndex });
      return PeriodsApi.addEvaluation(period.id, {
        projectId: form.projectId,
        shopName: form.shopName,
        revision: form.revision || undefined,
        qcReviewer: form.qcReviewer || undefined,
        drawingDate: form.drawingDate || undefined,
        estimateMinutes: Number(form.estimateMinutes),
        detailingMinutes: Number(form.detailingMinutes),
        counts,
      });
    },
    onSuccess: (_res, form) => {
      setSavedMsg(`Saved “${form.shopName}”.`);
      setSubmitError(null);
      qc.invalidateQueries({ queryKey: ['appraisal', form.employeeId] });
      qc.invalidateQueries({ queryKey: ['appraisal'] });
      reset({ ...values, shopName: '', revision: '', counts: {}, estimateMinutes: 0, detailingMinutes: 0 });
      toast.success('Evaluation saved', `“${form.shopName}” has been scored and logged.`);
    },
    onError: (err) => {
      setSubmitError(apiError(err));
      setSavedMsg(null);
      toast.error('Could not save evaluation', apiError(err));
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-800">Log Evaluation</h1>
        <p className="text-sm text-slate-400">Score a shop drawing — totals update live as you type.</p>
      </div>

      {isReadOnly && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-700">
          You have <strong>view-only</strong> access. You can explore the live score preview, but saving is disabled.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Form */}
        <form onSubmit={handleSubmit((f) => mutation.mutate(f))} className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>Detailer & period</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <Label>Detailer</Label>
                <Select {...register('employeeId')}>
                  <option value="">Select…</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName} ({LEVEL_SHORT[e.detailerLevel] ?? e.detailerLevel})</option>
                  ))}
                </Select>
                <FieldError>{errors.employeeId?.message}</FieldError>
              </div>
              <div>
                <Label>Fiscal year</Label>
                <Select value={year} onChange={(e) => setYear(Number(e.target.value))}>
                  {fiscalYearOptions().map((y) => <option key={y} value={y}>FY {y}–{y + 1}</option>)}
                </Select>
              </div>
              <div>
                <Label>Period (15 days)</Label>
                <Select {...register('periodIndex')}>
                  {periodOptions(year).map((p) => <option key={p.index} value={p.index}>{p.label}</option>)}
                </Select>
                <FieldError>{errors.periodIndex?.message}</FieldError>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Shop drawing</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Project</Label>
                <Select {...register('projectId')}>
                  <option value="">Select…</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
                <FieldError>{errors.projectId?.message}</FieldError>
              </div>
              <div className="sm:col-span-2">
                <Label>Shop name</Label>
                <Input placeholder="e.g. Bottom of Mat Foundation" {...register('shopName')} />
                <FieldError>{errors.shopName?.message}</FieldError>
              </div>
              <div>
                <Label>Revision</Label>
                <Input placeholder="R0" {...register('revision')} />
              </div>
              <div>
                <Label>QC reviewer</Label>
                <Input placeholder="TN" {...register('qcReviewer')} />
              </div>
              <div>
                <Label>Drawing date</Label>
                <Input type="date" {...register('drawingDate')} />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:col-span-1">
                <div>
                  <Label>Estimate (min)</Label>
                  <Input type="number" min={0} {...register('estimateMinutes')} />
                </div>
                <div>
                  <Label>Detailing (min)</Label>
                  <Input type="number" min={0} {...register('detailingMinutes')} />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>KRA counts — {LEVEL_LABEL[level] ?? level}</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {countFields.map((f) => (
                <div key={f.key}>
                  <Label>{f.label}</Label>
                  <Input type="number" min={0} {...register(`counts.${f.key}` as const)} />
                </div>
              ))}
              <div className="sm:col-span-3 text-xs text-slate-400">
                Timeline is derived from estimate vs detailing time
                {delay > 0 ? ` — currently +${formatMinutes(delay)} late` : ' — currently on time'}.
              </div>
            </CardContent>
          </Card>

          {submitError && <p className="text-sm text-score-bad">{submitError}</p>}
          {savedMsg && (
            <p className="flex items-center gap-1.5 text-sm text-score-good">
              <CheckCircle2 className="h-4 w-4" /> {savedMsg}
            </p>
          )}
          <Button type="submit" loading={mutation.isPending} disabled={isReadOnly}>Save evaluation</Button>
        </form>

        {/* Live preview (pinned) */}
        <div className="lg:sticky lg:top-6 lg:self-start">
          <Card>
            <CardHeader><CardTitle>Live score</CardTitle></CardHeader>
            <CardContent>
              {preview ? (
                <>
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-sm text-slate-500">Shop drawing total</span>
                    <ScorePill value={preview.total} max={preview.maxScore} decimals={1} className="text-base" />
                  </div>
                  <KraBreakdownTable lineItems={preview.lineItems} />
                  <p className="mt-3 text-xs text-slate-400">
                    Out of {pct(preview.maxScore)} · preview uses rubric {previewRubric.versionLabel}; the server
                    re-scores authoritatively on save.
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-400">Select a detailer to preview the score.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
