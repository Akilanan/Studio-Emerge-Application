import { describe, expect, it } from 'vitest';
import {
  bandPercent,
  computeAppraisal,
  computeDrawingScore,
  maxDrawingScore,
  meanIgnoringBlanks,
  round,
  scoreBand,
  timelineDelayMinutes,
} from './engine.js';
import { DEFAULT_RUBRIC } from './rubric.js';
import type { DetailerLevel, DrawingInput, PeriodRollupInput, RubricSnapshot } from './types.js';

const R = DEFAULT_RUBRIC;

describe('bandPercent — table A (QC1 / Presentation)', () => {
  const cases: Array<[number, number]> = [
    [0, 1.0],
    [1, 0.8],
    [5, 0.8],
    [6, 0.6],
    [10, 0.6],
    [11, 0.4],
    [15, 0.4],
    [16, 0.2],
    [20, 0.2],
    [21, 0.0],
    [999, 0.0],
  ];
  it.each(cases)('QC1 count %i -> %f', (count, expected) => {
    expect(bandPercent('QC1', count, R)).toBe(expected);
    expect(bandPercent('PRESENTATION', count, R)).toBe(expected);
  });
});

describe('bandPercent — table C (QC2 / External Error / RFI not captured)', () => {
  const cases: Array<[number, number]> = [
    [0, 1.0],
    [1, 0.5],
    [2, 0.5],
    [3, 0.0],
    [50, 0.0],
  ];
  it.each(cases)('count %i -> %f', (count, expected) => {
    expect(bandPercent('QC2', count, R)).toBe(expected);
    expect(bandPercent('EXTERNAL_ERROR', count, R)).toBe(expected);
    expect(bandPercent('RFI_NOT_CAPTURED', count, R)).toBe(expected);
  });
});

describe('bandPercent — table B (RFI Preparation)', () => {
  const cases: Array<[number, number]> = [
    [0, 1.0],
    [1, 0.8],
    [2, 0.8],
    [3, 0.6],
    [4, 0.6],
    [5, 0.4],
    [6, 0.4],
    [7, 0.2],
    [8, 0.2],
    [9, 0.0],
    [100, 0.0],
  ];
  it.each(cases)('RFI prep count %i -> %f', (count, expected) => {
    expect(bandPercent('RFI_PREPARATION', count, R)).toBe(expected);
  });
});

describe('bandPercent — table D (Timeline, minutes delayed)', () => {
  const cases: Array<[number, number]> = [
    [0, 1.0],
    [1, 0.8],
    [120, 0.8], // exactly 2h
    [121, 0.6], // 2h01m
    [240, 0.6], // 4h
    [241, 0.4], // 4h01m
    [360, 0.4], // 6h
    [361, 0.2], // 6h01m
    [480, 0.2], // 8h
    [481, 0.0], // 8h01m
    [10000, 0.0],
  ];
  it.each(cases)('minutes %i -> %f', (minutes, expected) => {
    expect(bandPercent('TIMELINE', minutes, R)).toBe(expected);
  });
});

describe('bandPercent — table E (Error Discussion)', () => {
  it('0 discussions -> 0%, >=1 -> 100%', () => {
    expect(bandPercent('ERROR_DISCUSSION', 0, R)).toBe(0.0);
    expect(bandPercent('ERROR_DISCUSSION', 1, R)).toBe(1.0);
    expect(bandPercent('ERROR_DISCUSSION', 5, R)).toBe(1.0);
  });
});

describe('timelineDelayMinutes — floored at zero', () => {
  it('detailing faster than estimate -> 0', () => {
    expect(timelineDelayMinutes(150, 135)).toBe(0); // 2.5h est, 2.25h actual
  });
  it('detailing slower than estimate -> positive', () => {
    expect(timelineDelayMinutes(120, 255)).toBe(135); // 2h15m delayed
  });
  it('equal -> 0', () => {
    expect(timelineDelayMinutes(85, 85)).toBe(0);
  });
});

