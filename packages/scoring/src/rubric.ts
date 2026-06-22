/**
 * The default ("2026-v1") rubric snapshot, transcribed verbatim from the source workbook's `Description`
 * sheet and the per-sheet KRA weightings. This is what the DB seed loads, and what the web client uses for
 * live-score preview when it hasn't fetched the active rubric yet.
 *
 * TIMELINE bands are expressed in MINUTES (the source sheet stored Excel day-fractions; 1 min = 6.94e-4 day).
 * See DOMAIN_SPEC §1D.
 */
import type {
  MetricInputType,
  MetricKey,
  RoleScoreFormula,
  RubricBand,
  RubricSnapshot,
} from './types.js';

export const METRIC_INPUT_TYPES: Record<MetricKey, MetricInputType> = {
  QC1: 'COUNT',
  QC2: 'COUNT',
  EXTERNAL_ERROR: 'COUNT',
  RFI_NOT_CAPTURED: 'COUNT',
  PRESENTATION: 'COUNT',
  RFI_PREPARATION: 'COUNT',
  TIMELINE: 'HOURS',
  ERROR_DISCUSSION: 'COUNT',
  ARCH_QC2: 'COUNT',
  ARCH_PRESENTATION: 'COUNT',
};

export const METRIC_DISPLAY_NAMES: Record<MetricKey, string> = {
  QC1: 'QC1',
  QC2: 'QC2',
  EXTERNAL_ERROR: 'External Error',
  RFI_NOT_CAPTURED: "RFI Replies Not Captured",
  PRESENTATION: 'Presentation',
  RFI_PREPARATION: 'RFI Preparation',
  TIMELINE: 'Timeline',
  ERROR_DISCUSSION: 'Error Discussion',
  ARCH_QC2: 'QC2',
  ARCH_PRESENTATION: 'Presentation',
};

/** Band table A — QC1 / Presentation ("Latest Set"). */
const BANDS_A = (metric: MetricKey): RubricBand[] => [
  { metric, minValue: 0, maxValue: 0, scorePercent: 1.0 },
  { metric, minValue: 1, maxValue: 5, scorePercent: 0.8 },
  { metric, minValue: 6, maxValue: 10, scorePercent: 0.6 },
  { metric, minValue: 11, maxValue: 15, scorePercent: 0.4 },
  { metric, minValue: 16, maxValue: 20, scorePercent: 0.2 },
  { metric, minValue: 21, maxValue: null, scorePercent: 0.0 },
];

/** Band table B — RFI Preparation. */
const BANDS_B = (metric: MetricKey): RubricBand[] => [
  { metric, minValue: 0, maxValue: 0, scorePercent: 1.0 },
  { metric, minValue: 1, maxValue: 2, scorePercent: 0.8 },
  { metric, minValue: 3, maxValue: 4, scorePercent: 0.6 },
  { metric, minValue: 5, maxValue: 6, scorePercent: 0.4 },
  { metric, minValue: 7, maxValue: 8, scorePercent: 0.2 },
  { metric, minValue: 9, maxValue: null, scorePercent: 0.0 },
];

/** Band table C — QC2 / External Error / RFI's not Captured. */
const BANDS_C = (metric: MetricKey): RubricBand[] => [
  { metric, minValue: 0, maxValue: 0, scorePercent: 1.0 },
  { metric, minValue: 1, maxValue: 2, scorePercent: 0.5 },
  { metric, minValue: 3, maxValue: null, scorePercent: 0.0 },
];

/** Band table D — Timeline, in MINUTES delayed. */
const BANDS_D: RubricBand[] = [
  { metric: 'TIMELINE', minValue: 0, maxValue: 0, scorePercent: 1.0 },
  { metric: 'TIMELINE', minValue: 1, maxValue: 120, scorePercent: 0.8 },
  { metric: 'TIMELINE', minValue: 121, maxValue: 240, scorePercent: 0.6 },
  { metric: 'TIMELINE', minValue: 241, maxValue: 360, scorePercent: 0.4 },
  { metric: 'TIMELINE', minValue: 361, maxValue: 480, scorePercent: 0.2 },
  { metric: 'TIMELINE', minValue: 481, maxValue: null, scorePercent: 0.0 },
];

/** Band table E — Error Discussion (Senior secondary). */
const BANDS_E: RubricBand[] = [
  { metric: 'ERROR_DISCUSSION', minValue: 0, maxValue: 0, scorePercent: 0.0 },
  { metric: 'ERROR_DISCUSSION', minValue: 1, maxValue: null, scorePercent: 1.0 },
];

