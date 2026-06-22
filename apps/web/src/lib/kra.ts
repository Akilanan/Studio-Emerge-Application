/**
 * The KRA count fields a reviewer enters per shop drawing, by detailer level.
 * Shared by the Log Evaluation form and the dashboard's inline edit dialog so they never drift.
 * TIMELINE is intentionally absent — it is derived from estimate vs. detailing minutes, not entered.
 *
 * The static lists below are a FALLBACK used only while the active rubric is still loading. The live
 * source of truth is `countsForLevelFromRubric`, which derives the input fields from the active rubric
 * so custom metrics admins add at runtime (e.g. a new "QC3") show up as inputs without a code change.
 */
import type { DetailerLevel, RubricSnapshot } from '@detailer/scoring';
import type { AppraisalLineItem, RubricView } from './types';
import { isArchitect } from './levels';

export interface CountField {
  key: string;
  label: string;
}

export const JUNIOR_COUNTS: CountField[] = [
  { key: 'QC1', label: 'QC1 issues' },
  { key: 'QC2', label: 'QC2 issues' },
  { key: 'PRESENTATION', label: 'Presentation issues' },
];

export const SENIOR_COUNTS: CountField[] = [
  { key: 'EXTERNAL_ERROR', label: 'External errors' },
  { key: 'RFI_NOT_CAPTURED', label: 'RFI replies not captured' },
];

export const ARCHITECT_COUNTS: CountField[] = [
  { key: 'QC1', label: 'QC1 issues' },
  { key: 'ARCH_QC2', label: 'QC2 issues' },
  { key: 'ARCH_PRESENTATION', label: 'Presentation issues' },
];

export function countsForLevel(level: DetailerLevel): CountField[] {
  if (level === 'SENIOR') return SENIOR_COUNTS;
  if (isArchitect(level)) return ARCHITECT_COUNTS;
  return JUNIOR_COUNTS;
}

/**
 * Derive the COUNT input fields for a level from the ACTIVE rubric. A metric is an input field when it
 * carries a weight > 0 for that level AND its `inputType` is COUNT (HOURS/TIMELINE is excluded — it's
 * derived from estimate vs. detailing minutes, not entered). The metric's `displayName` (from the rubric
 * bands) is used as the field label; the metric key is the field key. This keeps the built-in metrics
 * identical while letting custom metrics appear automatically.
 */
export function countsForLevelFromRubric(rubric: RubricView, level: DetailerLevel): CountField[] {
  const inputTypeByMetric = new Map(rubric.bands.map((b) => [b.metric, b.inputType]));
  const labelByMetric = new Map(rubric.bands.map((b) => [b.metric, b.displayName]));
  return rubric.weights
    .filter((w) => w.detailerLevel === level && (w.weightage ?? 0) > 0 && inputTypeByMetric.get(w.metric) === 'COUNT')
    .map((w) => ({ key: w.metric, label: labelByMetric.get(w.metric) ?? w.metric }));
}

/**
 * Build the engine's `RubricSnapshot` from the API's `RubricView` so the client-side live preview scores
 * with the ACTIVE rubric (custom metrics included), not the static seed. Nulls are coerced to safe
 * defaults (weight 0, scorePercent 0, minValue 0) so a partially-filled band never throws at preview time.
 */
export function rubricViewToSnapshot(rubric: RubricView): RubricSnapshot {
  const inputTypeByMetric = new Map(rubric.bands.map((b) => [b.metric, b.inputType]));
  return {
    versionLabel: rubric.versionLabel,
    bands: rubric.bands.map((b) => ({
      metric: b.metric,
      minValue: b.minValue ?? 0,
      maxValue: b.maxValue,
      scorePercent: b.scorePercent ?? 0,
    })),
    weights: rubric.weights.map((w) => ({
      level: w.detailerLevel,
      metric: w.metric,
      weightage: w.weightage ?? 0,
      // Carry the per-metric input type from the bands so a custom HOURS metric routes correctly.
      inputType: inputTypeByMetric.get(w.metric),
    })),
    formulas: rubric.formulas.map((f) => ({
      level: f.detailerLevel,
      secondaryMetric: f.secondaryMetric,
      shopWeight: f.shopWeight ?? 0,
      secondaryWeight: f.secondaryWeight ?? 0,
    })),
  };
}

/**
 * Rebuild the editable counts object for a level from a drawing's computed line items.
 * Used to pre-fill the edit dialog (the appraisal response carries line items, not raw counts).
 * Pass `fields` to prefill the active rubric's count fields (so custom metrics prefill too); when
 * omitted it falls back to the static count fields for the level.
 */
export function countsFromLineItems(
  level: DetailerLevel,
  lineItems: AppraisalLineItem[],
  fields: CountField[] = countsForLevel(level),
): Record<string, number> {
  const byMetric = new Map(lineItems.map((li) => [li.metric, li.rawValue]));
  const out: Record<string, number> = {};
  for (const f of fields) {
    out[f.key] = Number(byMetric.get(f.key as AppraisalLineItem['metric']) ?? 0);
  }
  return out;
}
