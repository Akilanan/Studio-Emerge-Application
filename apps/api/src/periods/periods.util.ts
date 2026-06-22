/**
 * Fiscal-year period math. The business runs April → March with two 15-day periods per month, so a fiscal
 * year has 24 periods (periodIndex 1..24): index 1 = Apr 01–15, 2 = Apr 16–30, … 23 = Mar 01–15, 24 = Mar 16–31.
 *
 * `year` is the fiscal-year start: year 2026 spans Apr 2026 → Mar 2027.
 */

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const PERIODS_PER_YEAR = 24;

export interface BuiltPeriod {
  periodIndex: number;
  /** Calendar month, 1-based (4 = April). */
  calendarMonth: number;
  /** Calendar year for this period (rolls to year+1 for Jan–Mar). */
  calendarYear: number;
  label: string;
  startDate: Date;
  endDate: Date;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function lastDayOfMonth(calendarYear: number, calendarMonth1Based: number): number {
  return new Date(Date.UTC(calendarYear, calendarMonth1Based, 0)).getUTCDate();
}

/** Build the canonical label/dates for one fiscal period. Throws if periodIndex is out of range. */
export function buildPeriod(year: number, periodIndex: number): BuiltPeriod {
  if (!Number.isInteger(periodIndex) || periodIndex < 1 || periodIndex > PERIODS_PER_YEAR) {
    throw new Error(`periodIndex must be an integer 1..${PERIODS_PER_YEAR}, got ${periodIndex}`);
  }
  const monthOffset = Math.floor((periodIndex - 1) / 2); // 0..11 from April
  const isSecondHalf = (periodIndex - 1) % 2 === 1;

  const monthFromMarch = 3 + monthOffset; // April => 3
  const calendarMonth = (monthFromMarch % 12) + 1; // 1-based
  const calendarYear = monthFromMarch >= 12 ? year + 1 : year;

  const startDay = isSecondHalf ? 16 : 1;
  const endDay = isSecondHalf ? lastDayOfMonth(calendarYear, calendarMonth) : 15;

  const startDate = new Date(Date.UTC(calendarYear, calendarMonth - 1, startDay));
  const endDate = new Date(Date.UTC(calendarYear, calendarMonth - 1, endDay));

  const abbr = MONTH_ABBR[calendarMonth - 1];
  const label = `${abbr} ${pad(startDay)} – ${abbr} ${pad(endDay)}`;

  return { periodIndex, calendarMonth, calendarYear, label, startDate, endDate };
}

/** All 24 periods for a fiscal year. */
export function buildYearPeriods(year: number): BuiltPeriod[] {
  return Array.from({ length: PERIODS_PER_YEAR }, (_, i) => buildPeriod(year, i + 1));
}

/** The fiscal month abbreviation for a period index (for grouping in the UI). */
export function monthNameForPeriod(periodIndex: number): string {
  const monthOffset = Math.floor((periodIndex - 1) / 2);
  const calendarMonth = ((3 + monthOffset) % 12) + 1;
  return MONTH_ABBR[calendarMonth - 1]!;
}

/** The full fiscal month name for a period index. */
export function monthFullNameForPeriod(periodIndex: number): string {
  const monthOffset = Math.floor((periodIndex - 1) / 2);
  const calendarMonth = ((3 + monthOffset) % 12) + 1;
  return MONTH_FULL[calendarMonth - 1]!;
}
