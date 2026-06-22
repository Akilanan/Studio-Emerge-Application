import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, IsOptional, IsString, Min, MinLength, ValidateNested } from 'class-validator';
import { Prisma, Role } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';

/** Minimal shape of a Multer in-memory upload (avoids needing @types/multer). */
interface UploadedExcel {
  buffer: Buffer;
  originalname?: string;
  size?: number;
}

/** Sentinel floor for a line item that is not floor-specific (whole stage). */
const NO_FLOOR = '-';
const floorOut = (f: string): string | null => (f === NO_FLOOR ? null : f);
const floorIn = (f?: string | null): string => (f && f.trim() !== '' ? f.trim() : NO_FLOOR);
const pct = (actual: number, estimated: number): number | null =>
  estimated > 0 ? Math.round((actual / estimated) * 1000) / 10 : null;

export type GoalStatus = 'ON_TRACK' | 'AT_RISK' | 'DELAYED' | 'NO_GOAL';
/** On-track / delayed status auto-derived from actual hours vs the estimated-hours goal. */
const goalStatus = (actual: number, estimated: number): GoalStatus => {
  if (estimated <= 0) return 'NO_GOAL';
  const consumed = actual / estimated;
  if (consumed > 1) return 'DELAYED'; // over the goal
  if (consumed >= 0.85) return 'AT_RISK'; // close to the goal
  return 'ON_TRACK';
};

const num = (v: Prisma.Decimal | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number(v);

class CreateStageDto {
  @IsString() projectId!: string;
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsInt() @Min(0) sequence?: number;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number;
}

class UpdateStageDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsInt() @Min(0) sequence?: number;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number;
}

class CreateLineItemDto {
  @IsString() stageId!: string;
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsString() floor?: string;
  @IsOptional() @IsInt() @Min(0) sequence?: number;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number;
}

class UpdateLineItemDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsString() floor?: string;
  @IsOptional() @IsInt() @Min(0) sequence?: number;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number;
}

class LineItemTemplateDto {
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number;
}

class GenerateLineItemsDto {
  @IsString() stageId!: string;
  /** Floors/levels to expand across, e.g. ["L1","L2","L3"]; empty = a single floor-less set. */
  @IsOptional() @IsArray() @IsString({ each: true }) floors?: string[];
  /** The per-floor drawing template, e.g. [{ name: "Plans", estimatedHours: 8 }, ...]. */
  @IsArray() @ValidateNested({ each: true }) @Type(() => LineItemTemplateDto) templates!: LineItemTemplateDto[];
}

@Injectable()
export class StagesService {
  constructor(private readonly prisma: PrismaService) {}

  private toRecord(s: { id: string; projectId: string; name: string; sequence: number; estimatedHours: Prisma.Decimal }) {
    return { id: s.id, projectId: s.projectId, name: s.name, sequence: s.sequence, estimatedHours: num(s.estimatedHours) };
  }

  async list(projectId?: string) {
    const rows = await this.prisma.stage.findMany({
      where: projectId ? { projectId } : {},
      orderBy: [{ projectId: 'asc' }, { sequence: 'asc' }],
    });
    return rows.map((r) => this.toRecord(r));
  }

