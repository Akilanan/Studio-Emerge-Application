/**
 * The scoring engine — pure, deterministic, dependency-free. Every number the rest of the app shows is
 * derived here from raw inputs + a RubricSnapshot. Never persist a value this module can recompute.
 *
 * See DOMAIN_SPEC.md for the verified rules and regression fixtures.
 */
import { METRIC_INPUT_TYPES } from './rubric.js';
import type {
  AppraisalRollup,
  DetailerLevel,
  DrawingInput,
  MetricKey,
  PeriodRollup,
  PeriodRollupInput,
  RoleScoreFormula,
  RubricBand,
  RubricSnapshot,
  ScoredDrawing,
  ScoredLineItem,
} from './types.js';

/**
 * Round to a fixed number of decimals to keep cached values stable across machines and to strip float
 * noise (e.g. 0.55*0.4 = 0.2200000000000000011). Default precision is 10 dp: far finer than anything we
 * display (we format to whole/1-decimal percent), but fine enough that rolling averages through the
 * period→year chain matches the source spreadsheet's full-precision arithmetic.
 */
export function round(value: number, decimals = 10): number {
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}

/** Minutes delayed for a TIMELINE metric: floored at zero. */
export function timelineDelayMinutes(estimateMinutes: number, detailingMinutes: number): number {
  return Math.max(0, Math.round(detailingMinutes - estimateMinutes));
}

/**
 * Look up the band percentage for a metric given the comparison value (a COUNT, or minutes-delayed for
 * TIMELINE). Bands are inclusive on both ends; `maxValue === null` is open-ended.
 *
 * Throws if no band matches — that means the rubric is malformed (gaps/overlaps), which we want to surface
 * loudly rather than silently scoring 0.
 */
export function bandPercent(
  metric: MetricKey,
  comparisonValue: number,
  rubric: RubricSnapshot,
): number {
  const bands = rubric.bands.filter((b) => b.metric === metric);
  if (bands.length === 0) {
    throw new Error(`No rubric bands defined for metric "${metric}" in version "${rubric.versionLabel}".`);
  }
  const match = bands.find(
    (b) => comparisonValue >= b.minValue && (b.maxValue === null || comparisonValue <= b.maxValue),
  );
  if (!match) {
    throw new Error(
      `Value ${comparisonValue} for metric "${metric}" fell outside all bands (rubric "${rubric.versionLabel}").`,
    );
  }
  return match.scorePercent;
}

/** The KRA weightings that apply to a level, in a stable order. */
export function weightsForLevel(level: DetailerLevel, rubric: RubricSnapshot) {
  return rubric.weights.filter((w) => w.level === level);
}

/** The yearly formula config for a level. */
export function formulaForLevel(level: DetailerLevel, rubric: RubricSnapshot): RoleScoreFormula {
  const f = rubric.formulas.find((x) => x.level === level);
  if (!f) throw new Error(`No role score formula for level "${level}" in rubric "${rubric.versionLabel}".`);
  return f;
}

/** Theoretical max per-drawing score (Σ weightages) for a level — used for "out of X%" display. */
export function maxDrawingScore(level: DetailerLevel, rubric: RubricSnapshot): number {
  return round(weightsForLevel(level, rubric).reduce((s, w) => s + w.weightage, 0));
}

/**
 * Score a single shop drawing. Iterates the level's KRA weights so adding a new metric is a data change,
 * not a code change. For TIMELINE, the comparison value is minutes-delayed; for COUNT metrics it's the
 * provided count (defaulting to 0 when not supplied).
 */
