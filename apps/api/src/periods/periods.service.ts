import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { meanIgnoringBlanks, METRIC_DISPLAY_NAMES } from '@detailer/scoring';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import { buildPeriod } from './periods.util';
import { CreatePeriodDto, SecondaryEntryDto } from './dto';

function num(v: Prisma.Decimal | number | null | undefined, fallback = 0): number {
  if (v === null || v === undefined) return fallback;
  return typeof v === 'number' ? v : Number(v);
}

@Injectable()
export class PeriodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoring: ScoringService,
  ) {}

  /** Lightweight period list for an employee + fiscal year. */
  async listEmployeePeriods(employeeId: string, year: number) {
    const periods = await this.prisma.appraisalPeriod.findMany({
      where: { employeeId, year },
      orderBy: { periodIndex: 'asc' },
      include: {
        evaluations: { where: { deletedAt: null }, select: { computedScore: true } },
        secondaryEntries: { select: { bandPercent: true } },
      },
    });
    return periods.map((p) => ({
      id: p.id,
      periodIndex: p.periodIndex,
      label: p.label,
      startDate: p.startDate,
      endDate: p.endDate,
      drawingCount: p.evaluations.length,
      shopAverage: meanIgnoringBlanks(p.evaluations.map((e) => num(e.computedScore))),
    }));
  }

  async createPeriod(dto: CreatePeriodDto) {
    const employee = await this.prisma.employee.findUnique({ where: { id: dto.employeeId } });
    if (!employee) throw new NotFoundException(`Employee ${dto.employeeId} not found.`);

    const built = buildPeriod(dto.year, dto.periodIndex);
    return this.prisma.appraisalPeriod.upsert({
      where: {
        employeeId_year_periodIndex: {
          employeeId: dto.employeeId,
          year: dto.year,
          periodIndex: dto.periodIndex,
        },
      },
      create: {
        employeeId: dto.employeeId,
        year: dto.year,
        periodIndex: dto.periodIndex,
        label: built.label,
        startDate: built.startDate,
        endDate: built.endDate,
      },
      update: {}, // already exists -> no-op, return it
    });
  }

  /** Full detail for one period: drawings, KRA line items, secondary entries, computed average. */
  async getPeriodDetail(id: string) {
    const period = await this.prisma.appraisalPeriod.findUnique({
      where: { id },
      include: {
        employee: true,
        evaluations: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          include: { project: true, rubricVersion: true, scores: { include: { metric: true } } },
        },
        secondaryEntries: { include: { metric: true } },
      },
    });
    if (!period) throw new NotFoundException(`Period ${id} not found.`);

    const drawings = period.evaluations.map((ev) => ({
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

    return {
      id: period.id,
      employeeId: period.employeeId,
      detailerLevel: period.employee.detailerLevel,
      year: period.year,
      periodIndex: period.periodIndex,
      label: period.label,
      startDate: period.startDate,
      endDate: period.endDate,
      shopAverage: meanIgnoringBlanks(drawings.map((d) => d.computedScore)),
      drawings,
      secondaryEntries: period.secondaryEntries.map((e) => ({
        id: e.id,
        metric: e.metric.key,
        rawValue: num(e.rawValue),
        bandPercent: num(e.bandPercent),
        note: e.note,
      })),
    };
  }

  /** Log (or replace) a secondary-track entry (RFI Prep / Error Discussion). Metric derived from level. */
  async upsertSecondaryEntry(periodId: string, dto: SecondaryEntryDto) {
    const period = await this.prisma.appraisalPeriod.findUnique({
      where: { id: periodId },
      include: { employee: true },
    });
    if (!period) throw new NotFoundException(`Period ${periodId} not found.`);

    const { snapshot } = await this.scoring.getActiveRubric();
    const formula = snapshot.formulas.find((f) => f.level === period.employee.detailerLevel);
    const secondaryMetric = formula?.secondaryMetric;
    if (!secondaryMetric) {
      throw new BadRequestException(
        `Level ${period.employee.detailerLevel} has no secondary track configured.`,
      );
    }

    const metric = await this.prisma.metric.findUnique({ where: { key: secondaryMetric } });
    if (!metric) throw new NotFoundException(`Metric ${secondaryMetric} not found.`);

    const bandPercent = snapshot.bands
      .filter((b) => b.metric === secondaryMetric)
      .find((b) => dto.rawValue >= b.minValue && (b.maxValue === null || dto.rawValue <= b.maxValue))
      ?.scorePercent;
    if (bandPercent === undefined) {
      throw new BadRequestException(`No band matched value ${dto.rawValue} for ${secondaryMetric}.`);
    }

    return this.prisma.secondaryTrackEntry.upsert({
      where: { periodId_metricId: { periodId, metricId: metric.id } },
      create: { periodId, metricId: metric.id, rawValue: dto.rawValue, bandPercent, note: dto.note ?? null },
      update: { rawValue: dto.rawValue, bandPercent, note: dto.note ?? null },
    });
  }
}
