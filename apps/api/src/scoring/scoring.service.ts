import { Injectable, NotFoundException } from '@nestjs/common';
import { DetailerLevel, Prisma } from '@prisma/client';
import {
  computeAppraisal,
  computeDrawingScore,
  type AppraisalRollup,
  type DrawingInput,
  type MetricInputType,
  type PeriodRollupInput,
  type RoleScoreFormula,
  type RubricBand,
  type RoleKraWeight,
  type RubricSnapshot,
  type ScoredDrawing,
} from '@detailer/scoring';
import { PrismaService } from '../prisma/prisma.service';

/** Decimal | number | null -> number (defaulting null to a fallback). */
function num(v: Prisma.Decimal | number | null | undefined, fallback = 0): number {
  if (v === null || v === undefined) return fallback;
  return typeof v === 'number' ? v : Number(v);
}

const rubricInclude = {
  bands: { include: { metric: true } },
  weights: { include: { metric: true } },
  formulas: { include: { secondaryMetric: true } },
} satisfies Prisma.RubricVersionInclude;

@Injectable()
export class ScoringService {
  constructor(private readonly prisma: PrismaService) {}

  /** Build the engine-facing snapshot from a persisted rubric version (+ its relations). */
  private toSnapshot(version: Prisma.RubricVersionGetPayload<{ include: typeof rubricInclude }>): RubricSnapshot {
    const bands: RubricBand[] = version.bands.map((b) => ({
      metric: b.metric.key,
      minValue: num(b.minValue),
      maxValue: b.maxValue === null ? null : num(b.maxValue),
      scorePercent: num(b.scorePercent),
    }));
    const weights: RoleKraWeight[] = version.weights.map((w) => ({
      level: w.detailerLevel,
      metric: w.metric.key,
      weightage: num(w.weightage),
      // Carry the persisted input type so the engine scores custom metrics by their real type
      // (e.g. a custom HOURS metric routes through the minutes-delayed path, not COUNT).
      inputType: w.metric.inputType as MetricInputType,
    }));
    const formulas: RoleScoreFormula[] = version.formulas.map((f) => ({
      level: f.detailerLevel,
      secondaryMetric: (f.secondaryMetric?.key as string | undefined) ?? null,
      shopWeight: num(f.shopWeight),
      secondaryWeight: num(f.secondaryWeight),
    }));
    // Per-metric input type map (key → COUNT | HOURS) from every metric referenced by bands/weights.
    const metricInputTypes: Record<string, MetricInputType> = {};
    for (const b of version.bands) metricInputTypes[b.metric.key] = b.metric.inputType as MetricInputType;
    for (const w of version.weights) metricInputTypes[w.metric.key] = w.metric.inputType as MetricInputType;
    return { versionLabel: version.versionLabel, bands, weights, formulas, metricInputTypes };
  }

  /** The currently active rubric version + snapshot. Throws if none is active. */
  async getActiveRubric(): Promise<{ versionId: string; versionLabel: string; snapshot: RubricSnapshot }> {
    const version = await this.prisma.rubricVersion.findFirst({
      where: { isActive: true, deletedAt: null },
      include: rubricInclude,
    });
    if (!version) {
      throw new NotFoundException('No active rubric version configured. Seed or activate one first.');
    }
    return { versionId: version.id, versionLabel: version.versionLabel, snapshot: this.toSnapshot(version) };
  }

  async getRubricSnapshotByVersionId(versionId: string): Promise<RubricSnapshot> {
    const version = await this.prisma.rubricVersion.findUnique({
      where: { id: versionId },
      include: rubricInclude,
    });
    if (!version) throw new NotFoundException(`Rubric version ${versionId} not found.`);
    return this.toSnapshot(version);
  }

  /** Pure pass-through to the engine — kept here so callers depend on one scoring entry point. */
  scoreDrawing(input: DrawingInput, snapshot: RubricSnapshot): ScoredDrawing {
    return computeDrawingScore(input, snapshot);
  }

  computeAppraisal(
    level: DetailerLevel,
    periodInputs: PeriodRollupInput[],
    snapshot: RubricSnapshot,
  ): AppraisalRollup {
    return computeAppraisal(level, periodInputs, snapshot);
  }
}
