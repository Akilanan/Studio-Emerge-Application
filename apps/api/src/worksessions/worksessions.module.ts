import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { IsDateString, IsOptional, IsString } from 'class-validator';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { VisibilityService } from '../common/visibility.service';

/** Whole seconds elapsed between two instants (never negative). */
const secondsBetween = (from: Date, to: Date): number =>
  Math.max(0, Math.floor((to.getTime() - from.getTime()) / 1000));

/** Midnight (UTC) of today, to match the `date @db.Date` column. */
const todayUtcDate = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** Parse a yyyy-mm-dd string into the UTC-midnight Date it denotes. */
const parseUtcDate = (ymd: string): Date => new Date(`${ymd}T00:00:00.000Z`);

type SessionRow = Prisma.WorkSessionGetPayload<{
  include: { employee: { select: { fullName: true } } };
}>;

const includeEmployee = { employee: { select: { fullName: true } } } as const;

class ClockInDto {
  /** Omit to clock yourself in; managers may clock in another employee. */
  @IsOptional() @IsString() employeeId?: string;
  @IsOptional() @IsString() note?: string;
}

class ClockOutDto {
  @IsOptional() @IsString() employeeId?: string;
  @IsOptional() @IsString() note?: string;
}

class UpdateWorkSessionDto {
  @IsOptional() @IsDateString() clockIn?: string;
  @IsOptional() @IsDateString() clockOut?: string;
  @IsOptional() @IsString() note?: string;
}

