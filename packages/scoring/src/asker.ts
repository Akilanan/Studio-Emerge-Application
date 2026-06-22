/**
 * ASKER team appraisal — pure grading logic (from Studio Emerge's "ASKER Template").
 *
 * Each team member is rated 1–5 on five parameters: Attitude, Skills, Knowledge,
 * Execution, Results. A parameter may be entered directly, or derived from
 * sub-criteria (each 1–5) via {@link averageSubCriteria} — the sheet's "Overall
 * Rating" is the sub-criteria mean rounded to the nearest INTEGER (e.g. 3.33 → 3,
 * 4.25 → 4), and that integer is what the grade thresholds use.
 *
 * Grade (Player Rating), the 2×2 Performance × Commitment matrix:
 *   - Performance = Skills, Knowledge, Execution, Results (all ≥ 4 ⇒ high)
 *   - Commitment  = Attitude (≥ 4 ⇒ high)
 *
 * The template's prose reads "A: score ≥ 4 for all parameters OR min. total of 20".
 * Taken literally, the "total ≥ 20" limb would promote a low-commitment high
 * performer (e.g. [1,5,5,5,5]) to A — contradicting A's own "High Commitment"
 * definition and the matrix. So the total-≥20 path to A is GATED on Attitude ≥ 4
 * (commitment-gating). Both filled ground-truth samples still reproduce exactly:
 * Sunil 3/4/4/4/4 (total 19) → B Performance; Riya 4/4/4/4/4 (total 20) → A.
 */

export type AskerGrade = 'A' | 'B_PERFORMANCE' | 'B_COMMITMENT' | 'C';

export interface AskerScores {
  attitude: number;
  skills: number;
  knowledge: number;
  execution: number;
  results: number;
}

export interface AskerResult {
  total: number;
  grade: AskerGrade;
  highPerformance: boolean;
  highCommitment: boolean;
}

/** Human-facing grade labels (matrix quadrant meanings). */
export const ASKER_GRADE_LABELS: Record<AskerGrade, string> = {
  A: 'A — High Performance & High Commitment',
  B_PERFORMANCE: 'B Performance — High Performance, Low Commitment',
  B_COMMITMENT: 'B Commitment — Low Performance, High Commitment',
  C: 'C — Low Performance & Low Commitment',
};

/** Short labels for compact grid cells / badges. */
export const ASKER_GRADE_SHORT: Record<AskerGrade, string> = {
  A: 'A',
  B_PERFORMANCE: 'B Performance',
  B_COMMITMENT: 'B Commitment',
  C: 'C',
};

export const ASKER_PARAMETERS = ['attitude', 'skills', 'knowledge', 'execution', 'results'] as const;
export type AskerParameter = (typeof ASKER_PARAMETERS)[number];

/**
 * A parameter's "Overall Rating" from its sub-criteria: the arithmetic mean rounded
 * to the nearest integer and clamped to 1–5 (matches the filled sheet — 3.33 → 3).
 * Returns 0 for an empty list (caller should treat as "not rated").
 */
export function averageSubCriteria(scores: number[]): number {
  if (!scores.length) return 0;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  return Math.min(5, Math.max(1, Math.round(mean)));
}

/**
 * Grade a set of five ASKER parameter scores. Scores are used as given (already the
 * integer "Overall Rating" when derived from sub-criteria).
 */
export function gradeAsker(s: AskerScores): AskerResult {
  const total = s.attitude + s.skills + s.knowledge + s.execution + s.results;
  const highPerformance = s.skills >= 4 && s.knowledge >= 4 && s.execution >= 4 && s.results >= 4;
  const lowPerformanceAll = s.skills < 4 && s.knowledge < 4 && s.execution < 4 && s.results < 4;
  const highCommitment = s.attitude >= 4;
  const allHigh = highCommitment && highPerformance;
  const allLow = !highCommitment && lowPerformanceAll;

  let grade: AskerGrade;
  if (allHigh) {
    grade = 'A';
  } else if (highCommitment && total >= 20) {
    // "min. total of 20" path — gated on commitment so Attitude < 4 can never reach A.
    grade = 'A';
  } else if (allLow || total < 15) {
    grade = 'C';
  } else if (highPerformance && !highCommitment) {
    grade = 'B_PERFORMANCE';
  } else if (highCommitment && !highPerformance) {
    grade = 'B_COMMITMENT';
  } else {
    // Residual mixed (Attitude < 4, some — not all — performance params ≥ 4):
    // neither high-performance nor high-commitment ⇒ low/low bucket.
    grade = 'C';
  }

  return { total, grade, highPerformance, highCommitment };
}
