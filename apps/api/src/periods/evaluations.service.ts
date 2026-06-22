import { Injectable, NotFoundException } from '@nestjs/common';
import { DetailerLevel, Prisma } from '@prisma/client';
import type { DrawingInput, ScoredDrawing } from '@detailer/scoring';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import type { AuthUser } from '../common/current-user.decorator';
import { CreateEvaluationDto, CountsDto, UpdateEvaluationDto } from './dto';

@Injectable()
export class EvaluationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoring: ScoringService,
  ) {}

  private async metricIdMap(): Promise<Map<string, string>> {
    const metrics = await this.prisma.metric.findMany();
    return new Map(metrics.map((m) => [m.key, m.id]));
  }

  private buildInput(level: DetailerLevel, dto: {
    counts: CountsDto;
    estimateMinutes: number;
    detailingMinutes: number;
  }): DrawingInput {
    // Copy EVERY provided count key into the engine input — including custom metrics (e.g. QC3). The
    // engine iterates the level's KRA weights and ignores any key not weighted for that level, so it's
    // safe (and necessary for custom metrics) to forward all keys rather than a hard-coded list.
    const counts: DrawingInput['counts'] = {};
    for (const [k, v] of Object.entries(dto.counts ?? {})) {
      if (v !== undefined && v !== null) counts[k] = v;
    }
    return {
      level,
      counts,
      estimateMinutes: dto.estimateMinutes,
      detailingMinutes: dto.detailingMinutes,
    };
  }

  /** Persist computed line items + cached totals for a freshly scored drawing. */
  private scoreRows(
    scored: ScoredDrawing,
    metricIds: Map<string, string>,
  ): Prisma.EvaluationScoreCreateWithoutDrawingEvaluationInput[] {
    return scored.lineItems.map((li) => {
      const metricId = metricIds.get(li.metric);
      if (!metricId) throw new NotFoundException(`Metric ${li.metric} is not seeded.`);
      return {
        metric: { connect: { id: metricId } },
        rawValue: li.rawValue,
        weightage: li.weightage,
        bandPercent: li.bandPercent,
        weightedPercent: li.weightedPercent,
      };
    });
  }

  async createEvaluation(periodId: string, dto: CreateEvaluationDto, user: AuthUser) {
    const period = await this.prisma.appraisalPeriod.findUnique({
      where: { id: periodId },
      include: { employee: true },
    });
    if (!period) throw new NotFoundException(`Period ${periodId} not found.`);

    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException(`Project ${dto.projectId} not found.`);

    const { versionId, snapshot } = await this.scoring.getActiveRubric();
    const level = period.employee.detailerLevel;
    const scored = this.scoring.scoreDrawing(this.buildInput(level, dto), snapshot);
    const metricIds = await this.metricIdMap();

    return this.prisma.drawingEvaluation.create({
      data: {
        periodId,
        projectId: dto.projectId,
        shopName: dto.shopName,
        revision: dto.revision ?? null,
        qcReviewer: dto.qcReviewer ?? null,
        drawingDate: dto.drawingDate ? new Date(dto.drawingDate) : null,
        estimateMinutes: dto.estimateMinutes,
        detailingMinutes: dto.detailingMinutes,
        rubricVersionId: versionId,
        computedScore: scored.total,
        maxScore: scored.maxScore,
        createdById: user.id,
        updatedById: user.id,
        scores: { create: this.scoreRows(scored, metricIds) },
      },
      include: { scores: { include: { metric: true } }, project: true },
    });
  }

  async updateEvaluation(id: string, dto: UpdateEvaluationDto, user: AuthUser) {
    const existing = await this.prisma.drawingEvaluation.findUnique({
      where: { id },
      include: { period: { include: { employee: true } } },
    });
    if (!existing || existing.deletedAt) throw new NotFoundException(`Evaluation ${id} not found.`);

    if (dto.projectId) {
      const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
      if (!project) throw new NotFoundException(`Project ${dto.projectId} not found.`);
    }

    const level = existing.period.employee.detailerLevel;
    const estimateMinutes = dto.estimateMinutes ?? existing.estimateMinutes;
    const detailingMinutes = dto.detailingMinutes ?? existing.detailingMinutes;

    // Merge counts: start from existing score rows, override with provided counts.
    const existingScores = await this.prisma.evaluationScore.findMany({
      where: { drawingEvaluationId: id },
      include: { metric: true },
    });
    // Rebuild from existing score rows keyed by metric.key (any metric, incl. custom ones), excluding
    // TIMELINE (it's derived from minutes, not a stored count), then override with provided counts.
    const mergedCounts: CountsDto = {};
    for (const s of existingScores) {
      if (s.metric.key !== 'TIMELINE') {
        mergedCounts[s.metric.key] = Number(s.rawValue);
      }
    }
    if (dto.counts) {
      for (const [k, v] of Object.entries(dto.counts)) {
        if (v !== undefined && v !== null) mergedCounts[k] = v;
      }
    }

    const { versionId, snapshot } = await this.scoring.getActiveRubric();
    const scored = this.scoring.scoreDrawing(
      this.buildInput(level, { counts: mergedCounts, estimateMinutes, detailingMinutes }),
      snapshot,
    );
    const metricIds = await this.metricIdMap();

    return this.prisma.$transaction(async (tx) => {
      await tx.evaluationScore.deleteMany({ where: { drawingEvaluationId: id } });
      return tx.drawingEvaluation.update({
        where: { id },
        data: {
          projectId: dto.projectId ?? undefined,
          shopName: dto.shopName ?? undefined,
          revision: dto.revision ?? undefined,
          qcReviewer: dto.qcReviewer ?? undefined,
          drawingDate: dto.drawingDate ? new Date(dto.drawingDate) : undefined,
          estimateMinutes,
          detailingMinutes,
          rubricVersionId: versionId,
          computedScore: scored.total,
          maxScore: scored.maxScore,
          updatedById: user.id,
          scores: { create: this.scoreRows(scored, metricIds) },
        },
        include: { scores: { include: { metric: true } }, project: true },
      });
    });
  }

  async deleteEvaluation(id: string) {
    const existing = await this.prisma.drawingEvaluation.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException(`Evaluation ${id} not found.`);
    await this.prisma.drawingEvaluation.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }
}