  async create(dto: CreateStageDto) {
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId }, select: { id: true } });
    if (!project) throw new NotFoundException('Project not found.');
    const row = await this.prisma.stage.create({
      data: {
        projectId: dto.projectId,
        name: dto.name.trim(),
        sequence: dto.sequence ?? 0,
        estimatedHours: dto.estimatedHours ?? 0,
      },
    });
    return this.toRecord(row);
  }

  async update(id: string, dto: UpdateStageDto) {
    try {
      const row = await this.prisma.stage.update({
        where: { id },
        data: { name: dto.name?.trim(), sequence: dto.sequence, estimatedHours: dto.estimatedHours },
      });
      return this.toRecord(row);
    } catch {
      throw new NotFoundException('Stage not found.');
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.stage.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Stage not found.');
    }
    return { ok: true };
  }

  /** Actual-vs-estimate variance per stage for a project (actual = sum of linked timesheet hours). */
  async variance(projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true } });
    if (!project) throw new NotFoundException('Project not found.');
    const stages = await this.prisma.stage.findMany({ where: { projectId }, orderBy: { sequence: 'asc' } });
    const grouped = stages.length
      ? await this.prisma.timelineEntry.groupBy({
          by: ['stageId'],
          where: { stageId: { in: stages.map((s) => s.id) } },
          _sum: { hours: true },
        })
      : [];
    const actualByStage = new Map<string, number>();
    for (const g of grouped) if (g.stageId) actualByStage.set(g.stageId, num(g._sum.hours));

    const rows = stages.map((s) => {
      const estimated = num(s.estimatedHours);
      const actual = actualByStage.get(s.id) ?? 0;
      const variance = actual - estimated; // positive = over estimate
      return {
        stageId: s.id,
        name: s.name,
        sequence: s.sequence,
        estimatedHours: estimated,
        actualHours: actual,
        variance,
        percentConsumed: estimated > 0 ? Math.round((actual / estimated) * 1000) / 10 : null,
        over: variance > 0,
      };
    });
    const totals = rows.reduce(
      (a, r) => ({ estimatedHours: a.estimatedHours + r.estimatedHours, actualHours: a.actualHours + r.actualHours }),
      { estimatedHours: 0, actualHours: 0 },
    );
    return {
      projectId: project.id,
      projectName: project.name,
      stages: rows,
      totals: {
        ...totals,
        variance: totals.actualHours - totals.estimatedHours,
        percentConsumed: pct(totals.actualHours, totals.estimatedHours),
      },
    };
  }

  // ---- Line items (drawings/sheets under a stage): estimatedHours = the GOAL ----

  private toLineItem(li: {
    id: string;
    stageId: string;
    projectId: string;
    floor: string;
    name: string;
    sequence: number;
    estimatedHours: Prisma.Decimal;
  }) {
    return {
      id: li.id,
      stageId: li.stageId,
      projectId: li.projectId,
      floor: floorOut(li.floor),
      name: li.name,
      sequence: li.sequence,
      estimatedHours: num(li.estimatedHours),
    };
  }

  async listLineItems(opts: { stageId?: string; projectId?: string }) {
    const where: Prisma.StageLineItemWhereInput = opts.stageId
      ? { stageId: opts.stageId }
      : opts.projectId
        ? { projectId: opts.projectId }
        : {};
    const rows = await this.prisma.stageLineItem.findMany({
      where,
      orderBy: [{ stageId: 'asc' }, { sequence: 'asc' }, { floor: 'asc' }, { name: 'asc' }],
    });
    return rows.map((r) => this.toLineItem(r));
  }

  async createLineItem(dto: CreateLineItemDto) {
    const stage = await this.prisma.stage.findUnique({ where: { id: dto.stageId }, select: { id: true, projectId: true } });
    if (!stage) throw new NotFoundException('Stage not found.');
    try {
      const row = await this.prisma.stageLineItem.create({
        data: {
          stageId: stage.id,
          projectId: stage.projectId,
          floor: floorIn(dto.floor),
          name: dto.name.trim(),
          sequence: dto.sequence ?? 0,
          estimatedHours: dto.estimatedHours ?? 0,
        },
      });
      return this.toLineItem(row);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new NotFoundException('A line item with that floor + name already exists on this stage.');
      }
      throw e;
    }
  }

  async updateLineItem(id: string, dto: UpdateLineItemDto) {
    try {
      const row = await this.prisma.stageLineItem.update({
        where: { id },
        data: {
          name: dto.name?.trim(),
          floor: dto.floor === undefined ? undefined : floorIn(dto.floor),
          sequence: dto.sequence,
          estimatedHours: dto.estimatedHours,
        },
      });
      return this.toLineItem(row);
    } catch {
      throw new NotFoundException('Line item not found.');
    }
  }

  async removeLineItem(id: string) {
    try {
      // onDelete: SetNull on TimelineEntry.lineItemId — logged hours stay on the stage as unattributed.
      await this.prisma.stageLineItem.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Line item not found.');
    }
    return { ok: true };
  }

  /**
   * Multi-floor auto-expand: create floors × templates line items in one go.
   * Idempotent — re-running skips existing (floor, name) pairs (the @@unique index,
   * with a non-null sentinel floor, makes skipDuplicates atomic). Manual edits are
   * never clobbered. Reports created vs skipped vs estimate drift.
   */
  async generateLineItems(dto: GenerateLineItemsDto) {
    const stage = await this.prisma.stage.findUnique({ where: { id: dto.stageId }, select: { id: true, projectId: true } });
    if (!stage) throw new NotFoundException('Stage not found.');
    if (!dto.templates?.length) throw new NotFoundException('Provide at least one drawing template.');
    const floors = dto.floors && dto.floors.length ? dto.floors.map((f) => floorIn(f)) : [NO_FLOOR];

    const existing = await this.prisma.stageLineItem.findMany({ where: { stageId: stage.id } });
    const existingKey = new Map(existing.map((e) => [`${e.floor} ${e.name}`, e]));
    const max = await this.prisma.stageLineItem.aggregate({ where: { stageId: stage.id }, _max: { sequence: true } });
    let seq = (max._max.sequence ?? -1) + 1;

    const data: Prisma.StageLineItemCreateManyInput[] = [];
    const drift: { floor: string | null; name: string; existing: number; template: number }[] = [];
    const seen = new Set<string>(); // in-batch dedup so duplicate floors/templates don't over-count "created"
    let skipped = 0;
    for (const floor of floors) {
      for (const t of dto.templates) {
        const name = t.name.trim();
        const est = t.estimatedHours ?? 0;
        const prior = existingKey.get(`${floor} ${name}`);
        if (prior) {
          // Preserve any manually-edited goal; just surface the drift for the caller.
          if (num(prior.estimatedHours) !== est) drift.push({ floor: floorOut(floor), name, existing: num(prior.estimatedHours), template: est });
          skipped++;
          continue;
        }
        const batchKey = JSON.stringify([floor, name]);
        if (seen.has(batchKey)) { skipped++; continue; } // duplicate within this request — the unique index would drop it
        seen.add(batchKey);
        data.push({ stageId: stage.id, projectId: stage.projectId, floor, name, sequence: seq++, estimatedHours: est });
      }
    }
    if (data.length) await this.prisma.stageLineItem.createMany({ data, skipDuplicates: true });
    return {
      created: data.length,
      skipped,
      drift,
      items: await this.listLineItems({ stageId: stage.id }),
    };
  }

  /**
   * Bulk-import line-item GOALS from an Excel workbook (e.g. the detailer scorecard's
   * "ScorecardData" sheet: project / shop / estHrs columns). Auto-detects the header row +
   * the project / drawing / estimated-hours columns, groups rows by (project, drawing) summing
   * the estimated hours, then upserts Project → a "Shop Drawings" stage → line items whose
   * estimatedHours IS the goal. Re-running updates existing line items in place.
   */
  async importLineItemsFromExcel(buffer: Buffer) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as never);
    } catch {
      throw new BadRequestException('Could not read that file as an .xlsx workbook.');
    }
    const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const isProject = (h: string) => h === 'project' || h === 'projects';
    const isDrawing = (h: string) => ['shop', 'drawing', 'sheet', 'shopdrawing', 'lineitem', 'name'].includes(h);
    const isEst = (h: string) => ['esthrs', 'estimatedhours', 'estimatehours', 'estimated', 'esthours', 'goal', 'goalhours'].includes(h);

    // Find the first sheet whose first few rows hold project + drawing + estimated-hours columns.
    let found: { ws: ExcelJS.Worksheet; project: number; drawing: number; est: number; headerRow: number } | null = null;
    wb.eachSheet((ws) => {
      if (found) return;
      for (let r = 1; r <= Math.min(ws.rowCount, 8); r++) {
        let p = 0, d = 0, e = 0;
        ws.getRow(r).eachCell((cell, c) => {
          const h = norm(cell.value);
          if (!p && isProject(h)) p = c;
          else if (!d && isDrawing(h)) d = c;
          else if (!e && isEst(h)) e = c;
        });
        if (p && d && e) {
          found = { ws, project: p, drawing: d, est: e, headerRow: r };
          return;
        }
      }
    });
    if (!found) throw new BadRequestException('No sheet with project / drawing / estimated-hours columns was found.');
    const f = found as { ws: ExcelJS.Worksheet; project: number; drawing: number; est: number; headerRow: number };

    const cellText = (v: ExcelJS.CellValue): string => {
      if (v == null) return '';
      if (typeof v === 'object') {
        const o = v as unknown as Record<string, unknown>;
        if ('result' in o) return String(o.result ?? '');
        if ('text' in o) return String(o.text ?? '');
        return '';
      }
      return String(v);
    };
    const cellNum = (v: ExcelJS.CellValue): number => {
      if (typeof v === 'number') return v;
      if (v && typeof v === 'object' && 'result' in (v as object)) {
        const r = (v as { result: unknown }).result;
        return typeof r === 'number' ? r : Number(r) || 0;
      }
      const n = Number(cellText(v));
      return Number.isFinite(n) ? n : 0;
    };

    const groups = new Map<string, { project: string; drawing: string; est: number }>();
    let rowsParsed = 0;
    for (let r = f.headerRow + 1; r <= f.ws.rowCount; r++) {
      const row = f.ws.getRow(r);
      const project = cellText(row.getCell(f.project).value).trim();
      const drawing = cellText(row.getCell(f.drawing).value).trim();
      if (!project || !drawing || project === '-' || drawing === '-') continue;
      rowsParsed++;
      const key = `${project} ${drawing}`;
      const g = groups.get(key) ?? { project, drawing, est: 0 };
      const est = cellNum(row.getCell(f.est).value);
      if (est > 0) g.est += est;
      groups.set(key, g);
    }
    if (!groups.size) throw new BadRequestException('Found the columns but no data rows to import.');

    const projectCache = new Map<string, { id: string; stageId: string }>();
    let created = 0;
    let updated = 0;
    for (const g of groups.values()) {
      let pj = projectCache.get(g.project.toLowerCase());
      if (!pj) {
        let project = await this.prisma.project.findFirst({ where: { name: g.project } });
        if (!project) {
          const base = g.project.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toUpperCase().slice(0, 24) || 'PROJ';
          let code = base;
          let n = 1;
          while (await this.prisma.project.findUnique({ where: { code } })) code = `${base}-${++n}`;
          project = await this.prisma.project.create({ data: { name: g.project, code } });
        }
        let stage = await this.prisma.stage.findFirst({ where: { projectId: project.id, name: 'Shop Drawings' } });
        if (!stage) stage = await this.prisma.stage.create({ data: { projectId: project.id, name: 'Shop Drawings', sequence: 0 } });
        pj = { id: project.id, stageId: stage.id };
        projectCache.set(g.project.toLowerCase(), pj);
      }
      const existing = await this.prisma.stageLineItem.findFirst({
        where: { stageId: pj.stageId, floor: NO_FLOOR, name: g.drawing },
      });
      if (existing) {
        await this.prisma.stageLineItem.update({ where: { id: existing.id }, data: { estimatedHours: g.est } });
        updated++;
      } else {
        const max = await this.prisma.stageLineItem.aggregate({ where: { stageId: pj.stageId }, _max: { sequence: true } });
        await this.prisma.stageLineItem.create({
          data: { stageId: pj.stageId, projectId: pj.id, floor: NO_FLOOR, name: g.drawing, sequence: (max._max.sequence ?? -1) + 1, estimatedHours: g.est },
        });
        created++;
      }
    }
    return { rowsParsed, projects: projectCache.size, lineItemsCreated: created, lineItemsUpdated: updated };
  }

  /**
   * Goals/KRA rollup: project → stages → line items, with the GOAL (estimatedHours) vs
   * ACTUAL (linked timesheet hours) per line item. Actuals are a PARTITION of the same
   * rows the stage variance sums — computed in one groupBy([stageId, lineItemId]) — so
   * Σ(line-item actuals) + unattributed == stage actual (no double counting). Actuals
   * cover in-app logged hours only (the 2026 baseline is static JSON outside the DB).
   */
  async kra(projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true } });
    if (!project) throw new NotFoundException('Project not found.');
    const stages = await this.prisma.stage.findMany({
      where: { projectId },
      orderBy: { sequence: 'asc' },
      include: { lineItems: { orderBy: [{ sequence: 'asc' }, { floor: 'asc' }, { name: 'asc' }] } },
    });
    const stageIds = stages.map((s) => s.id);
    const grouped = stageIds.length
      ? await this.prisma.timelineEntry.groupBy({
          by: ['stageId', 'lineItemId'],
          where: { stageId: { in: stageIds } },
          _sum: { hours: true },
        })
      : [];
    const actualByStage = new Map<string, number>();
    const unattributedByStage = new Map<string, number>();
    const actualByLineItem = new Map<string, number>();
    for (const g of grouped) {
      const h = num(g._sum.hours);
      if (g.stageId) actualByStage.set(g.stageId, (actualByStage.get(g.stageId) ?? 0) + h);
      if (g.lineItemId) actualByLineItem.set(g.lineItemId, h);
      else if (g.stageId) unattributedByStage.set(g.stageId, (unattributedByStage.get(g.stageId) ?? 0) + h);
    }

    const stageRows = stages.map((s) => {
      const lineItems = s.lineItems.map((li) => {
        const estimated = num(li.estimatedHours);
        const actual = actualByLineItem.get(li.id) ?? 0;
        return {
          id: li.id,
          floor: floorOut(li.floor),
          name: li.name,
          sequence: li.sequence,
          estimatedHours: estimated,
          actualHours: actual,
          variance: actual - estimated,
          percentConsumed: pct(actual, estimated),
          over: actual - estimated > 0,
          status: goalStatus(actual, estimated),
        };
      });
      const estimated = num(s.estimatedHours);
      const actual = actualByStage.get(s.id) ?? 0;
      const lineItemGoalSum = lineItems.reduce((a, li) => a + li.estimatedHours, 0);
      return {
        stageId: s.id,
        name: s.name,
        sequence: s.sequence,
        estimatedHours: estimated,
        lineItemGoalSum,
        actualHours: actual,
        unattributedHours: unattributedByStage.get(s.id) ?? 0,
        variance: actual - estimated,
        percentConsumed: pct(actual, estimated),
        over: actual > estimated,
        // Stage status falls back to the sum of its line-item goals when the stage has no own estimate.
        status: goalStatus(actual, estimated > 0 ? estimated : lineItemGoalSum),
        lineItems,
      };
    });
    const totals = stageRows.reduce(
      (a, r) => ({
        estimatedHours: a.estimatedHours + r.estimatedHours,
        lineItemGoalSum: a.lineItemGoalSum + r.lineItemGoalSum,
        actualHours: a.actualHours + r.actualHours,
        unattributedHours: a.unattributedHours + r.unattributedHours,
      }),
      { estimatedHours: 0, lineItemGoalSum: 0, actualHours: 0, unattributedHours: 0 },
    );
    return {
      projectId: project.id,
      projectName: project.name,
      stages: stageRows,
      totals: {
        ...totals,
        variance: totals.actualHours - totals.estimatedHours,
        percentConsumed: pct(totals.actualHours, totals.estimatedHours),
      },
    };
  }
}

