import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import {
  computeDrawingScore,
  DEFAULT_RUBRIC,
  type DetailerLevel,
  type DrawingInput,
} from '@detailer/scoring';
import { EvaluationsApi, ProjectsApi, RubricApi, apiError, type CreateEvaluationBody } from '@/lib/api';
import type { AppraisalLineItem } from '@/lib/types';
import type { CountsDto } from '@/lib/schemas';
import { LEVEL_LABEL } from '@/lib/levels';
import { countsForLevel, countsForLevelFromRubric, rubricViewToSnapshot } from '@/lib/kra';
import { formatMinutes, pct } from '@/lib/utils';
import {
  Button,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  FieldError,
  Input,
  Label,
  Select,
} from '@/components/ui';
import { ScorePill } from '@/components/score';
import { KraBreakdownTable } from '@/components/KraBreakdownTable';
import { toast } from '@/components/ui/toaster';

/** The shape the dashboard hands to this dialog (enriched from the appraisal response). */
export interface EditableEval {
  id: string;
  employeeId: string;
  employeeName: string;
  level: DetailerLevel;
  shopName: string;
  projectId: string;
  revision: string | null;
  qcReviewer: string | null;
  drawingDate: string | null;
  estimateMinutes: number;
  detailingMinutes: number;
  lineItems: AppraisalLineItem[];
}

/** Keep only digits so a field can be cleared and retyped freely; coerced to a number at preview/submit. */
const digitsOnly = (raw: string) => raw.replace(/[^0-9]/g, '');

/**
 * Inline editor for an already-logged shop drawing. Pre-fills from the appraisal line items,
 * shows a live re-score as you type, then PATCHes /evaluations/:id (server re-scores authoritatively).
 * Mount keyed by evaluation id so each open starts from fresh state.
 */