describe('computeDrawingScore — Junior (verified Vasuki 2026 fixtures)', () => {
  function junior(qc1: number, qc2: number, pres: number, estMin: number, detMin: number): DrawingInput {
    return {
      level: 'JUNIOR',
      counts: { QC1: qc1, QC2: qc2, PRESENTATION: pres },
      estimateMinutes: estMin,
      detailingMinutes: detMin,
    };
  }

  it('max score is 0.90', () => {
    expect(maxDrawingScore('JUNIOR', R)).toBe(0.9);
  });

  it('perfect drawing -> 0.90', () => {
    expect(computeDrawingScore(junior(0, 0, 0, 100, 100), R).total).toBe(0.9);
  });

  // QC1=15(40%)→0.22, QC2=4(0%)→0, Pres=49(0%)→0, Timeline on-time(100%)→0.10  ⇒ 0.32
  it('Glen Top-of-Mat Seg1 (15/4/49, on-time) -> 0.32', () => {
    expect(computeDrawingScore(junior(15, 4, 49, 60, 60), R).total).toBe(0.32);
  });

  // QC1=15(40%)→0.22, QC2=3(0%)→0, Pres=18(20%)→0.01, Timeline(100%)→0.10  ⇒ 0.33
  it('Glen Bottom-of-Mat Seg1 (15/3/18, on-time) -> 0.33', () => {
    expect(computeDrawingScore(junior(15, 3, 18, 60, 60), R).total).toBe(0.33);
  });

  // QC1=13(40%)→0.22, QC2=0(100%)→0.20, Pres=15(40%)→0.02, Timeline(100%)→0.10  ⇒ 0.54
  it('Top-of-Mat Seg8 (13/0/15, on-time) -> 0.54', () => {
    expect(computeDrawingScore(junior(13, 0, 15, 60, 60), R).total).toBe(0.54);
  });

  // QC1=9(60%)→0.33, QC2=0(100%)→0.20, Pres=15(40%)→0.02, Timeline(100%)→0.10  ⇒ 0.65
  it('Bottom-of-Mat Seg8 (9/0/15, on-time) -> 0.65', () => {
    expect(computeDrawingScore(junior(9, 0, 15, 60, 60), R).total).toBe(0.65);
  });

  it('line items expose band & weighted percentages', () => {
    const d = computeDrawingScore(junior(9, 0, 15, 60, 60), R);
    const qc1 = d.lineItems.find((l) => l.metric === 'QC1')!;
    expect(qc1.bandPercent).toBe(0.6);
    expect(qc1.weightage).toBe(0.55);
    expect(qc1.weightedPercent).toBe(0.33);
  });
});

describe('computeDrawingScore — Senior', () => {
  function senior(ext: number, rfi: number, estMin: number, detMin: number): DrawingInput {
    return {
      level: 'SENIOR',
      counts: { EXTERNAL_ERROR: ext, RFI_NOT_CAPTURED: rfi },
      estimateMinutes: estMin,
      detailingMinutes: detMin,
    };
  }

  it('max score is 1.00', () => {
    expect(maxDrawingScore('SENIOR', R)).toBe(1.0);
  });

  it('all-zero, on-time -> 1.00', () => {
    expect(computeDrawingScore(senior(0, 0, 120, 90), R).total).toBe(1.0);
  });

  // Ext=1(50%)→0.225, RFI=2(50%)→0.225, Timeline 3h late(60%)→0.06 ⇒ 0.51
  it('ext=1, rfi=2, 3h late -> 0.51', () => {
    const d = computeDrawingScore(senior(1, 2, 60, 240), R);
    expect(d.total).toBe(round(0.45 * 0.5 + 0.45 * 0.5 + 0.1 * 0.6));
    expect(d.total).toBe(0.51);
  });
});