/** Band table Z — Architecture "zero-or-bust": 0 issues = 100%, any = 0% (matches the Architecture workbook). */
const BANDS_ZEROBUST = (metric: MetricKey): RubricBand[] => [
  { metric, minValue: 0, maxValue: 0, scorePercent: 1.0 },
  { metric, minValue: 1, maxValue: null, scorePercent: 0.0 },
];

export const DEFAULT_BANDS: RubricBand[] = [
  ...BANDS_A('QC1'),
  ...BANDS_A('PRESENTATION'),
  ...BANDS_C('QC2'),
  ...BANDS_C('EXTERNAL_ERROR'),
  ...BANDS_C('RFI_NOT_CAPTURED'),
  ...BANDS_B('RFI_PREPARATION'),
  ...BANDS_D,
  ...BANDS_E,
  // Architecture (QC1 + TIMELINE reuse tables A/D above; only QC2/Presentation differ):
  ...BANDS_ZEROBUST('ARCH_QC2'),
  ...BANDS_ZEROBUST('ARCH_PRESENTATION'),
];

export const DEFAULT_WEIGHTS = [
  // Junior — Σ = 0.90
  { level: 'JUNIOR' as const, metric: 'QC1' as const, weightage: 0.55 },
  { level: 'JUNIOR' as const, metric: 'QC2' as const, weightage: 0.2 },
  { level: 'JUNIOR' as const, metric: 'PRESENTATION' as const, weightage: 0.05 },
  { level: 'JUNIOR' as const, metric: 'TIMELINE' as const, weightage: 0.1 },
  // Senior — Σ = 1.00
  { level: 'SENIOR' as const, metric: 'EXTERNAL_ERROR' as const, weightage: 0.45 },
  { level: 'SENIOR' as const, metric: 'RFI_NOT_CAPTURED' as const, weightage: 0.45 },
  { level: 'SENIOR' as const, metric: 'TIMELINE' as const, weightage: 0.1 },
  // Junior Architect — Σ = 1.00 (per the Architecture workbook person sheets)
  { level: 'JUNIOR_ARCHITECT' as const, metric: 'QC1' as const, weightage: 0.4 },
  { level: 'JUNIOR_ARCHITECT' as const, metric: 'ARCH_QC2' as const, weightage: 0.1 },
  { level: 'JUNIOR_ARCHITECT' as const, metric: 'ARCH_PRESENTATION' as const, weightage: 0.1 },
  { level: 'JUNIOR_ARCHITECT' as const, metric: 'TIMELINE' as const, weightage: 0.4 },
  // Senior Architect — Σ = 1.00 (same as-built model in the workbook)
  { level: 'SENIOR_ARCHITECT' as const, metric: 'QC1' as const, weightage: 0.4 },
  { level: 'SENIOR_ARCHITECT' as const, metric: 'ARCH_QC2' as const, weightage: 0.1 },
  { level: 'SENIOR_ARCHITECT' as const, metric: 'ARCH_PRESENTATION' as const, weightage: 0.1 },
  { level: 'SENIOR_ARCHITECT' as const, metric: 'TIMELINE' as const, weightage: 0.4 },
];

export const DEFAULT_FORMULAS: RoleScoreFormula[] = [
  // Junior: yearlyTotal = 1.0 × yearlyShop(/0.90) + 0.10 × yearlyRfi  ⇒ out of 1.00
  { level: 'JUNIOR', secondaryMetric: 'RFI_PREPARATION', shopWeight: 1.0, secondaryWeight: 0.1 },
  // Senior: yearlyTotal = 0.80 × yearlyShop(/1.00) + 0.10 × yearlyEd   ⇒ out of 0.90
  { level: 'SENIOR', secondaryMetric: 'ERROR_DISCUSSION', shopWeight: 0.8, secondaryWeight: 0.1 },
  // Architects: yearlyTotal = 1.0 × yearlyShop(/1.00), no secondary track ⇒ out of 1.00
  { level: 'JUNIOR_ARCHITECT', secondaryMetric: null, shopWeight: 1.0, secondaryWeight: 0.0 },
  { level: 'SENIOR_ARCHITECT', secondaryMetric: null, shopWeight: 1.0, secondaryWeight: 0.0 },
];

export const DEFAULT_RUBRIC: RubricSnapshot = {
  versionLabel: '2026-v1',
  bands: DEFAULT_BANDS,
  weights: DEFAULT_WEIGHTS,
  formulas: DEFAULT_FORMULAS,
};