export function EditEvaluationDialog({
  evaluation,
  onClose,
}: {
  evaluation: EditableEval;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { data: projects = [] } = useQuery({ queryKey: ['projects'], queryFn: () => ProjectsApi.list() });
  const { data: rubric } = useQuery({ queryKey: ['rubric', 'active'], queryFn: () => RubricApi.active() });

  // Count inputs are derived from the ACTIVE rubric (COUNT metrics weighted for this level), falling back
  // to the static list only while the rubric is loading.
  const fields = useMemo(
    () => (rubric ? countsForLevelFromRubric(rubric, evaluation.level) : countsForLevel(evaluation.level)),
    [rubric, evaluation.level],
  );
  const [shopName, setShopName] = useState(evaluation.shopName);
  const [projectId, setProjectId] = useState(evaluation.projectId);
  const [revision, setRevision] = useState(evaluation.revision ?? '');
  const [qcReviewer, setQcReviewer] = useState(evaluation.qcReviewer ?? '');
  const [drawingDate, setDrawingDate] = useState((evaluation.drawingDate ?? '').slice(0, 10));
  const [estimateMinutes, setEstimateMinutes] = useState(String(evaluation.estimateMinutes));
  const [detailingMinutes, setDetailingMinutes] = useState(String(evaluation.detailingMinutes));
  const [counts, setCounts] = useState<Record<string, string>>(() => {
    // Seed from every line item the drawing was scored on so custom metrics prefill regardless of whether
    // the active rubric has loaded yet at mount. TIMELINE is never rendered/submitted (not a COUNT field),
    // so seeding its derived value here is inert.
    const out: Record<string, string> = {};
    for (const li of evaluation.lineItems) out[li.metric] = String(li.rawValue);
    return out;
  });
  const [error, setError] = useState<string | null>(null);

  // Score the live re-score against the ACTIVE rubric (custom metrics included); fall back to the seed
  // rubric until the active one has loaded.
  const previewRubric = useMemo(() => (rubric ? rubricViewToSnapshot(rubric) : DEFAULT_RUBRIC), [rubric]);

  const preview = useMemo(() => {
    const c: DrawingInput['counts'] = {};
    for (const f of fields) c[f.key] = Number(counts[f.key]) || 0;
    try {
      return computeDrawingScore(
        {
          level: evaluation.level,
          counts: c,
          estimateMinutes: Number(estimateMinutes) || 0,
          detailingMinutes: Number(detailingMinutes) || 0,
        },
        previewRubric,
      );
    } catch {
      return null;
    }
  }, [counts, estimateMinutes, detailingMinutes, evaluation.level, fields, previewRubric]);

  const delay = Math.max(0, (Number(detailingMinutes) || 0) - (Number(estimateMinutes) || 0));

  const mutation = useMutation({
    mutationFn: () => {
      const countsBody: CountsDto = {};
      for (const f of fields) countsBody[f.key] = Number(counts[f.key]) || 0;
      const body: Partial<CreateEvaluationBody> = {
        projectId,
        shopName: shopName.trim(),
        revision: revision.trim() || undefined,
        qcReviewer: qcReviewer.trim() || undefined,
        drawingDate: drawingDate || undefined,
        estimateMinutes: Number(estimateMinutes) || 0,
        detailingMinutes: Number(detailingMinutes) || 0,
        counts: countsBody,
      };
      return EvaluationsApi.update(evaluation.id, body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appraisal', evaluation.employeeId] });
      qc.invalidateQueries({ queryKey: ['appraisal'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      toast.success('Evaluation updated', `“${shopName.trim()}” re-scored and saved.`);
      onClose();
    },
    onError: (e) => {
      setError(apiError(e));
      toast.error('Could not update evaluation', apiError(e));
    },
  });

  const canSave = shopName.trim().length > 0 && projectId.length > 0;

  return (
    <Dialog open onClose={onClose} className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Pencil className="h-5 w-5 text-brand-600" /> Edit evaluation
        </CardTitle>
        <p className="mt-0.5 text-sm text-slate-400">
          {evaluation.employeeName} · {LEVEL_LABEL[evaluation.level]}
        </p>
      </CardHeader>
      <CardContent className="max-h-[70vh] space-y-4 overflow-y-auto">
        <div>
          <Label>Project</Label>
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Select…</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Shop name</Label>
          <Input value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="e.g. Bottom of Mat Foundation" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <Label>Revision</Label>
            <Input value={revision} onChange={(e) => setRevision(e.target.value)} placeholder="R0" />
          </div>
          <div>
            <Label>QC reviewer</Label>
            <Input value={qcReviewer} onChange={(e) => setQcReviewer(e.target.value)} placeholder="TN" />
          </div>
          <div>
            <Label>Drawing date</Label>
            <Input type="date" value={drawingDate} onChange={(e) => setDrawingDate(e.target.value)} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Estimate (min)</Label>
            <Input type="number" min={0} value={estimateMinutes} onChange={(e) => setEstimateMinutes(digitsOnly(e.target.value))} />
          </div>
          <div>
            <Label>Detailing (min)</Label>
            <Input type="number" min={0} value={detailingMinutes} onChange={(e) => setDetailingMinutes(digitsOnly(e.target.value))} />
          </div>
        </div>

        <div>
          <Label>KRA counts — {LEVEL_LABEL[evaluation.level]}</Label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {fields.map((f) => (
              <div key={f.key}>
                <span className="mb-1 block text-xs text-slate-500">{f.label}</span>
                <Input
                  type="number"
                  min={0}
                  value={counts[f.key] ?? ''}
                  onChange={(e) => setCounts((c) => ({ ...c, [f.key]: digitsOnly(e.target.value) }))}
                />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Timeline is derived from estimate vs detailing time
            {delay > 0 ? ` — +${formatMinutes(delay)} late` : ' — on time'}.
          </p>
        </div>

        {preview && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-600">Live re-score</span>
              <ScorePill value={preview.total} max={preview.maxScore} decimals={1} />
            </div>
            <KraBreakdownTable lineItems={preview.lineItems} />
            <p className="mt-2 text-xs text-slate-400">
              Out of {pct(preview.maxScore)} · the server re-scores authoritatively on save.
            </p>
          </div>
        )}

        <FieldError>{error}</FieldError>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => mutation.mutate()} loading={mutation.isPending} disabled={!canSave}>
            Save changes
          </Button>
        </div>
      </CardContent>
    </Dialog>
  );
}
