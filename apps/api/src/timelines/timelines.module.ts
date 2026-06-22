import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { IsDateString, IsNumber, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import * as ExcelJS from 'exceljs';
import { Prisma, Role, TimelineTeam, type TimelineEntry } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Map a URL team slug to the enum (404/400-safe). */
function parseTeam(team: string): TimelineTeam {
  if (team === 'architecture') return TimelineTeam.ARCHITECTURE;
  if (team === 'detailing') return TimelineTeam.DETAILING;
  throw new BadRequestException(`Unknown team "${team}" (expected architecture or detailing).`);
}

/**
 * An "active session" is an in-app entry someone clocked into but hasn't clocked out of yet:
 * a start time, no end time, and no hours logged. Manual completed entries always carry hours > 0,
 * so this rule never misfires on them. Centralised here and mirrored on the web client.
 */
function isActiveSession(e: Pick<TimelineEntry, 'timeIn' | 'timeOut' | 'hours'>): boolean {
  return !!e.timeIn && !e.timeOut && Number(e.hours) === 0;
}

/** Shape a DB row to match the static-JSON record the dashboards already consume (snake_case + month name). */
function toRecord(e: TimelineEntry) {
  const iso = e.date.toISOString().slice(0, 10);
  return {
    id: e.id,
    source: 'db' as const,
    active: isActiveSession(e),
    month: MONTHS[e.date.getUTCMonth()],
    date: iso,
    name: e.name,
    hours: Number(e.hours),
    time_in: e.timeIn,
    time_out: e.timeOut,
    projects: e.projects,
    project_type: e.projectType,
    rev: e.rev,
    desc_of_work: e.descOfWork,
    // architecture
    stages: e.stages,
    type_of_work: e.typeOfWork,
    notes: e.notes,
    // detailing
    client: e.client,
    building_no: e.buildingNo,
    level: e.level,
    note: e.note,
    stage_id: e.stageId,
    line_item_id: e.lineItemId,
  };
}

class CreateTimelineEntryDto {
  @IsDateString() date!: string; // yyyy-mm-dd
  @IsString() @Matches(/\S/, { message: 'name must not be blank' }) name!: string;
  /** Optional: omit (or 0) when clocking in — hours are filled on clock-out. Completed entries send > 0. */
  @IsOptional() @IsNumber() @Min(0) @Max(24) hours?: number;
  @IsOptional() @IsString() timeIn?: string;
  @IsOptional() @IsString() timeOut?: string;
  @IsOptional() @IsString() projects?: string;
  @IsOptional() @IsString() projectType?: string;
  @IsOptional() @IsString() rev?: string;
  @IsOptional() @IsString() descOfWork?: string;
  // architecture-specific
  @IsOptional() @IsString() stages?: string;
  @IsOptional() @IsString() typeOfWork?: string;
  @IsOptional() @IsString() notes?: string;
  // detailing-specific
  @IsOptional() @IsString() client?: string;
  @IsOptional() @IsString() buildingNo?: string;
  @IsOptional() @IsString() level?: string;
  @IsOptional() @IsString() note?: string;
  /** Optional link to a project stage (drives the actual-vs-estimate variance dashboard). */
  @IsOptional() @IsString() stageId?: string;
  /** Optional link to a stage line item (a drawing/sheet) — the KRA. Overrides stageId. */
  @IsOptional() @IsString() lineItemId?: string;
}

/** Partial update — every field optional. Used to edit an entry and to clock out (set timeOut + hours). */
class UpdateTimelineEntryDto {
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @IsString() @Matches(/\S/, { message: 'name must not be blank' }) name?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(24) hours?: number;
  @IsOptional() @IsString() timeIn?: string;
  @IsOptional() @IsString() timeOut?: string;
  @IsOptional() @IsString() projects?: string;
  @IsOptional() @IsString() projectType?: string;
  @IsOptional() @IsString() rev?: string;
  @IsOptional() @IsString() descOfWork?: string;
  @IsOptional() @IsString() stages?: string;
  @IsOptional() @IsString() typeOfWork?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() client?: string;
  @IsOptional() @IsString() buildingNo?: string;
  @IsOptional() @IsString() level?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() stageId?: string;
  @IsOptional() @IsString() lineItemId?: string;
}

const clean = (v?: string) => (v && v.trim() !== '' ? v.trim() : null);

@Controller('timelines')
class TimelinesController {
  constructor(private readonly prisma: PrismaService) {}

  /** All in-app entries for a team, newest first. Any signed-in user may view. */
  @Get(':team/entries')
  async list(@Param('team') team: string) {
    const entries = await this.prisma.timelineEntry.findMany({
      where: { team: parseTeam(team) },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });
    return entries.map(toRecord);
  }

  /**
   * Export the client-supplied (already-filtered) records as a true .xlsx.
   *
   * The dashboard merges the static-JSON baseline with DB entries in the browser, so the rows
   * MUST come from the client — a server-side query would miss the static baseline. Open to any
   * signed-in user; we only format what they already see.
   */
  @Post('export-xlsx')
  async exportXlsx(
    @Body() body: { team: string; rows: Array<Record<string, unknown>> },
    @Res() res: Response,
  ) {
    const team = typeof body?.team === 'string' && body.team.trim() !== '' ? body.team.trim() : 'timeline';
    const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 50000) : [];

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Detailer Appraisal Tracker';
    wb.created = new Date();
    const ws = wb.addWorksheet('Timeline');

    const columns: Array<{ header: string; width: number; value: (r: Record<string, unknown>) => unknown }> = [
      { header: 'Date', width: 12, value: (r) => r.date },
      { header: 'Name', width: 20, value: (r) => r.name },
      { header: 'Time In', width: 10, value: (r) => r.time_in },
      { header: 'Time Out', width: 10, value: (r) => r.time_out },
      { header: 'Hours', width: 8, value: (r) => r.hours },
      { header: 'Client', width: 18, value: (r) => r.client },
      { header: 'Project Type', width: 16, value: (r) => r.project_type },
      { header: 'Projects', width: 24, value: (r) => r.projects },
      { header: 'Building No', width: 12, value: (r) => r.building_no },
      { header: 'Rev', width: 8, value: (r) => r.rev },
      { header: 'Level', width: 12, value: (r) => r.level },
      { header: 'Description of work', width: 32, value: (r) => r.desc_of_work },
      { header: 'Stage', width: 16, value: (r) => r.stages },
      { header: 'Note', width: 28, value: (r) => r.note ?? r.notes },
    ];

    ws.columns = columns.map((c) => ({ header: c.header, width: c.width }));
    ws.getRow(1).font = { bold: true };

    for (const r of rows) {
      ws.addRow(columns.map((c) => c.value(r ?? {}) ?? null));
    }

    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${team}-timeline.xlsx"`,
    });
    await wb.xlsx.write(res);
    res.end();
  }

  /**
   * Log a new daily entry. Open to every signed-in role — workers log their own work.
   * Omitting (or zeroing) `hours` together with a `timeIn` and no `timeOut` starts a live "clock-in" session,
   * which then shows up as active until the worker clocks out (via PATCH).
   */
  /**
   * Resolve the stage/line-item link. Choosing a line item (the KRA) FORCES
   * stageId = lineItem.stageId, so line-item actuals are always a finer slice of the
   * stage actual — never additive on top (this is the no-double-count guarantee).
   */
  private async resolveLink(
    lineItemId: string | null,
    fallbackStageId: string | null,
  ): Promise<{ lineItemId: string | null; stageId: string | null }> {
    if (!lineItemId) return { lineItemId: null, stageId: fallbackStageId };
    const li = await this.prisma.stageLineItem.findUnique({ where: { id: lineItemId }, select: { stageId: true } });
    if (!li) throw new NotFoundException(`Line item "${lineItemId}" not found.`);
    return { lineItemId, stageId: li.stageId };
  }

  @Post(':team/entries')
  async create(@Param('team') team: string, @Body() dto: CreateTimelineEntryDto, @CurrentUser() user: AuthUser) {
    const link = await this.resolveLink(clean(dto.lineItemId), clean(dto.stageId));
    const entry = await this.prisma.timelineEntry.create({
      data: {
        team: parseTeam(team),
        date: new Date(dto.date),
        name: dto.name.trim(),
        hours: dto.hours ?? 0,
        timeIn: clean(dto.timeIn),
        timeOut: clean(dto.timeOut),
        projects: clean(dto.projects),
        projectType: clean(dto.projectType),
        rev: clean(dto.rev),
        descOfWork: clean(dto.descOfWork),
        stages: clean(dto.stages),
        typeOfWork: clean(dto.typeOfWork),
        notes: clean(dto.notes),
        client: clean(dto.client),
        buildingNo: clean(dto.buildingNo),
        level: clean(dto.level),
        note: clean(dto.note),
        stageId: link.stageId,
        lineItemId: link.lineItemId,
        createdById: user.id,
      },
    });
    return toRecord(entry);
  }

  /**
   * Edit an in-app entry, or clock out of an active session (send `timeOut` + the final `hours`).
   * Only the fields present in the body are changed; an explicit empty string clears a field.
   * Open to every signed-in role — workers manage their own logged time live.
   */
  @Patch('entries/:id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateTimelineEntryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const existing = await this.prisma.timelineEntry.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Timeline entry "${id}" not found.`);
    // Workers may edit only their own entries; reviewers/admins may correct or clock out anyone's.
    const isReviewer = user.role === Role.ADMIN || user.role === Role.SENIOR;
    if (existing.createdById !== user.id && !isReviewer) {
      throw new ForbiddenException('You can only edit your own timeline entries.');
    }
    const data: Prisma.TimelineEntryUpdateInput = {};
    if (dto.date !== undefined) data.date = new Date(dto.date);
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.hours !== undefined) data.hours = dto.hours;
    // NB: stageId is NOT a plain strField — it must stay consistent with any linked line item.
    const strFields = [
      'timeIn', 'timeOut', 'projects', 'projectType', 'rev', 'descOfWork',
      'stages', 'typeOfWork', 'notes', 'client', 'buildingNo', 'level', 'note',
    ] as const;
    for (const f of strFields) {
      if (dto[f] !== undefined) (data as Record<string, unknown>)[f] = clean(dto[f]);
    }
    // Stage + line-item link (the KRA): route BOTH through resolveLink so a line-item-linked
    // entry can never desync — a line item always pins stageId = lineItem.stageId, and a
    // stageId-only PATCH on a linked entry re-derives stageId from the kept line item. This is
    // the load-bearing no-double-count guarantee (mirrors create()).
    if (dto.stageId !== undefined || dto.lineItemId !== undefined) {
      const effectiveLineItemId = dto.lineItemId !== undefined ? clean(dto.lineItemId) : existing.lineItemId;
      const fallbackStageId = dto.stageId !== undefined ? clean(dto.stageId) : existing.stageId;
      const link = await this.resolveLink(effectiveLineItemId, fallbackStageId);
      (data as Record<string, unknown>).lineItemId = link.lineItemId;
      (data as Record<string, unknown>).stageId = link.stageId;
    }
    const entry = await this.prisma.timelineEntry.update({ where: { id }, data });
    return toRecord(entry);
  }

  /** Remove an entry. Reviewers/admins only (workers add; admins curate). */
  @Delete('entries/:id')
  @Roles(Role.ADMIN, Role.SENIOR)
  async remove(@Param('id') id: string) {
    await this.prisma.timelineEntry.delete({ where: { id } });
    return { ok: true };
  }
}

@Module({
  controllers: [TimelinesController],
})
export class TimelinesModule {}