describe('computeDrawingScore — Architect (verified vs Architecture workbook)', () => {
  function arch(level: DetailerLevel, qc1: number, qc2: number, pres: number, estMin: number, detMin: number): DrawingInput {
    return { level, counts: { QC1: qc1, ARCH_QC2: qc2, ARCH_PRESENTATION: pres }, estimateMinutes: estMin, detailingMinutes: detMin };
  }
  it('max score is 1.00 for both architect levels', () => {
    expect(maxDrawingScore('JUNIOR_ARCHITECT', R)).toBe(1.0);
    expect(maxDrawingScore('SENIOR_ARCHITECT', R)).toBe(1.0);
  });
  it('perfect drawing -> 1.00', () => {
    expect(computeDrawingScore(arch('JUNIOR_ARCHITECT', 0, 0, 0, 100, 100), R).total).toBe(1.0);
  });
  // QC1=5(80%)×0.4=0.32, QC2=1(0%)=0, Pres=4(0%)=0, Timeline 4h late(60%)×0.4=0.24 ⇒ 0.56
  it('Vikasini drawing 1 (qc1=5, qc2=1, pres=4, 4h late) -> 0.56', () => {
    expect(computeDrawingScore(arch('JUNIOR_ARCHITECT', 5, 1, 4, 0, 240), R).total).toBe(0.56);
  });
  // QC1=5(80%)×0.4=0.32, QC2=0(100%)×0.1=0.10, Pres=2(0%)=0, Timeline 2h late(80%)×0.4=0.32 ⇒ 0.74
  it('Vikasini drawing 2 (qc1=5, qc2=0, pres=2, 2h late) -> 0.74', () => {
    expect(computeDrawingScore(arch('SENIOR_ARCHITECT', 5, 0, 2, 0, 120), R).total).toBe(0.74);
  });
  it('ARCH_QC2 / ARCH_PRESENTATION are zero-or-bust', () => {
    expect(bandPercent('ARCH_QC2', 0, R)).toBe(1.0);
    expect(bandPercent('ARCH_QC2', 1, R)).toBe(0.0);
    expect(bandPercent('ARCH_PRESENTATION', 0, R)).toBe(1.0);
    expect(bandPercent('ARCH_PRESENTATION', 3, R)).toBe(0.0);
  });
  it('architect yearly = plain shop average, out of 100%', () => {
    const a = computeAppraisal('JUNIOR_ARCHITECT', [{ periodIndex: 24, drawingTotals: [0.56, 0.74] }], R);
    expect(a.yearlyShopAverage).toBe(0.65);
    expect(a.yearlyTotal).toBe(0.65);
    expect(a.yearlyMax).toBe(1.0);
  });
});

describe('rollup — Junior yearly (Vasuki 2026: 0.68)', () => {
  it('period averages then yearly shop average', () => {
    // Period 1: two perfect drawings -> 0.90
    // Period 2: 0.32, 0.33, 0.54, 0.65 -> mean 0.46
    const periods: PeriodRollupInput[] = [
      { periodIndex: 1, drawingTotals: [0.9, 0.9] },
      { periodIndex: 2, drawingTotals: [0.32, 0.33, 0.54, 0.65] },
    ];
    const a = computeAppraisal('JUNIOR', periods, R);
    expect(a.periods[0]!.shopAverage).toBe(0.9);
    expect(a.periods[1]!.shopAverage).toBe(0.46);
    expect(a.yearlyShopAverage).toBe(0.68);
    expect(a.yearlySecondaryAverage).toBeNull();
    expect(a.yearlyTotal).toBe(0.68); // no RFI logged
    expect(a.yearlyMax).toBe(1.0);
  });

  it('adds RFI preparation as +(avg × 0.10)', () => {
    const periods: PeriodRollupInput[] = [
      { periodIndex: 1, drawingTotals: [0.9, 0.9], secondaryCount: 0 }, // RFI 0 -> 100%
      { periodIndex: 2, drawingTotals: [0.32, 0.33, 0.54, 0.65], secondaryCount: 3 }, // RFI 3 -> 60%
    ];
    const a = computeAppraisal('JUNIOR', periods, R);
    expect(a.yearlyShopAverage).toBe(0.68);
    expect(a.yearlySecondaryAverage).toBe(0.8); // mean(1.0, 0.6)
    expect(a.yearlyTotal).toBe(round(0.68 + 0.8 * 0.1)); // 0.76
    expect(a.yearlyTotal).toBe(0.76);
  });
});