@Injectable()
export class WorkSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly visibility: VisibilityService,
  ) {}

  /** Full session shape with computed duration / open flag. */
  private toRecord(s: SessionRow, now: Date) {
    const end = s.clockOut ?? now;
    return {
      id: s.id,
      employeeId: s.employeeId,
      employeeName: s.employee?.fullName ?? null,
      date: s.date.toISOString().slice(0, 10),
      clockIn: s.clockIn.toISOString(),
      clockOut: s.clockOut ? s.clockOut.toISOString() : null,
      durationSeconds: secondsBetween(s.clockIn, end),
      open: s.clockOut === null,
      note: s.note,
    };
  }

  /** Resolve and authorize the target employee for clock-in/out actions. */
  private async resolveTarget(user: AuthUser, employeeId?: string): Promise<string> {
    const target = employeeId ?? user.employeeId;
    if (!target) {
      throw new BadRequestException('No employee specified, and your login is not linked to an employee.');
    }
    if (target !== user.employeeId && !this.visibility.seesAllPerformance(user)) {
      throw new ForbiddenException('You can only clock in or out for yourself.');
    }
    const emp = await this.prisma.employee.findUnique({ where: { id: target }, select: { id: true } });
    if (!emp) throw new NotFoundException('Employee not found.');
    return target;
  }

  async clockIn(user: AuthUser, dto: ClockInDto) {
    const employeeId = await this.resolveTarget(user, dto.employeeId);
    const open = await this.prisma.workSession.findFirst({
      where: { employeeId, clockOut: null },
      select: { id: true },
    });
    if (open) throw new BadRequestException('Already clocked in');

    const now = new Date();
    const row = await this.prisma.workSession.create({
      data: {
        employeeId,
        date: todayUtcDate(now),
        clockIn: now,
        note: dto.note?.trim() || null,
        createdById: user.id,
      },
      include: includeEmployee,
    });
    return this.toRecord(row, now);
  }

  async clockOut(user: AuthUser, dto: ClockOutDto) {
    const employeeId = await this.resolveTarget(user, dto.employeeId);
    const open = await this.prisma.workSession.findFirst({
      where: { employeeId, clockOut: null },
      orderBy: { clockIn: 'desc' },
    });
    if (!open) throw new BadRequestException('Not clocked in');

    const now = new Date();
    const note = dto.note?.trim()
      ? open.note
        ? `${open.note}\n${dto.note.trim()}`
        : dto.note.trim()
      : open.note;
    const row = await this.prisma.workSession.update({
      where: { id: open.id },
      data: { clockOut: now, note },
      include: includeEmployee,
    });
    return this.toRecord(row, now);
  }

  /** Every currently-open session the caller is allowed to see. */
  async active(user: AuthUser) {
    const where: Prisma.WorkSessionWhereInput = { clockOut: null };
    if (!this.visibility.seesAllPerformance(user)) {
      where.employeeId = user.employeeId ?? '__none__';
    }
    const now = new Date();
    const rows = await this.prisma.workSession.findMany({
      where,
      orderBy: { clockIn: 'asc' },
      include: includeEmployee,
    });
    return rows.map((s) => ({
      id: s.id,
      employeeId: s.employeeId,
      employeeName: s.employee?.fullName ?? null,
      clockIn: s.clockIn.toISOString(),
      elapsedSeconds: secondsBetween(s.clockIn, now),
    }));
  }

  /** All sessions for one employee, optionally filtered to a single day. */
  async list(user: AuthUser, employeeId: string, date?: string) {
    if (!employeeId) throw new BadRequestException('employeeId is required.');
    this.visibility.assertCanViewEmployee(user, employeeId);

    const where: Prisma.WorkSessionWhereInput = { employeeId };
    if (date) where.date = parseUtcDate(date);
    const now = new Date();
    const rows = await this.prisma.workSession.findMany({
      where,
      orderBy: [{ date: 'desc' }, { clockIn: 'asc' }],
      include: includeEmployee,
    });
    const sessions = rows.map((s) => this.toRecord(s, now));
    const totalSeconds = sessions.reduce((a, s) => a + s.durationSeconds, 0);
    return { sessions, totalSeconds };
  }

  /** Single-day rollup for one employee. */
  async daySummary(user: AuthUser, employeeId: string, date: string) {
    if (!employeeId) throw new BadRequestException('employeeId is required.');
    if (!date) throw new BadRequestException('date is required.');
    this.visibility.assertCanViewEmployee(user, employeeId);

    const now = new Date();
    const rows = await this.prisma.workSession.findMany({
      where: { employeeId, date: parseUtcDate(date) },
      orderBy: { clockIn: 'asc' },
      include: includeEmployee,
    });
    const sessions = rows.map((s) => this.toRecord(s, now));
    const totalSeconds = sessions.reduce((a, s) => a + s.durationSeconds, 0);
    return {
      employeeId,
      date,
      sessions,
      totalSeconds,
      open: sessions.some((s) => s.open),
    };
  }

  async update(user: AuthUser, id: string, dto: UpdateWorkSessionDto) {
    const existing = await this.prisma.workSession.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Work session not found.');
    const isManager = this.visibility.seesAllPerformance(user);
    const isOwner =
      existing.createdById === user.id ||
      (user.employeeId !== null && existing.employeeId === user.employeeId);
    if (!isManager && !isOwner) throw new ForbiddenException('You cannot edit this session.');

    const clockIn = dto.clockIn ? new Date(dto.clockIn) : existing.clockIn;
    const clockOut =
      dto.clockOut === undefined
        ? existing.clockOut
        : dto.clockOut
          ? new Date(dto.clockOut)
          : null;
    if (clockOut && clockOut < clockIn) {
      throw new BadRequestException('Clock-out cannot be before clock-in.');
    }

    const now = new Date();
    const row = await this.prisma.workSession.update({
      where: { id },
      data: {
        clockIn: dto.clockIn ? clockIn : undefined,
        clockOut: dto.clockOut === undefined ? undefined : clockOut,
        note: dto.note === undefined ? undefined : dto.note?.trim() || null,
      },
      include: includeEmployee,
    });
    return this.toRecord(row, now);
  }

  async remove(id: string) {
    try {
      await this.prisma.workSession.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Work session not found.');
    }
    return { ok: true };
  }
}

@Controller('worksessions')
class WorkSessionsController {
  constructor(private readonly sessions: WorkSessionsService) {}

  @Post('clock-in')
  clockIn(@CurrentUser() user: AuthUser, @Body() dto: ClockInDto) {
    return this.sessions.clockIn(user, dto);
  }

  @Post('clock-out')
  clockOut(@CurrentUser() user: AuthUser, @Body() dto: ClockOutDto) {
    return this.sessions.clockOut(user, dto);
  }

  @Get('active')
  active(@CurrentUser() user: AuthUser) {
    return this.sessions.active(user);
  }

  @Get('day-summary')
  daySummary(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId: string,
    @Query('date') date: string,
  ) {
    return this.sessions.daySummary(user, employeeId, date);
  }

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId: string,
    @Query('date') date?: string,
  ) {
    return this.sessions.list(user, employeeId, date);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateWorkSessionDto) {
    return this.sessions.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.SENIOR)
  remove(@Param('id') id: string) {
    return this.sessions.remove(id);
  }
}

@Module({
  controllers: [WorkSessionsController],
  providers: [WorkSessionsService],
})
export class WorkSessionsModule {}
