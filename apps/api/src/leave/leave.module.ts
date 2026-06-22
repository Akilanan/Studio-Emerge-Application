import {
  BadRequestException,
  Body,
  Controller,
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
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { LeaveDayPart, LeaveStatus, LeaveType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { VisibilityService } from '../common/visibility.service';

/**
 * Leave entitlement policy — mirrors the studio's real Leave Card ("Permitted leaves
 * this year: 12+12"):
 *  - 12 Sick (SL) + 12 Earned (EL) days per calendar year, prorated by date of joining.
 *  - Earned Leave carries forward from the previous year (Employee.earnedLeaveCarryForward).
 *  - LOP (unpaid) has no balance. Permission = hourly time-off, max 2 hours per MONTH.
 *  - Half-days allowed (days may be 0.5); sessions are Full / Forenoon / Afternoon.
 */
export const LEAVE_POLICY = {
  sickLeaveDays: 12,
  earnedLeaveDays: 12,
  permissionHoursPerMonth: 2,
  maxHoursPerPermission: 2,
};

/** Calendar-year window [Jan 1 .. Dec 31] as date bounds. */
function fiscalRange(year: number): { gte: Date; lte: Date } {
  return { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 11, 31)) };
}

/** Current calendar month window for the given year (used for the monthly permission cap). */
function monthRange(year: number, month0: number): { gte: Date; lte: Date } {
  return { gte: new Date(Date.UTC(year, month0, 1)), lte: new Date(Date.UTC(year, month0 + 1, 0)) };
}

/** Round to the nearest half-day (leave is granted in whole or half days). */
const roundHalf = (n: number) => Math.round(n * 2) / 2;

/**
 * Proration factor for a year's entitlement based on date of joining
 * ("No of leaves per year is prorated based on DOJ"). Joined in a prior year → 1;
 * joined during the year → remaining months / 12; joins after the year → 0.
 */
function prorationFactor(joinDate: Date | null, year: number): number {
  if (!joinDate) return 1;
  const jy = joinDate.getUTCFullYear();
  if (jy < year) return 1;
  if (jy > year) return 0;
  return (12 - joinDate.getUTCMonth()) / 12;
}

