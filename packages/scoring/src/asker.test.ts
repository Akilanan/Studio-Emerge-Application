import { describe, expect, it } from 'vitest';
import { averageSubCriteria, gradeAsker, type AskerGrade, type AskerScores } from './asker.js';

const scores = (attitude: number, skills: number, knowledge: number, execution: number, results: number): AskerScores => ({
  attitude,
  skills,
  knowledge,
  execution,
  results,
});

describe('gradeAsker — ground-truth samples from the filled ASKER sheet', () => {
  it('Sunil (3,4,4,4,4) total 19 → B Performance', () => {
    const r = gradeAsker(scores(3, 4, 4, 4, 4));
    expect(r.total).toBe(19);
    expect(r.grade).toBe<AskerGrade>('B_PERFORMANCE');
  });

  it('Riya (4,4,4,4,4) total 20 → A', () => {
    const r = gradeAsker(scores(4, 4, 4, 4, 4));
    expect(r.total).toBe(20);
    expect(r.grade).toBe<AskerGrade>('A');
  });
});

describe('gradeAsker — verified edge vectors (commitment-gated total)', () => {
  // [attitude, skills, knowledge, execution, results] → expected grade
  const cases: Array<[number, number, number, number, number, AskerGrade]> = [
    [5, 5, 5, 5, 5, 'A'], // top-right quadrant
    [3, 5, 5, 5, 5, 'B_PERFORMANCE'], // high perf, low commitment — NOT A despite total 23
    [1, 5, 5, 5, 5, 'B_PERFORMANCE'], // attitude 1 must never reach A
    [5, 5, 5, 5, 3, 'A'], // committed + total 23 → A via the gated total path
    [4, 4, 4, 4, 2, 'B_COMMITMENT'], // committed, a performance gap
    [4, 3, 3, 3, 3, 'B_COMMITMENT'], // committed, all performance low
    [3, 3, 3, 3, 3, 'C'], // all < 4 → low/low
    [2, 2, 2, 2, 2, 'C'],
    [5, 5, 1, 1, 1, 'C'], // total 13 < 15 floors to C even with high attitude
    [3, 4, 3, 4, 3, 'C'], // residual mixed (attitude < 4, partial perf)
  ];
  it.each(cases)('[%d,%d,%d,%d,%d] → %s', (a, s, k, e, r, expected) => {
    expect(gradeAsker(scores(a, s, k, e, r)).grade).toBe(expected);
  });
});

describe('averageSubCriteria — "Overall Rating" rounds the mean to the nearest integer', () => {
  const cases: Array<[number[], number]> = [
    [[4, 3, 3], 3], // Sunil Attitude: 3.33 → 3
    [[4.5, 3.5], 4], // Sunil Skills: 4.0 → 4
    [[4.5, 4], 4], // Sunil Knowledge: 4.25 → 4
    [[4, 4, 4.5], 4], // Riya Attitude: 4.17 → 4
    [[], 0], // not rated
    [[1, 1], 1], // clamps to ≥ 1
  ];
  it.each(cases)('avg(%j) = %d', (subs, expected) => {
    expect(averageSubCriteria(subs)).toBe(expected);
  });
});