describe('rollup — Senior yearly (Tinesh 2026: 0.89454)', () => {
  it('shop×0.8 + ed×0.1', () => {
    // Use shopAverage 0.99318 directly via a single-drawing period set that yields it is awkward;
    // instead validate the formula with a representative shop avg and ED.
    const periods: PeriodRollupInput[] = [
      { periodIndex: 1, drawingTotals: [0.9795454545], secondaryCount: 1 },
      { periodIndex: 2, drawingTotals: [1.0], secondaryCount: null },
    ];
    const a = computeAppraisal('SENIOR', periods, R);
    expect(a.yearlyShopAverage).toBe(round((0.9795454545 + 1.0) / 2)); // 0.989773
    expect(a.yearlySecondaryAverage).toBe(1.0);
    expect(a.yearlyMax).toBe(0.9);
    // yearlyTotal = shopAvg×0.8 + 1.0×0.1
    expect(a.yearlyTotal).toBe(round(a.yearlyShopAverage! * 0.8 + 1.0 * 0.1));
  });

  it('exact workbook R1 value: shopAvg 0.9931818182, ED 1.0 -> 0.894545', () => {
    const periods: PeriodRollupInput[] = [{ periodIndex: 1, drawingTotals: [0.9931818182], secondaryCount: 2 }];
    const a = computeAppraisal('SENIOR', periods, R);
    expect(a.yearlyTotal).toBe(round(0.9931818182 * 0.8 + 1.0 * 0.1)); // ~0.894545
  });
});

describe('meanIgnoringBlanks (Excel AVERAGE semantics)', () => {
  it('skips null/undefined', () => {
    expect(meanIgnoringBlanks([0.9, null, 0.5, undefined])).toBe(0.7);
  });
  it('all blank -> null', () => {
    expect(meanIgnoringBlanks([null, undefined])).toBeNull();
  });
});

describe('scoreBand semantics', () => {
  it('green >=0.8, amber 0.5..0.79, red <0.5', () => {
    expect(scoreBand(0.8)).toBe('GOOD');
    expect(scoreBand(0.79)).toBe('WARN');
    expect(scoreBand(0.5)).toBe('WARN');
    expect(scoreBand(0.49)).toBe('BAD');
  });
});

describe('malformed rubric surfaces loudly', () => {
  it('throws when a metric has no bands', () => {
    const broken = { ...R, bands: R.bands.filter((b) => b.metric !== 'QC1') };
    expect(() => bandPercent('QC1', 0, broken)).toThrow(/No rubric bands/);
  });
});