export function computeDrawingScore(input: DrawingInput, rubric: RubricSnapshot): ScoredDrawing {
  const weights = weightsForLevel(input.level, rubric);
  const lineItems: ScoredLineItem[] = weights.map((w) => {
    // Resolve the metric's input type data-driven: a weight's own persisted type wins, then the
    // snapshot's per-metric map, and only then the static seed. This lets custom metrics (e.g. a new
    // HOURS metric) score by their persisted type rather than defaulting to COUNT.
    const inputType = w.inputType ?? rubric.metricInputTypes?.[w.metric] ?? METRIC_INPUT_TYPES[w.metric];
    const rawValue =
      inputType === 'HOURS'
        ? timelineDelayMinutes(input.estimateMinutes, input.detailingMinutes)
        : input.counts[w.metric] ?? 0;
    const band = bandPercent(w.metric, rawValue, rubric);
    const weighted = round(band * w.weightage);
    return {
      metric: w.metric,
      rawValue,
      weightage: w.weightage,
      bandPercent: band,
      weightedPercent: weighted,
    };
  });
  const total = round(lineItems.reduce((s, li) => s + li.weightedPercent, 0));
  return { level: input.level, lineItems, total, maxScore: maxDrawingScore(input.level, rubric) };
}

/** Arithmetic mean, ignoring null/undefined (mirrors Excel AVERAGE which skips blanks). Null if empty. */
export function meanIgnoringBlanks(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  return round(nums.reduce((s, v) => s + v, 0) / nums.length);
}

/** Roll a single period: average its drawing totals, and resolve the secondary-track percentage. */
export function rollupPeriod(
  level: DetailerLevel,
  input: PeriodRollupInput,
  rubric: RubricSnapshot,
): PeriodRollup {
  const shopAverage = meanIgnoringBlanks(input.drawingTotals);
  const formula = formulaForLevel(level, rubric);
  let secondaryPercent: number | null = null;
  if (
    formula.secondaryMetric &&
    input.secondaryCount !== null &&
    input.secondaryCount !== undefined
  ) {
    secondaryPercent = bandPercent(formula.secondaryMetric, input.secondaryCount, rubric);
  }
  return {
    periodIndex: input.periodIndex,
    drawingCount: input.drawingTotals.length,
    shopAverage,
    secondaryPercent,
  };
}

/**
 * Full yearly appraisal rollup for one employee. Reproduces the workbook exactly (DOMAIN_SPEC §3):
 *   yearlyShop      = mean(period shopAverages, blanks skipped)
 *   yearlySecondary = mean(period secondaryPercents, blanks skipped)
 *   yearlyTotal     = shopWeight × yearlyShop + secondaryWeight × yearlySecondary
 */
export function computeAppraisal(
  level: DetailerLevel,
  periodInputs: PeriodRollupInput[],
  rubric: RubricSnapshot,
): AppraisalRollup {
  const formula = formulaForLevel(level, rubric);
  const periods = periodInputs.map((p) => rollupPeriod(level, p, rubric));

  const yearlyShopAverage = meanIgnoringBlanks(periods.map((p) => p.shopAverage));
  const yearlySecondaryAverage = meanIgnoringBlanks(periods.map((p) => p.secondaryPercent));

  const shopTerm = (yearlyShopAverage ?? 0) * formula.shopWeight;
  const secondaryTerm = (yearlySecondaryAverage ?? 0) * formula.secondaryWeight;
  const yearlyTotal = round(shopTerm + secondaryTerm);

  // Theoretical max: shopWeight × maxDrawingScore + secondaryWeight × 1.0
  const yearlyMax = round(formula.shopWeight * maxDrawingScore(level, rubric) + formula.secondaryWeight * 1.0);

  return {
    level,
    periods,
    yearlyShopAverage,
    yearlySecondaryAverage,
    yearlyTotal,
    yearlyMax,
  };
}

/** Convenience: classify a 0..1 score into a semantic band for UI coloring (green/amber/red). */
export type ScoreBand = 'GOOD' | 'WARN' | 'BAD';
export function scoreBand(fractionOfMax: number): ScoreBand {
  if (fractionOfMax >= 0.8) return 'GOOD';
  if (fractionOfMax >= 0.5) return 'WARN';
  return 'BAD';
}

export type { RubricBand };
