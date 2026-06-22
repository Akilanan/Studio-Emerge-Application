import {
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
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { GoalStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { VisibilityService } from '../common/visibility.service';

/**
 * Cascading goal-setting: a manager (Admin/Senior) sets goals for an employee,
 * flowing management -> seniors -> juniors. Admins and seniors see and manage all
 * goals; a junior sees only the goals set for their own linked employee record.
 */

const num = (v: Prisma.Decimal | number | null | undefined): number | null =>
  v == null ? null : typeof v === 'number' ? v : Number(v);

class CreateGoalDto {
  @IsString() forEmployeeId!: string;
  @IsString() title!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() periodLabel?: string;
  @IsOptional() @IsNumber() @Min(0) targetHours?: number;
  @IsOptional() @IsString() projectId?: string;
  @IsOptional() @IsString() stageId?: string;
  @IsOptional() @IsDateString() dueDate?: string;
}

class UpdateGoalDto {
  @IsOptional() @IsString() forEmployeeId?: string;
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() periodLabel?: string;
  @IsOptional() @IsNumber() @Min(0) targetHours?: number;
  @IsOptional() @IsString() projectId?: string;
  @IsOptional() @IsString() stageId?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsEnum(GoalStatus) status?: GoalStatus;
}

@Injectable()
export class GoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly visibility: VisibilityService,
  ) {}

  private toRecord(g: {
    id: string;
    forEmployeeId: string;
    setById: string | null;
    title: string;
    description: string | null;
    periodLabel: string | null;
    targetHours: Prisma.Decimal | null;
    projectId: string | null;
    stageId: string | null;
    dueDate: Date | null;
    status: GoalStatus;
    createdAt: Date;
    updatedAt: Date;
    forEmployee?: { fullName: string } | null;
  }) {
    return {
      id: g.id,
      forEmployeeId: g.forEmployeeId,
      employeeName: g.forEmployee?.fullName ?? null,
      setById: g.setById,
      title: g.title,
      description: g.description,
      periodLabel: g.periodLabel,
      targetHours: num(g.targetHours),
      projectId: g.projectId,
      stageId: g.stageId,
      dueDate: g.dueDate ? g.dueDate.toISOString().slice(0, 10) : null,
      status: g.status,
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
    };
  }

  /** Where-filter scoping goals to what this user may see. */
  private scope(
    user: AuthUser,
    filter: { employeeId?: string; status?: GoalStatus },
  ): Prisma.GoalWhereInput {
    const where: Prisma.GoalWhereInput = {};
    // Admin/Senior see all (optionally filtered); a Junior sees only their own.
    if (!this.visibility.seesAllPerformance(user)) {
      where.forEmployeeId = user.employeeId ?? '__no_employee__';
    } else if (filter.employeeId) {
      where.forEmployeeId = filter.employeeId;
    }
    if (filter.status) where.status = filter.status;
    return where;
  }

  async list(
    user: AuthUser,
    filter: { employeeId?: string; status?: GoalStatus },
  ) {
    const rows = await this.prisma.goal.findMany({
      where: this.scope(user, filter),
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
      include: { forEmployee: { select: { fullName: true } } },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async summary(
    user: AuthUser,
    filter: { employeeId?: string; status?: GoalStatus },
  ) {
    const where = this.scope(user, filter);
    const grouped = await this.prisma.goal.groupBy({
      by: ['status'],
      where,
      _count: { _all: true },
    });
    const counts: Record<GoalStatus, number> = {
      [GoalStatus.ON_TRACK]: 0,
      [GoalStatus.AT_RISK]: 0,
      [GoalStatus.DELAYED]: 0,
      [GoalStatus.DONE]: 0,
    };
    for (const g of grouped) counts[g.status] = g._count._all;
    return {
      total:
        counts.ON_TRACK + counts.AT_RISK + counts.DELAYED + counts.DONE,
      onTrack: counts.ON_TRACK,
      atRisk: counts.AT_RISK,
      delayed: counts.DELAYED,
      done: counts.DONE,
    };
  }

  async create(user: AuthUser, dto: CreateGoalDto) {
    if (!this.visibility.seesAllPerformance(user)) {
      throw new ForbiddenException('Only a manager or administrator can set goals.');
    }
    const emp = await this.prisma.employee.findUnique({
      where: { id: dto.forEmployeeId },
      select: { id: true },
    });
    if (!emp) throw new NotFoundException('Employee not found.');

    const row = await this.prisma.goal.create({
      data: {
        forEmployeeId: dto.forEmployeeId,
        setById: user.id,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        periodLabel: dto.periodLabel?.trim() || null,
        targetHours: dto.targetHours ?? null,
        projectId: dto.projectId || null,
        stageId: dto.stageId || null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        status: GoalStatus.ON_TRACK,
      },
      include: { forEmployee: { select: { fullName: true } } },
    });
    return this.toRecord(row);
  }

  async update(user: AuthUser, id: string, dto: UpdateGoalDto) {
    if (!this.visibility.seesAllPerformance(user)) {
      throw new ForbiddenException('Only a manager or administrator can edit goals.');
    }
    const existing = await this.prisma.goal.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Goal not found.');

    const row = await this.prisma.goal.update({
      where: { id },
      data: {
        forEmployeeId: dto.forEmployeeId,
        title: dto.title === undefined ? undefined : dto.title.trim(),
        description:
          dto.description === undefined ? undefined : dto.description?.trim() || null,
        periodLabel:
          dto.periodLabel === undefined ? undefined : dto.periodLabel?.trim() || null,
        targetHours: dto.targetHours,
        projectId: dto.projectId === undefined ? undefined : dto.projectId || null,
        stageId: dto.stageId === undefined ? undefined : dto.stageId || null,
        dueDate:
          dto.dueDate === undefined ? undefined : dto.dueDate ? new Date(dto.dueDate) : null,
        status: dto.status,
      },
      include: { forEmployee: { select: { fullName: true } } },
    });
    return this.toRecord(row);
  }

  async remove(user: AuthUser, id: string) {
    if (!this.visibility.seesAllPerformance(user)) {
      throw new ForbiddenException('Only a manager or administrator can delete goals.');
    }
    const existing = await this.prisma.goal.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Goal not found.');
    await this.prisma.goal.delete({ where: { id } });
    return { id, deleted: true };
  }
}

@Controller('goals')
class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: GoalStatus,
  ) {
    return this.goals.list(user, { employeeId, status });
  }

  @Get('summary')
  summary(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: GoalStatus,
  ) {
    return this.goals.summary(user, { employeeId, status });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateGoalDto) {
    return this.goals.create(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateGoalDto,
  ) {
    return this.goals.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.goals.remove(user, id);
  }
}

@Module({
  controllers: [GoalsController],
  providers: [GoalsService],
})
export class GoalsModule {}