describe('custom metrics are data-driven (regression: BUG 1 & BUG 2)', () => {
  // BUG 1 — a weighted custom COUNT metric must actually affect the drawing score when its count varies.
  it('custom COUNT metric QC3 (weight 0.2) changes the score for count 5 vs 0', () => {
    // Snapshot: a JUNIOR level with QC1 (0.55) + custom QC3 (0.2). QC3 uses table-C bands
    // (0 → 100%, 1-2 → 50%, 3+ → 0%) and is declared a COUNT metric on the snapshot.
    const snapshot: RubricSnapshot = {
      versionLabel: 'custom-qc3',
      bands: [
        ...R.bands.filter((b) => b.metric === 'QC1'),
        { metric: 'QC3', minValue: 0, maxValue: 0, scorePercent: 1.0 },
        { metric: 'QC3', minValue: 1, maxValue: 2, scorePercent: 0.5 },
        { metric: 'QC3', minValue: 3, maxValue: null, scorePercent: 0.0 },
      ],
      weights: [
        { level: 'JUNIOR', metric: 'QC1', weightage: 0.55 },
        { level: 'JUNIOR', metric: 'QC3', weightage: 0.2, inputType: 'COUNT' },
      ],
      formulas: R.formulas,
      metricInputTypes: { QC1: 'COUNT', QC3: 'COUNT' },
    };

    const base: Omit<DrawingInput, 'counts'> = {
      level: 'JUNIOR',
      estimateMinutes: 60,
      detailingMinutes: 60,
    };

    const withZero = computeDrawingScore({ ...base, counts: { QC1: 0, QC3: 0 } }, snapshot);
    const withFive = computeDrawingScore({ ...base, counts: { QC1: 0, QC3: 5 } }, snapshot);

    // QC3=0 → band 100% → 0.2 weighted; QC3=5 → band 0% → 0 weighted. The score MUST move.
    expect(withZero.total).not.toBe(withFive.total);
    const zeroQc3 = withZero.lineItems.find((l) => l.metric === 'QC3')!;
    const fiveQc3 = withFive.lineItems.find((l) => l.metric === 'QC3')!;
    expect(zeroQc3.rawValue).toBe(0);
    expect(zeroQc3.bandPercent).toBe(1.0);
    expect(zeroQc3.weightedPercent).toBe(0.2);
    expect(fiveQc3.rawValue).toBe(5); // the count actually reached the engine
    expect(fiveQc3.bandPercent).toBe(0.0);
    expect(fiveQc3.weightedPercent).toBe(0.0);
    expect(round(withZero.total - withFive.total)).toBe(0.2);
  });

  // BUG 2 — a custom HOURS metric must route through the minutes-delayed path, not be scored as a COUNT.
  it('custom HOURS metric uses minutes-delayed comparison, not the raw count', () => {
    // CUSTOM_TIMELINE reuses the TIMELINE minute bands but under a brand-new key the static
    // METRIC_INPUT_TYPES map does NOT know about. Only the snapshot tells the engine it's HOURS.
    const snapshot: RubricSnapshot = {
      versionLabel: 'custom-hours',
      bands: R.bands
        .filter((b) => b.metric === 'TIMELINE')
        .map((b) => ({ ...b, metric: 'CUSTOM_TIMELINE' })),
      weights: [{ level: 'JUNIOR', metric: 'CUSTOM_TIMELINE', weightage: 1.0, inputType: 'HOURS' }],
      formulas: R.formulas,
      metricInputTypes: { CUSTOM_TIMELINE: 'HOURS' },
    };

    // 135 minutes late (est 60, det 195) → table-D 121-240 band → 60%. If it were scored as COUNT,
    // counts['CUSTOM_TIMELINE'] is undefined → 0 → 100%, which would be wrong.
    const scored = computeDrawingScore(
      { level: 'JUNIOR', counts: {}, estimateMinutes: 60, detailingMinutes: 195 },
      snapshot,
    );
    const li = scored.lineItems.find((l) => l.metric === 'CUSTOM_TIMELINE')!;
    expect(li.rawValue).toBe(135); // minutes delayed, NOT a count of 0
    expect(li.bandPercent).toBe(0.6);
    expect(scored.total).toBe(0.6);

    // On-time → 0 minutes delayed → 100%, distinct from the late case above.
    const onTime = computeDrawingScore(
      { level: 'JUNIOR', counts: {}, estimateMinutes: 60, detailingMinutes: 60 },
      snapshot,
    );
    expect(onTime.lineItems.find((l) => l.metric === 'CUSTOM_TIMELINE')!.rawValue).toBe(0);
    expect(onTime.total).toBe(1.0);
  });

  // BUG 2 — a weight WITHOUT its own inputType still resolves HOURS via the snapshot's metricInputTypes.
  it('falls back to snapshot.metricInputTypes when the weight has no inputType', () => {
    const snapshot: RubricSnapshot = {
      versionLabel: 'custom-hours-map-only',
      bands: R.bands
        .filter((b) => b.metric === 'TIMELINE')
        .map((b) => ({ ...b, metric: 'CUSTOM_TIMELINE' })),
      weights: [{ level: 'JUNIOR', metric: 'CUSTOM_TIMELINE', weightage: 1.0 }], // no inputType here
      formulas: R.formulas,
      metricInputTypes: { CUSTOM_TIMELINE: 'HOURS' },
    };
    const scored = computeDrawingScore(
      { level: 'JUNIOR', counts: {}, estimateMinutes: 60, detailingMinutes: 195 },
      snapshot,
    );
    expect(scored.lineItems.find((l) => l.metric === 'CUSTOM_TIMELINE')!.rawValue).toBe(135);
    expect(scored.total).toBe(0.6);
  });
});
