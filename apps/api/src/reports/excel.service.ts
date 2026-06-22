import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { AppraisalService, type AppraisalDrawing, type AppraisalResponse } from '../employees/appraisal.service';

// ---- palette (ARGB) ----
const INDIGO = 'FF4F46E5';
const INDIGO_50 = 'FFEEF2FF';
const SLATE_50 = 'FFF8FAFC';
const SLATE_100 = 'FFF1F5F9';
const SLATE_200 = 'FFE2E8F0';
const SLATE_700 = 'FF334155';
const WHITE = 'FFFFFFFF';
const GOOD_BG = 'FFDCFCE7', GOOD_TX = 'FF15803D';
const WARN_BG = 'FFFEF3C7', WARN_TX = 'FFB45309';
const BAD_BG = 'FFFEE2E2', BAD_TX = 'FFB91C1C';

const thin = { style: 'thin' as const, color: { argb: SLATE_200 } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const PCT_FMT = '0.0%';

const LEVEL_LABEL: Record<string, string> = {
  JUNIOR: 'Junior Detailer',
  SENIOR: 'Senior Detailer',
  JUNIOR_ARCHITECT: 'Junior Architect',
  SENIOR_ARCHITECT: 'Senior Architect',
};

/**
 * Regenerates an employee's appraisal as a neatly formatted .xlsx:
 *   1. "Appraisal Summary" — profile, headline score, monthly rollup, core values.
 *   2. "Evaluations"       — one tidy row per shop drawing (raw counts + score).
 *   3. "KRA Breakdown"     — one row per KRA line item (fully uniform).
 */
@Injectable()
export class ExcelService {
  constructor(private readonly appraisal: AppraisalService) {}

  async employeeWorkbook(employeeId: string, year: number): Promise<{ buffer: Buffer; filename: string }> {
    const data = await this.appraisal.getEmployeeAppraisal(employeeId, year);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Detailer Appraisal Tracker';
    wb.created = new Date();

    this.summarySheet(wb, data);
    this.evaluationsSheet(wb, data);
    this.kraSheet(wb, data);

    const arrayBuffer = await wb.xlsx.writeBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const safeName = data.employee.fullName.replace(/[^a-z0-9]+/gi, '-');
    return { buffer, filename: `Appraisal-${safeName}-FY${year}.xlsx` };
  }

  // ---------- shared styling helpers ----------

  private titleBand(ws: ExcelJS.Worksheet, row: number, lastCol: string, text: string) {
    ws.mergeCells(`A${row}:${lastCol}${row}`);
    const c = ws.getCell(`A${row}`);
    c.value = text;
    c.font = { bold: true, size: 16, color: { argb: WHITE } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INDIGO } };
    c.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(row).height = 30;
  }

  private subBand(ws: ExcelJS.Worksheet, row: number, lastCol: string, text: string) {
    ws.mergeCells(`A${row}:${lastCol}${row}`);
    const c = ws.getCell(`A${row}`);
    c.value = text;
    c.font = { size: 11, color: { argb: SLATE_700 } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INDIGO_50 } };
    c.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(row).height = 20;
  }

  private sectionTitle(ws: ExcelJS.Worksheet, row: number, lastCol: string, text: string) {
    ws.mergeCells(`A${row}:${lastCol}${row}`);
    const c = ws.getCell(`A${row}`);
    c.value = text.toUpperCase();
    c.font = { bold: true, size: 10, color: { argb: INDIGO } };
    c.alignment = { vertical: 'middle' };
  }

  private headerRow(ws: ExcelJS.Worksheet, rowNum: number, headers: string[]) {
    const row = ws.getRow(rowNum);
    headers.forEach((h, i) => {
      const cell = row.getCell(i + 1);
      cell.value = h;
      cell.font = { bold: true, size: 10, color: { argb: WHITE } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_700 } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = BORDER;
    });
    row.height = 26;
  }

  private labelValue(
    ws: ExcelJS.Worksheet,
    row: number,
    pairs: Array<[string, string | number, string?, (string | number)?]>,
  ) {
    for (const [l1, v1, l2, v2] of pairs) {
      const r = ws.getRow(row++);
      this.label(r.getCell(1), l1);
      this.value(r.getCell(2), v1);
      if (l2 !== undefined) {
        this.label(r.getCell(4), l2);
        this.value(r.getCell(5), v2 ?? '');
      }
      r.height = 18;
    }
    return row;
  }

  private label(cell: ExcelJS.Cell, text: string) {
    cell.value = text;
    cell.font = { bold: true, size: 10, color: { argb: SLATE_700 } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_50 } };
    cell.alignment = { vertical: 'middle' };
    cell.border = BORDER;
  }

  private value(cell: ExcelJS.Cell, v: string | number) {
    cell.value = v;
    cell.font = { size: 10 };
    cell.alignment = { vertical: 'middle' };
    cell.border = BORDER;
  }

  private paintScore(cell: ExcelJS.Cell, fraction: number | null) {
    if (fraction === null || fraction === undefined) return;
    const [bg, tx] = fraction >= 0.8 ? [GOOD_BG, GOOD_TX] : fraction >= 0.5 ? [WARN_BG, WARN_TX] : [BAD_BG, BAD_TX];
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cell.font = { ...(cell.font ?? {}), bold: true, color: { argb: tx } };
  }

  private dataCell(cell: ExcelJS.Cell, v: string | number, opts: { pct?: boolean; center?: boolean } = {}) {
    cell.value = v;
    cell.border = BORDER;
    cell.alignment = { vertical: 'middle', horizontal: opts.center ? 'center' : typeof v === 'number' ? 'right' : 'left' };
    if (opts.pct) cell.numFmt = PCT_FMT;
  }

  // ---------- Sheet 1: Summary ----------

  private summarySheet(wb: ExcelJS.Workbook, data: AppraisalResponse) {
    const ws = wb.addWorksheet('Appraisal Summary', {
      properties: { defaultRowHeight: 16 },
      views: [{ showGridLines: false }],
    });
    [26, 26, 4, 22, 20].forEach((w, i) => (ws.getColumn(i + 1).width = w));

    const e = data.employee;
    const reviewers = Array.from(
      new Set(data.months.flatMap((m) => m.periods.flatMap((p) => p.drawings.map((d) => d.qcReviewer).filter(Boolean)))),
    ).join(', ');
    const drawingCount = data.months.reduce((s, m) => s + m.periods.reduce((p, pe) => p + pe.drawings.length, 0), 0);

    this.titleBand(ws, 1, 'E', 'DETAILER PERFORMANCE APPRAISAL');
    this.subBand(ws, 2, 'E', `${e.fullName}  •  ${LEVEL_LABEL[e.detailerLevel] ?? e.detailerLevel}  •  FY ${data.year}–${data.year + 1}`);

    let row = 4;
    this.sectionTitle(ws, row++, 'E', 'Employee');
    row = this.labelValue(ws, row, [
      ['Full Name', e.fullName, 'Employee Code', e.employeeCode],
      ['Detailer Level', LEVEL_LABEL[e.detailerLevel] ?? e.detailerLevel, 'Fiscal Year', `${data.year}–${data.year + 1}`],
      ['Rubric Version', data.rubricVersionLabel, 'Evaluations Logged', drawingCount],
      ['Reviewer(s)', reviewers || '—', 'Generated', new Date().toISOString().slice(0, 10)],
    ]);

    row++;
    this.sectionTitle(ws, row++, 'E', 'Overall Appraisal Score');
    // Big headline score
    ws.mergeCells(`A${row}:B${row + 1}`);
    const scoreCell = ws.getCell(`A${row}`);
    scoreCell.value = data.yearly.total;
    scoreCell.numFmt = PCT_FMT;
    scoreCell.font = { bold: true, size: 30 };
    scoreCell.alignment = { vertical: 'middle', horizontal: 'center' };
    scoreCell.border = BORDER;
    this.paintScore(scoreCell, data.yearly.max > 0 ? data.yearly.total / data.yearly.max : null);

    this.label(ws.getCell(`D${row}`), `Out of (max)`);
    this.value(ws.getCell(`E${row}`), data.yearly.max);
    ws.getCell(`E${row}`).numFmt = PCT_FMT;
    this.label(ws.getCell(`D${row + 1}`), 'Shop Drawing Avg');
    const sa = ws.getCell(`E${row + 1}`);
    this.value(sa, data.yearly.shopAverage ?? '—');
    if (data.yearly.shopAverage !== null) sa.numFmt = PCT_FMT;
    row += 2;
    const secLabel =
      data.yearly.secondaryMetric === 'RFI_PREPARATION'
        ? 'RFI Preparation Avg'
        : data.yearly.secondaryMetric === 'ERROR_DISCUSSION'
          ? 'Error Discussion Avg'
          : 'Secondary Track';
    this.label(ws.getCell(`D${row}`), secLabel);
    const sec = ws.getCell(`E${row}`);
    this.value(sec, data.yearly.secondaryAverage ?? '—');
    if (data.yearly.secondaryAverage !== null) sec.numFmt = PCT_FMT;
    // a couple of blank label cells to keep the block tidy
    this.label(ws.getCell(`A${row}`), 'Status');
    this.value(ws.getCell(`B${row}`), drawingCount > 0 ? 'In progress' : 'No data yet');
    row += 2;

    // Monthly rollup table
    this.sectionTitle(ws, row++, 'E', 'Monthly Performance');
    const headerRowNum = row;
    this.headerRow(ws, row++, ['Month', 'Period', `Shop Drawing (of ${Math.round((data.employee.detailerLevel === 'JUNIOR' ? 0.9 : 1) * 100)}%)`, 'Secondary', 'Drawings']);
    const levelMax = data.employee.detailerLevel === 'JUNIOR' ? 0.9 : 1.0;

    let lastMonth = '';
    for (const m of data.months) {
      for (const p of m.periods) {
        const r = ws.getRow(row++);
        this.dataCell(r.getCell(1), lastMonth === m.month ? '' : m.month);
        lastMonth = m.month;
        this.dataCell(r.getCell(2), p.label);
        this.dataCell(r.getCell(3), p.shopAverage ?? '', { pct: p.shopAverage !== null, center: true });
        if (p.shopAverage !== null) this.paintScore(r.getCell(3), p.shopAverage / levelMax);
        this.dataCell(r.getCell(4), p.secondaryPercent ?? '', { pct: p.secondaryPercent !== null, center: true });
        this.dataCell(r.getCell(5), p.drawings.length || '', { center: true });
        r.height = 16;
      }
    }
    // Yearly total row
    const yr = ws.getRow(row++);
    this.dataCell(yr.getCell(1), 'YEARLY');
    yr.getCell(1).font = { bold: true };
    this.dataCell(yr.getCell(2), 'Average');
    this.dataCell(yr.getCell(3), data.yearly.shopAverage ?? '', { pct: data.yearly.shopAverage !== null, center: true });
    if (data.yearly.shopAverage !== null) this.paintScore(yr.getCell(3), data.yearly.shopAverage / levelMax);
    this.dataCell(yr.getCell(4), data.yearly.secondaryAverage ?? '', { pct: data.yearly.secondaryAverage !== null, center: true });
    this.dataCell(yr.getCell(5), '');
    yr.font = { bold: true };

    row += 2;
    // Core values (qualitative, reviewer-filled)
    this.sectionTitle(ws, row++, 'E', 'Core Values (qualitative)');
    for (const v of ['Attitude', 'Win-Win-Win', 'Ownership', 'Proactiveness', 'Integrity']) {
      const r = ws.getRow(row++);
      this.label(r.getCell(1), v);
      this.value(r.getCell(2), '');
      r.height = 16;
    }

    ws.views = [{ showGridLines: false, state: 'frozen', ySplit: headerRowNum }];
  }

  // ---------- Sheet 2: Evaluations (flat) ----------

  private collectCountMetrics(data: AppraisalResponse): Array<{ metric: string; name: string }> {
    const seen = new Map<string, string>();
    for (const m of data.months)
      for (const p of m.periods)
        for (const d of p.drawings)
          for (const li of d.lineItems) if (li.metric !== 'TIMELINE' && !seen.has(li.metric)) seen.set(li.metric, li.displayName);
    return Array.from(seen, ([metric, name]) => ({ metric, name }));
  }

  private evaluationsSheet(wb: ExcelJS.Workbook, data: AppraisalResponse) {
    const ws = wb.addWorksheet('Evaluations', { views: [{ state: 'frozen', xSplit: 4, ySplit: 2 }] });
    const countMetrics = this.collectCountMetrics(data);

    const baseHeaders = ['Month', 'Period', 'Project', 'Shop Drawing', 'Rev', 'QC', 'Date', 'Est (min)', 'Detail (min)', 'Delay (min)'];
    const headers = [...baseHeaders, ...countMetrics.map((c) => c.name), 'Score'];
    const widths = [10, 12, 14, 30, 7, 6, 12, 10, 11, 11, ...countMetrics.map(() => 12), 11];
    widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));

    this.titleBand(ws, 1, this.colLetter(headers.length), `Evaluations — ${data.employee.fullName} (FY ${data.year}–${data.year + 1})`);
    this.headerRow(ws, 2, headers);

    let row = 3;
    let lastMonth = '';
    for (const m of data.months) {
      for (const p of m.periods) {
        for (const d of p.drawings) {
          const r = ws.getRow(row++);
          const delay = Math.max(0, d.detailingMinutes - d.estimateMinutes);
          this.dataCell(r.getCell(1), lastMonth === m.month ? '' : m.month);
          lastMonth = m.month;
          this.dataCell(r.getCell(2), p.label);
          this.dataCell(r.getCell(3), d.projectName);
          this.dataCell(r.getCell(4), d.shopName);
          this.dataCell(r.getCell(5), d.revision ?? '', { center: true });
          this.dataCell(r.getCell(6), d.qcReviewer ?? '', { center: true });
          this.dataCell(r.getCell(7), d.drawingDate ?? '', { center: true });
          this.dataCell(r.getCell(8), d.estimateMinutes, { center: true });
          this.dataCell(r.getCell(9), d.detailingMinutes, { center: true });
          this.dataCell(r.getCell(10), delay, { center: true });
          countMetrics.forEach((cm, i) => {
            const li = d.lineItems.find((x) => x.metric === cm.metric);
            this.dataCell(r.getCell(11 + i), li ? li.rawValue : '', { center: true });
          });
          const scoreCell = r.getCell(11 + countMetrics.length);
          this.dataCell(scoreCell, d.computedScore, { pct: true, center: true });
          this.paintScore(scoreCell, d.maxScore > 0 ? d.computedScore / d.maxScore : null);
          r.height = 16;
        }
      }
    }
    if (row === 3) ws.getCell('A3').value = 'No evaluations logged for this fiscal year.';
  }

  // ---------- Sheet 3: KRA breakdown ----------

  private kraSheet(wb: ExcelJS.Workbook, data: AppraisalResponse) {
    const ws = wb.addWorksheet('KRA Breakdown', { views: [{ state: 'frozen', ySplit: 2 }] });
    const headers = ['Month', 'Period', 'Project', 'Shop Drawing', 'KRA', 'Raw Value', 'Weightage', 'Band %', 'Weighted %'];
    [10, 12, 14, 28, 18, 11, 11, 11, 12].forEach((w, i) => (ws.getColumn(i + 1).width = w));

    this.titleBand(ws, 1, 'I', `KRA Breakdown — ${data.employee.fullName} (FY ${data.year}–${data.year + 1})`);
    this.headerRow(ws, 2, headers);

    let row = 3;
    const allDrawings: Array<{ month: string; period: string; d: AppraisalDrawing }> = [];
    for (const m of data.months) for (const p of m.periods) for (const d of p.drawings) allDrawings.push({ month: m.month, period: p.label, d });

    let lastKey = '';
    for (const { month, period, d } of allDrawings) {
      d.lineItems.forEach((li, i) => {
        const r = ws.getRow(row++);
        const key = `${month}|${period}|${d.shopName}`;
        this.dataCell(r.getCell(1), i === 0 && lastKey !== key ? month : '');
        this.dataCell(r.getCell(2), i === 0 ? period : '');
        this.dataCell(r.getCell(3), i === 0 ? d.projectName : '');
        this.dataCell(r.getCell(4), i === 0 ? d.shopName : '');
        lastKey = key;
        this.dataCell(r.getCell(5), li.displayName);
        this.dataCell(r.getCell(6), li.metric === 'TIMELINE' ? `${li.rawValue} min` : li.rawValue, { center: true });
        this.dataCell(r.getCell(7), li.weightage, { pct: true, center: true });
        this.dataCell(r.getCell(8), li.bandPercent, { pct: true, center: true });
        this.paintScore(r.getCell(8), li.bandPercent);
        this.dataCell(r.getCell(9), li.weightedPercent, { pct: true, center: true });
        r.height = 16;
      });
      // drawing subtotal
      const sub = ws.getRow(row++);
      this.dataCell(sub.getCell(4), 'Drawing Total');
      sub.getCell(4).font = { bold: true };
      this.dataCell(sub.getCell(8), '');
      const tot = sub.getCell(9);
      this.dataCell(tot, d.computedScore, { pct: true, center: true });
      tot.font = { bold: true };
      this.paintScore(tot, d.maxScore > 0 ? d.computedScore / d.maxScore : null);
    }
    if (row === 3) ws.getCell('A3').value = 'No evaluations logged for this fiscal year.';
  }

  private colLetter(n: number): string {
    let s = '';
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
}
