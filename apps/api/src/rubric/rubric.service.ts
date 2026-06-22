import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BandInput, CreateRubricVersionDto, FormulaInput, WeightInput } from './dto';

const versionInclude = {
  bands: { include: { metric: true } },
  weights: { include: { metric: true } },
  formulas: { include: { secondaryMetric: true } },
} satisfies Prisma.RubricVersionInclude;

function num(v: Prisma.Decimal | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  return typeof v === 'number' ? v : Number(v);
}

@Injectable()
export class RubricService {
  constructor(private readonly prisma: PrismaService) {}

  private serialize(version: Prisma.RubricVersionGetPayload<{ include: typeof versionInclude }>) {
    return {
      id: version.id,
      versionLabel: version.versionLabel,
      isActive: version.isActive,
      effectiveFrom: version.effectiveFrom,
      createdAt: version.createdAt,
      bands: version.bands.map((b) => ({
        metric: b.metric.key,
        displayName: b.metric.displayName,
        inputType: b.metric.inputType,
        minValue: num(b.minValue),
        maxValue: num(b.maxValue),
        scorePercent: num(b.scorePercent),
      })),
      weights: version.weights.map((w) => ({
        detailerLevel: w.detailerLevel,
        metric: w.metric.key,
        weightage: num(w.weightage),
      })),
      formulas: version.formulas.map((f) => ({
        detailerLevel: f.detailerLevel,
        secondaryMetric: f.secondaryMetric?.key ?? null,
        shopWeight: num(f.shopWeight),
        secondaryWeight: num(f.secondaryWeight),
      })),
    };
  }

  async getActive() {
    const version = await this.prisma.rubricVersion.findFirst({
      where: { isActive: true, deletedAt: null },
      include: versionInclude,
    });
    if (!version) throw new NotFoundException('No active rubric version.');
    return this.serialize(version);
  }

  async listVersions() {
    const versions = await this.prisma.rubricVersion.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { evaluations: true } } },
    });
    return versions.map((v) => ({
      id: v.id,
      versionLabel: v.versionLabel,
      isActive: v.isActive,
      effectiveFrom: v.effectiveFrom,
      createdAt: v.createdAt,
      evaluationsCount: v._count.evaluations,
    }));
  }

  async getOne(id: string) {
    const version = await this.prisma.rubricVersion.findUnique({ where: { id }, include: versionInclude });
    if (!version) throw new NotFoundException(`Rubric version ${id} not found.`);
    return this.serialize(version);
  }

  /** Clone-and-edit: create a NEW version. Never mutates an existing (possibly in-use) version. */
  async createVersion(dto: CreateRubricVersionDto, userId: string) {
    const existingLabel = await this.prisma.rubricVersion.findUnique({
      where: { versionLabel: dto.versionLabel },
    });
    if (existingLabel) throw new BadRequestException(`Version label "${dto.versionLabel}" already exists.`);

    // Source for cloning when arrays aren't fully provided.
    const source = dto.sourceVersionId
      ? await this.prisma.rubricVersion.findUnique({ where: { id: dto.sourceVersionId }, include: versionInclude })
      : await this.prisma.rubricVersion.findFirst({ where: { isActive: true }, include: versionInclude });

    // Create any NEW aspects (metrics) referenced by this save before resolving metric ids.
    if (dto.metrics?.length) {
      await this.prisma.metric.createMany({
        data: dto.metrics.map((m) => ({ key: m.key.trim(), displayName: m.displayName.trim(), inputType: m.inputType })),
        skipDuplicates: true,
      });
    }
    const metrics = await this.prisma.metric.findMany();
    const metricId = new Map<string, string>(metrics.map((m) => [m.key, m.id]));

    const bands: BandInput[] =
      dto.bands ??
      (source?.bands.map((b) => ({
        metric: b.metric.key,
        minValue: Number(b.minValue),
        maxValue: b.maxValue === null ? null : Number(b.maxValue),
        scorePercent: Number(b.scorePercent),
      })) ??
        []);

    const weights: WeightInput[] =
      dto.weights ??
      (source?.weights.map((w) => ({
        detailerLevel: w.detailerLevel,
        metric: w.metric.key,
        weightage: Number(w.weightage),
      })) ??
        []);

    const formulas: FormulaInput[] =
      dto.formulas ??
      (source?.formulas.map((f) => ({
        detailerLevel: f.detailerLevel,
        secondaryMetric: f.secondaryMetric?.key ?? null,
        shopWeight: Number(f.shopWeight),
        secondaryWeight: Number(f.secondaryWeight),
      })) ??
        []);

    if (bands.length === 0) {
      throw new BadRequestException('Cannot create a rubric version with no bands (and no source to clone).');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const version = await tx.rubricVersion.create({
        data: { versionLabel: dto.versionLabel, isActive: false, createdById: userId },
      });
      await tx.rubricBand.createMany({
        data: bands.map((b) => ({
          rubricVersionId: version.id,
          metricId: this.requireMetric(metricId, b.metric),
          minValue: b.minValue,
          maxValue: b.maxValue ?? null,
          scorePercent: b.scorePercent,
        })),
      });
      await tx.roleKraWeight.createMany({
        data: weights.map((w) => ({
          rubricVersionId: version.id,
          detailerLevel: w.detailerLevel,
          metricId: this.requireMetric(metricId, w.metric),
          weightage: w.weightage,
        })),
      });
      await tx.roleScoreFormula.createMany({
        data: formulas.map((f) => ({
          rubricVersionId: version.id,
          detailerLevel: f.detailerLevel,
          secondaryMetricId: f.secondaryMetric ? this.requireMetric(metricId, f.secondaryMetric) : null,
          shopWeight: f.shopWeight,
          secondaryWeight: f.secondaryWeight,
        })),
      });
      return version;
    });

    if (dto.activate) await this.activate(created.id);
    return this.getOne(created.id);
  }

  async activate(id: string) {
    const version = await this.prisma.rubricVersion.findUnique({ where: { id } });
    if (!version || version.deletedAt) throw new NotFoundException(`Rubric version ${id} not found.`);
    await this.prisma.$transaction([
      this.prisma.rubricVersion.updateMany({ where: { isActive: true }, data: { isActive: false } }),
      this.prisma.rubricVersion.update({ where: { id }, data: { isActive: true } }),
    ]);
    return this.getOne(id);
  }

  private requireMetric(map: Map<string, string>, key: string): string {
    const id = map.get(key);
    if (!id) throw new BadRequestException(`Unknown metric "${key}". Define it under "metrics" to add it as a new aspect.`);
    return id;
  }
}
