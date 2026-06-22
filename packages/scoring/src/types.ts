/**
 * Core domain types for the scoring engine.
 *
 * The engine is pure: it knows nothing about HTTP, the database, or Prisma. It operates on a
 * `RubricSnapshot` (the active rubric version's bands + weights + per-role formula) plus raw inputs,
 * and returns computed percentages. Persisted rows snapshot the rubric version so history never shifts.
 */

// Roles are keyed by distinct level values, grouped by department (Detailing vs Architecture).
// The engine is data-driven by level, so architect roles are added as data, not code.
export type DetailerLevel = 'JUNIOR' | 'SENIOR' | 'JUNIOR_ARCHITECT' | 'SENIOR_ARCHITECT';

/** The built-in metric keys (kept for autocomplete + the seed rubric). */
export type KnownMetricKey =
  | 'QC1'
  | 'QC2'
  | 'EXTERNAL_ERROR'
  | 'RFI_NOT_CAPTURED'
  | 'PRESENTATION'
  | 'RFI_PREPARATION'
  | 'TIMELINE'
  | 'ERROR_DISCUSSION'
  // Architecture-specific metrics. QC1/TIMELINE are shared with Detailing (same bands).
  // ARCH_QC2 / ARCH_PRESENTATION are "zero-or-bust" (0 issues = 100%, any = 0%) — this matches the
  // Architecture workbook's as-built person sheets. If graduated bands are intended, only the bands change.
  | 'ARCH_QC2'
  | 'ARCH_PRESENTATION';

/**
 * A metric key. Built-in keys above get autocomplete; any other string is also valid so admins can add
 * NEW aspects (metrics) to the rubric at runtime. The engine is data-driven — a custom metric scores fine
 * as long as the rubric snapshot carries its bands + weights.
 */
export type MetricKey = KnownMetricKey | (string & {});

/**
 * How a metric's raw value is produced.
 *  - COUNT: an integer number of issues / discussions, compared directly against band bounds.
 *  - HOURS: a duration metric (TIMELINE). The raw value compared against the bands is **minutes delayed**
 *           (`max(0, detailing_minutes − estimate_minutes)`). We compare in minutes to avoid float drift;
 *           the UI presents hours. See DOMAIN_SPEC §1D.
 */
export type MetricInputType = 'COUNT' | 'HOURS';

/** One lookup band. Bounds are INCLUSIVE on both ends. `maxValue === null` means open-ended (≥ minValue). */
export interface RubricBand {
  metric: MetricKey;
  minValue: number;
  maxValue: number | null;
  scorePercent: number; // 0..1
}

/** Which KRAs apply to a level and at what weight (the per-shop-drawing levers). */
export interface RoleKraWeight {
  level: DetailerLevel;
  metric: MetricKey;
  weightage: number; // 0..1
  /**
   * The metric's input type. Optional so existing snapshots keep working; when present it wins over
   * the static METRIC_INPUT_TYPES seed map so a custom metric is scored as the admin persisted it
   * (e.g. a custom HOURS metric routes through the minutes-delayed path, not the COUNT path).
   */
  inputType?: MetricInputType;
}

/**
 * Per-role yearly formula (data-driven so the "Junior totals 100% / Senior totals 90%" quirk in the source
 * sheet is configurable rather than hard-coded). DOMAIN_SPEC §3.
 *
 *   yearlyTotal = shopWeight × yearlyShopAverage + secondaryWeight × yearlySecondaryAverage
 */
export interface RoleScoreFormula {
  level: DetailerLevel;
  /** Secondary scoring track for this level (RFI_PREPARATION for Junior, ERROR_DISCUSSION for Senior). */
  secondaryMetric: MetricKey | null;
  /** Multiplier applied to the yearly shop-drawing average. */
  shopWeight: number;
  /** Multiplier applied to the yearly secondary-track average. */
  secondaryWeight: number;
}

/** Everything the engine needs from one rubric version. Mirrors the DB rubric tables. */
export interface RubricSnapshot {
  versionLabel: string;
  bands: RubricBand[];
  weights: RoleKraWeight[];
  formulas: RoleScoreFormula[];
  /**
   * Per-metric input type resolved from the persisted Metric rows (key → COUNT | HOURS). Optional so
   * existing snapshots/fixtures keep working. The engine prefers a weight's own `inputType`, then this
   * map, then the static METRIC_INPUT_TYPES seed — so custom metrics score by their persisted type.
   */
  metricInputTypes?: Record<string, MetricInputType>;
}

/** Raw inputs for a single shop-drawing evaluation. */
export interface DrawingInput {
  level: DetailerLevel;
  /** COUNT metrics keyed by metric (QC1, QC2, PRESENTATION, EXTERNAL_ERROR, RFI_NOT_CAPTURED). */
  counts: Partial<Record<MetricKey, number>>;
  /** Estimated duration in minutes (for TIMELINE). */
  estimateMinutes: number;
  /** Actual detailing duration in minutes (for TIMELINE). */
  detailingMinutes: number;
}

/** One computed KRA line item for a shop drawing. */
export interface ScoredLineItem {
  metric: MetricKey;
  /** The value compared against bands: a COUNT, or minutes-delayed for TIMELINE. */
  rawValue: number;
  weightage: number;
  bandPercent: number; // 0..1
  weightedPercent: number; // bandPercent × weightage
}

/** Result of scoring one shop drawing. */
export interface ScoredDrawing {
  level: DetailerLevel;
  lineItems: ScoredLineItem[];
  /** Σ weightedPercent — out of 0.90 (Junior) or 1.00 (Senior). */
  total: number;
  /** Sum of the level's weightages (the theoretical max), for display ("out of X%"). */
  maxScore: number;
}

/** Inputs for a full appraisal rollup (one employee, one fiscal year). */
export interface PeriodRollupInput {
  periodIndex: number; // 1..24
  /** Each drawing's computed total within this period. */
  drawingTotals: number[];
  /** Raw secondary-track count for this period (RFI prep count or discussion count), if logged. */
  secondaryCount?: number | null;
}

export interface PeriodRollup {
  periodIndex: number;
  drawingCount: number;
  /** mean(drawingTotals) or null if the period has no drawings. */
  shopAverage: number | null;
  /** band% of the secondary metric for this period, or null if not logged. */
  secondaryPercent: number | null;
}

export interface AppraisalRollup {
  level: DetailerLevel;
  periods: PeriodRollup[];
  /** mean of non-null period shopAverages, or null if none. */
  yearlyShopAverage: number | null;
  /** mean of non-null period secondaryPercents, or null if none. */
  yearlySecondaryAverage: number | null;
  /** Final yearly appraisal percentage per the role formula. */
  yearlyTotal: number;
  /** Theoretical max for this level's yearlyTotal (1.00 Junior, 0.90 Senior) for display. */
  yearlyMax: number;
}
