import { Injectable, NotFoundException } from '@nestjs/common';
import { DetailerLevel, Prisma } from '@prisma/client';
import { METRIC_DISPLAY_NAMES, type PeriodRollupInput } from '@detailer/scoring';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import { buildPeriod, monthFullNameForPeriod, PERIODS_PER_YEAR } from '../periods/periods.util';

function num(v: Prisma.Decimal | number | null | undefined, fallback = 0): number {
  if (v === null || v === undefined) return fallback;
  return typeof v === 'number' ? v : Number(v);
}

export interface AppraisalLineItem {
  metric: string;
  displayName: string;
  rawValue: number;
  weightage: number;
  bandPercent: number;
  weightedPercent: number;
}

export interface AppraisalDrawing {
  id: string;
  projectId: string;
  projectName: string;
  shopName: string;
  revision: string | null;
  qcReviewer: string | null;
  drawingDate: string | null;
  estimateMinutes: number;
  detailingMinutes: number;
  computedScore: number;
  maxScore: number;
  rubricVersionLabel: string;
  lineItems: AppraisalLineItem[];
}

export interface AppraisalPeriodSummary {
  periodId: string | null;
  periodIndex: number;
  label: string;
  shopAverage: number | null;
  secondaryPercent: number | null;
  secondaryCount: number | null;
  drawings: AppraisalDrawing[];
}

export interface AppraisalMonth {
  month: string;
  periods: AppraisalPeriodSummary[];
}

export interface AppraisalResponse {
  employee: {
    id: string;
    fullName: string;
    employeeCode: string;
    detailerLevel: DetailerLevel;
  };
  year: number;
  rubricVersionLabel: string;
  yearly: {
    total: number;
    max: number;
    shopAverage: number | null;
    secondaryAverage: number | null;
    secondaryMetric: string | null;
  };
  months: AppraisalMonth[];
}

@Injectable()
export class AppraisalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoring: ScoringService,
  ) {}

  async getEmployeeAppraisal(employeeId: string, year: number): Promise<AppraisalResponse> {
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new NotFoundException(`Employee ${employeeId} not found.`);

    const { snapshot, versionLabel } = await this.scoring.getActiveRubric();
    const formula = snapshot.formulas.find((f) => f.level === employee.detailerLevel);
    const secondaryMetric = formula?.secondaryMetric ?? null;

    const periods = await this.prisma.appraisalPeriod.findMany({
      where: { employeeId, year },
      include: {
        evaluations: {
          where: { deletedAt: null },
          include: {
            project: true,
            rubricVersion: true,
            scores: { include: { metric: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        secondaryEntries: { include: { metric: true } },
      },
    });

    // Build period summaries keyed by index, plus rollup inputs.
    const byIndex = new Map<number, AppraisalPeriodSummary>();
    const rollupInputs: PeriodRollupInput[] = [];

    for (const period of periods) {
      const drawings: AppraisalDrawing[] = period.evaluations.map((ev) => ({
        id: ev.id,
        projectId: ev.projectId,
        projectName: ev.project.name,
        shopName: ev.shopName,
        revision: ev.revision,
        qcReviewer: ev.qcReviewer,
        drawingDate: ev.drawingDate ? ev.drawingDate.toISOString().slice(0, 10) : null,
        estimateMinutes: ev.estimateMinutes,
        detailingMinutes: ev.detailingMinutes,
        computedScore: num(ev.computedScore),
        maxScore: num(ev.maxScore),
        rubricVersionLabel: ev.rubricVersion.versionLabel,
        lineItems: ev.scores.map((s) => ({
          metric: s.metric.key,
          displayName: METRIC_DISPLAY_NAMES[s.metric.key] ?? s.metric.displayName,
          rawValue: num(s.rawValue),
          weightage: num(s.weightage),
          bandPercent: num(s.bandPercent),
          weightedPercent: num(s.weightedPercent),
        })),
      }));

      const secondaryEntry = secondaryMetric
        ? period.secondaryEntries.find((e) => e.metric.key === secondaryMetric)
        : undefined;
      const secondaryCount = secondaryEntry ? num(secondaryEntry.rawValue) : null;

      const drawingTotals = drawings.map((d) => d.computedScore);
      rollupInputs.push({
        periodIndex: period.periodIndex,
        drawingTotals,
        secondaryCount,
      });

      byIndex.set(period.periodIndex, {
        periodId: period.id,
        periodIndex: period.periodIndex,
        label: period.label,
        shopAverage: null, // filled from rollup below
        secondaryPercent: null,
        secondaryCount,
        drawings,
      });
    }

    const rollup = this.scoring.computeAppraisal(employee.detailerLevel, rollupInputs, snapshot);
    for (const pr of rollup.periods) {
      const summary = byIndex.get(pr.periodIndex);
      if (summary) {
        summary.shopAverage = pr.shopAverage;
        summary.secondaryPercent = pr.secondaryPercent;
      }
    }

    // Assemble all 24 periods (including empty), grouped by month.
    const months: AppraisalMonth[] = [];
    let currentMonth: AppraisalMonth | null = null;
    for (let idx = 1; idx <= PERIODS_PER_YEAR; idx++) {
      const monthName = monthFullNameForPeriod(idx);
      if (!currentMonth || currentMonth.month !== monthName) {
        currentMonth = { month: monthName, periods: [] };
        months.push(currentMonth);
      }
      const existing = byIndex.get(idx);
      if (existing) {
        currentMonth.periods.push(existing);
      } else {
        const built = buildPeriod(year, idx);
        currentMonth.periods.push({
          periodId: null,
          periodIndex: idx,
          label: built.label,
          shopAverage: null,
          secondaryPercent: null,
          secondaryCount: null,
          drawings: [],
        });
      }
    }

    return {
      employee: {
        id: employee.id,
        fullName: employee.fullName,
        employeeCode: employee.employeeCode,
        detailerLevel: employee.detailerLevel,
      },
      year,
      rubricVersionLabel: versionLabel,
      yearly: {
        total: rollup.yearlyTotal,
        max: rollup.yearlyMax,
        shopAverage: rollup.yearlyShopAverage,
        secondaryAverage: rollup.yearlySecondaryAverage,
        secondaryMetric,
      },
      months,
    };
  }
}