const num = (v: Prisma.Decimal | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number(v);

/** Leave types a user may actually file. ANNUAL/CASUAL are legacy/dormant and rejected at the API boundary. */
const CREATABLE_LEAVE_TYPES = [LeaveType.SICK, LeaveType.EARNED, LeaveType.UNPAID, LeaveType.PERMISSION] as const;
const CREATABLE = CREATABLE_LEAVE_TYPES as unknown as LeaveType[];

class CreateLeaveDto {
  /** Omit to file for yourself; admins/managers may file on behalf of a team member. */
  @IsOptional() @IsString() employeeId?: string;
  @IsIn(CREATABLE) type!: LeaveType;
  @IsDateString() startDate!: string;
  @IsDateString() endDate!: string;
  @IsOptional() @IsNumber() @Min(0) @Max(366) days?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(24) hours?: number;
  @IsOptional() @IsEnum(LeaveDayPart) dayPart?: LeaveDayPart;
  @IsOptional() @IsString() reason?: string;
}

class UpdateLeaveDto {
  @IsOptional() @IsIn(CREATABLE) type?: LeaveType;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(366) days?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(24) hours?: number;
  @IsOptional() @IsEnum(LeaveDayPart) dayPart?: LeaveDayPart;
  @IsOptional() @IsString() reason?: string;
}

class DecisionDto {
  @IsEnum(LeaveStatus) status!: LeaveStatus; // APPROVED | REJECTED
  @IsOptional() @IsString() decisionNote?: string;
}

@Injectable()
export class LeaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly visibility: VisibilityService,
  ) {}

  private toRecord(e: {
    id: string; employeeId: string; type: LeaveType; startDate: Date; endDate: Date;
    days: Prisma.Decimal; hours: Prisma.Decimal; dayPart: LeaveDayPart; reason: string | null; status: LeaveStatus;
    reviewedAt: Date | null; decisionNote: string | null; createdAt: Date;
    employee?: { fullName: string } | null; reviewedBy?: { displayName: string } | null;
  }) {
    return {
      id: e.id,
      employeeId: e.employeeId,
      employeeName: e.employee?.fullName ?? null,
      type: e.type,
      startDate: e.startDate.toISOString().slice(0, 10),
      endDate: e.endDate.toISOString().slice(0, 10),
      days: num(e.days),
      hours: num(e.hours),
      dayPart: e.dayPart,
      reason: e.reason,
      status: e.status,
      reviewedAt: e.reviewedAt ? e.reviewedAt.toISOString() : null,
      reviewedBy: e.reviewedBy?.displayName ?? null,
      decisionNote: e.decisionNote,
      createdAt: e.createdAt.toISOString(),
    };
  }

  /** Validate type-specific invariants and normalize days/hours (PERMISSION ⇒ hours only; else days only). */
  private normalize(type: LeaveType, days: number | undefined, hours: number | undefined, startDate: string, endDate: string) {
    const isPermission = type === LeaveType.PERMISSION;
    if (isPermission) {
      if (!hours || hours <= 0) throw new BadRequestException('A permission needs an hours value.');
      if (hours > LEAVE_POLICY.maxHoursPerPermission) {
        throw new BadRequestException(`A permission is at most ${LEAVE_POLICY.maxHoursPerPermission} hours.`);
      }
    } else if (!days || days <= 0) {
      throw new BadRequestException('Leave needs a number of days (use 0.5 for a half day).');
    }
    if (new Date(endDate) < new Date(startDate)) throw new BadRequestException('End date cannot be before start date.');
    return { days: isPermission ? 0 : days ?? 0, hours: isPermission ? hours ?? 0 : 0 };
  }

  /** Enforce the per-MONTH permission cap (counting PENDING + APPROVED) for the month of `dateStr`. */
  private async assertMonthlyPermissionCap(employeeId: string, hours: number, dateStr: string, excludeId?: string) {
    const d = new Date(dateStr);
    const mRange = monthRange(d.getUTCFullYear(), d.getUTCMonth());
    const rows = await this.prisma.leaveRequest.findMany({
      where: {
        employeeId,
        type: LeaveType.PERMISSION,
        status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
        startDate: mRange,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    const used = rows.reduce((a, r) => a + num(r.hours), 0);
    if (used + hours > LEAVE_POLICY.permissionHoursPerMonth) {
      throw new BadRequestException(
        `Permission is capped at ${LEAVE_POLICY.permissionHoursPerMonth} hours per month; ${used} h already booked that month.`,
      );
    }
  }

  async list(user: AuthUser, filter: { employeeId?: string; status?: LeaveStatus; year?: number }) {
    const where: Prisma.LeaveRequestWhereInput = {};
    // Managers (Admin/Senior) see the whole team; a Team Member sees only their own.
    if (!this.visibility.seesAllPerformance(user)) {
      where.employeeId = user.employeeId ?? '__none__';
    } else if (filter.employeeId) {
      where.employeeId = filter.employeeId;
    }
    if (filter.status) where.status = filter.status;
    if (filter.year) where.startDate = fiscalRange(filter.year);
    const rows = await this.prisma.leaveRequest.findMany({
      where,
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      include: { employee: { select: { fullName: true } }, reviewedBy: { select: { displayName: true } } },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async create(user: AuthUser, dto: CreateLeaveDto) {
    const employeeId = dto.employeeId ?? user.employeeId;
    if (!employeeId) throw new BadRequestException('No employee specified, and your login is not linked to an employee.');
    // You may file for yourself; managers/admins may file for anyone.
    if (employeeId !== user.employeeId && !this.visibility.seesAllPerformance(user)) {
      throw new ForbiddenException('You can only file leave for yourself.');
    }
    const emp = await this.prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true } });
    if (!emp) throw new NotFoundException('Employee not found.');

    const { days, hours } = this.normalize(dto.type, dto.days, dto.hours, dto.startDate, dto.endDate);
    if (dto.type === LeaveType.PERMISSION) {
      await this.assertMonthlyPermissionCap(employeeId, hours, dto.startDate);
    }

    const row = await this.prisma.leaveRequest.create({
      data: {
        employeeId,
        type: dto.type,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        days,
        hours,
        dayPart: dto.dayPart ?? LeaveDayPart.FULL,
        reason: dto.reason?.trim() || null,
        status: LeaveStatus.PENDING,
        createdById: user.id,
      },
      include: { employee: { select: { fullName: true } }, reviewedBy: { select: { displayName: true } } },
    });
    return this.toRecord(row);
  }

  async update(user: AuthUser, id: string, dto: UpdateLeaveDto) {
    const existing = await this.prisma.leaveRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Leave request not found.');
    const isManager = this.visibility.seesAllPerformance(user);
    const isOwner = existing.createdById === user.id || existing.employeeId === user.employeeId;
    if (!isOwner && !isManager) throw new ForbiddenException('You cannot edit this request.');
    if (existing.status !== LeaveStatus.PENDING) {
      throw new BadRequestException('Only pending requests can be edited.');
    }
    // Merge the edit over the existing row, then re-validate the type-specific invariants so an
    // edit can't sneak a request across the leave/permission boundary or past the hour cap.
    const effectiveType = dto.type ?? existing.type;
    const effectiveStart = dto.startDate ?? existing.startDate.toISOString().slice(0, 10);
    const effectiveEnd = dto.endDate ?? existing.endDate.toISOString().slice(0, 10);
    const { days, hours } = this.normalize(
      effectiveType,
      dto.days ?? num(existing.days),
      dto.hours ?? num(existing.hours),
      effectiveStart,
      effectiveEnd,
    );
    if (effectiveType === LeaveType.PERMISSION) {
      await this.assertMonthlyPermissionCap(existing.employeeId, hours, effectiveStart, id);
    }
    const row = await this.prisma.leaveRequest.update({
      where: { id },
      data: {
        type: effectiveType,
        startDate: new Date(effectiveStart),
        endDate: new Date(effectiveEnd),
        days,
        hours,
        dayPart: dto.dayPart ?? undefined,
        reason: dto.reason === undefined ? undefined : dto.reason?.trim() || null,
      },
      include: { employee: { select: { fullName: true } }, reviewedBy: { select: { displayName: true } } },
    });
    return this.toRecord(row);
  }

  async cancel(user: AuthUser, id: string) {
    const existing = await this.prisma.leaveRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Leave request not found.');
    const isOwner = existing.createdById === user.id || existing.employeeId === user.employeeId;
    if (!isOwner && !this.visibility.seesAllPerformance(user)) {
      throw new ForbiddenException('You cannot cancel this request.');
    }
    const row = await this.prisma.leaveRequest.update({
      where: { id },
      data: { status: LeaveStatus.CANCELLED },
      include: { employee: { select: { fullName: true } }, reviewedBy: { select: { displayName: true } } },
    });
    return this.toRecord(row);
  }

  async decide(user: AuthUser, id: string, dto: DecisionDto) {
    if (!this.visibility.seesAllPerformance(user)) {
      throw new ForbiddenException('Only a manager or administrator can approve or reject leave.');
    }
    if (dto.status !== LeaveStatus.APPROVED && dto.status !== LeaveStatus.REJECTED) {
      throw new BadRequestException('Decision must be APPROVED or REJECTED.');
    }
    const existing = await this.prisma.leaveRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Leave request not found.');
    // Hygiene: a non-admin cannot approve a request they themselves filed.
    if (user.role !== 'ADMIN' && existing.createdById === user.id) {
      throw new ForbiddenException('You cannot decide on a request you filed; ask an administrator.');
    }
    const row = await this.prisma.leaveRequest.update({
      where: { id },
      data: {
        status: dto.status,
        reviewedById: user.id,
        reviewedAt: new Date(),
        decisionNote: dto.decisionNote?.trim() || null,
      },
      include: { employee: { select: { fullName: true } }, reviewedBy: { select: { displayName: true } } },
    });
    return this.toRecord(row);
  }

  async balance(user: AuthUser, employeeId: string, year: number) {
    this.visibility.assertCanViewEmployee(user, employeeId);
    const range = fiscalRange(year);
    const approved = await this.prisma.leaveRequest.findMany({
      where: { employeeId, status: LeaveStatus.APPROVED, startDate: range },
    });
    const pending = await this.prisma.leaveRequest.findMany({
      where: { employeeId, status: LeaveStatus.PENDING, startDate: range },
    });
    const sum = (rows: typeof approved, type: LeaveType, key: 'days' | 'hours') =>
      rows.filter((r) => r.type === type).reduce((a, r) => a + num(r[key]), 0);

    // Permission is capped per LIVE calendar month (independent of the requested `year`, which
    // scopes the day-leave buckets) — matches how create() enforces the cap. Count PENDING + APPROVED.
    const now = new Date();
    const mRange = monthRange(now.getUTCFullYear(), now.getUTCMonth());
    const permThisMonth = await this.prisma.leaveRequest.findMany({
      where: {
        employeeId,
        type: LeaveType.PERMISSION,
        status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
        startDate: mRange,
      },
    });
    const permHoursUsed = permThisMonth.reduce((a, r) => a + num(r.hours), 0);

    const bucket = (type: LeaveType, entitlement: number) => {
      const used = sum(approved, type, 'days');
      return { entitlement, used, pending: sum(pending, type, 'days'), remaining: Math.max(0, entitlement - used) };
    };

    // Entitlement is prorated by DOJ; Earned Leave also adds last year's carry-forward.
    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { joinDate: true, earnedLeaveCarryForward: true },
    });
    const factor = prorationFactor(emp?.joinDate ?? null, year);
    const carryForward = emp?.earnedLeaveCarryForward ?? 0;
    const sickEnt = roundHalf(LEAVE_POLICY.sickLeaveDays * factor);
    const earnedBase = roundHalf(LEAVE_POLICY.earnedLeaveDays * factor);

    return {
      year,
      sick: bucket(LeaveType.SICK, sickEnt),
      earned: { ...bucket(LeaveType.EARNED, earnedBase + carryForward), base: earnedBase, carryForward },
      unpaid: { used: sum(approved, LeaveType.UNPAID, 'days') },
      permission: {
        hoursPerMonth: LEAVE_POLICY.permissionHoursPerMonth,
        maxHoursEach: LEAVE_POLICY.maxHoursPerPermission,
        hoursUsedThisMonth: permHoursUsed,
        remainingThisMonth: Math.max(0, LEAVE_POLICY.permissionHoursPerMonth - permHoursUsed),
      },
      prorationFactor: factor,
      prorated: factor < 1,
    };
  }
}

@Controller('leave')
class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: LeaveStatus,
    @Query('year') year?: string,
  ) {
    return this.leave.list(user, { employeeId, status, year: year ? Number(year) : undefined });
  }

  @Get('balance')
  balance(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId: string,
    @Query('year') year?: string,
  ) {
    const fy = year ? Number(year) : new Date().getUTCFullYear();
    return this.leave.balance(user, employeeId, fy);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateLeaveDto) {
    return this.leave.create(user, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateLeaveDto) {
    return this.leave.update(user, id, dto);
  }

  @Patch(':id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.leave.cancel(user, id);
  }

  @Patch(':id/decision')
  decide(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DecisionDto) {
    return this.leave.decide(user, id, dto);
  }
}

@Module({
  controllers: [LeaveController],
  providers: [LeaveService],
})
export class LeaveModule {}