@Controller('stages')
class StagesController {
  constructor(private readonly stages: StagesService) {}

  @Get()
  list(@Query('projectId') projectId?: string) {
    return this.stages.list(projectId);
  }

  @Get('variance')
  variance(@Query('projectId') projectId: string) {
    return this.stages.variance(projectId);
  }

  // ---- Line-item Goals/KRA (declared before :id routes so the literal paths win) ----

  @Get('kra')
  kra(@Query('projectId') projectId: string) {
    return this.stages.kra(projectId);
  }

  @Get('line-items')
  listLineItems(@Query('stageId') stageId?: string, @Query('projectId') projectId?: string) {
    return this.stages.listLineItems({ stageId, projectId });
  }

  @Post('line-items')
  @Roles(Role.ADMIN, Role.SENIOR)
  createLineItem(@Body() dto: CreateLineItemDto) {
    return this.stages.createLineItem(dto);
  }

  @Post('line-items/generate')
  @Roles(Role.ADMIN, Role.SENIOR)
  generateLineItems(@Body() dto: GenerateLineItemsDto) {
    return this.stages.generateLineItems(dto);
  }

  /** Bulk-import line-item goals from an uploaded .xlsx (multipart field "file"). */
  @Post('line-items/import')
  @Roles(Role.ADMIN, Role.SENIOR)
  @UseInterceptors(FileInterceptor('file'))
  importLineItems(@UploadedFile() file: UploadedExcel) {
    if (!file?.buffer) throw new BadRequestException('No file uploaded (multipart field name must be "file").');
    return this.stages.importLineItemsFromExcel(file.buffer);
  }

  @Patch('line-items/:id')
  @Roles(Role.ADMIN, Role.SENIOR)
  updateLineItem(@Param('id') id: string, @Body() dto: UpdateLineItemDto) {
    return this.stages.updateLineItem(id, dto);
  }

  @Delete('line-items/:id')
  @Roles(Role.ADMIN, Role.SENIOR)
  removeLineItem(@Param('id') id: string) {
    return this.stages.removeLineItem(id);
  }

  @Post()
  @Roles(Role.ADMIN, Role.SENIOR)
  create(@Body() dto: CreateStageDto) {
    return this.stages.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.SENIOR)
  update(@Param('id') id: string, @Body() dto: UpdateStageDto) {
    return this.stages.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.stages.remove(id);
  }
}

@Module({
  controllers: [StagesController],
  providers: [StagesService],
})
export class StagesModule {}
