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
} from '@nestjs/common';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { Prisma, Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

const num = (v: Prisma.Decimal | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number(v);

/** Tasks are the unit of resource allocation: assignable & reassignable, with planned vs actual hours. */
class CreateTaskDto {
  @IsString() projectId!: string;
  @IsOptional() @IsString() stageId?: string;
  @IsString() @MinLength(1) title!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() assigneeEmployeeId?: string;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number;
  @IsOptional() @IsDateString() dueDate?: string;
}

class UpdateTaskDto {
  @IsOptional() @IsString() @MinLength(1) title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() stageId?: string;
  @IsOptional() @IsNumber() @Min(0) estimatedHours?: number;
  @IsOptional() @IsNumber() @Min(0) actualHours?: number;
  @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @IsOptional() @IsDateString() dueDate?: string;
}

class AssignTaskDto {
  /** Pass an employee id to (re)assign, or null to unassign. */
  @IsOptional() @IsString() assigneeEmployeeId!: string | null;
}

type TaskRow = {
  id: string;
  projectId: string;
  stageId: string | null;
  title: string;
  description: string | null;
  assigneeEmployeeId: string | null;
  estimatedHours: Prisma.Decimal;
  actualHours: Prisma.Decimal;
  status: TaskStatus;
  dueDate: Date | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
  project?: { name: string } | null;
  assignee?: { fullName: string } | null;
};

const INCLUDE = {
  project: { select: { name: true } },
  assignee: { select: { fullName: true } },
} as const;

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  private toRecord(t: TaskRow) {
    return {
      id: t.id,
      projectId: t.projectId,
      projectName: t.project?.name ?? null,
      stageId: t.stageId,
      title: t.title,
      description: t.description,
      assigneeEmployeeId: t.assigneeEmployeeId,
      assigneeName: t.assignee?.fullName ?? null,
      estimatedHours: num(t.estimatedHours),
      actualHours: num(t.actualHours),
      status: t.status,
      dueDate: t.dueDate ? t.dueDate.toISOString().slice(0, 10) : null,
      createdById: t.createdById,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  }

  async list(filter: { projectId?: string; assigneeEmployeeId?: string; status?: TaskStatus }) {
    const where: Prisma.TaskWhereInput = {};
    if (filter.projectId) where.projectId = filter.projectId;
    if (filter.assigneeEmployeeId) where.assigneeEmployeeId = filter.assigneeEmployeeId;
    if (filter.status) where.status = filter.status;
    const rows = await this.prisma.task.findMany({
      where,
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
      include: INCLUDE,
    });
    return rows.map((r) => this.toRecord(r));
  }

  async create(dto: CreateTaskDto, createdById: string) {
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId }, select: { id: true } });
    if (!project) throw new NotFoundException('Project not found.');
    if (dto.assigneeEmployeeId) {
      const emp = await this.prisma.employee.findUnique({ where: { id: dto.assigneeEmployeeId }, select: { id: true } });
      if (!emp) throw new NotFoundException('Assignee not found.');
    }
    const row = await this.prisma.task.create({
      data: {
        projectId: dto.projectId,
        stageId: dto.stageId ?? null,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        assigneeEmployeeId: dto.assigneeEmployeeId ?? null,
        estimatedHours: dto.estimatedHours ?? 0,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        createdById,
      },
      include: INCLUDE,
    });
    return this.toRecord(row);
  }

  async update(id: string, dto: UpdateTaskDto) {
    try {
      const row = await this.prisma.task.update({
        where: { id },
        data: {
          title: dto.title?.trim(),
          description: dto.description === undefined ? undefined : dto.description?.trim() || null,
          stageId: dto.stageId,
          estimatedHours: dto.estimatedHours,
          actualHours: dto.actualHours,
          status: dto.status,
          dueDate: dto.dueDate === undefined ? undefined : dto.dueDate ? new Date(dto.dueDate) : null,
        },
        include: INCLUDE,
      });
      return this.toRecord(row);
    } catch {
      throw new NotFoundException('Task not found.');
    }
  }

  /** Reassign or unassign a task — the core resource-reallocation action. */
  async assign(id: string, assigneeEmployeeId: string | null) {
    if (assigneeEmployeeId) {
      const emp = await this.prisma.employee.findUnique({ where: { id: assigneeEmployeeId }, select: { id: true } });
      if (!emp) throw new NotFoundException('Assignee not found.');
    }
    try {
      const row = await this.prisma.task.update({
        where: { id },
        data: { assigneeEmployeeId: assigneeEmployeeId ?? null },
        include: INCLUDE,
      });
      return this.toRecord(row);
    } catch {
      throw new NotFoundException('Task not found.');
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.task.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Task not found.');
    }
    return { ok: true };
  }

  /** Kanban board: tasks for a project grouped by status. */
  async board(projectId: string) {
    if (!projectId) throw new BadRequestException('projectId is required.');
    const rows = await this.prisma.task.findMany({
      where: { projectId },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      include: INCLUDE,
    });
    const board: Record<TaskStatus, Array<{
      id: string;
      title: string;
      assigneeName: string | null;
      estimatedHours: number;
      actualHours: number;
      dueDate: string | null;
      stageId: string | null;
    }>> = {
      [TaskStatus.TODO]: [],
      [TaskStatus.IN_PROGRESS]: [],
      [TaskStatus.BLOCKED]: [],
      [TaskStatus.DONE]: [],
    };
    for (const t of rows) {
      board[t.status].push({
        id: t.id,
        title: t.title,
        assigneeName: t.assignee?.fullName ?? null,
        estimatedHours: num(t.estimatedHours),
        actualHours: num(t.actualHours),
        dueDate: t.dueDate ? t.dueDate.toISOString().slice(0, 10) : null,
        stageId: t.stageId,
      });
    }
    return board;
  }
}

@Controller('tasks')
class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  list(
    @Query('projectId') projectId?: string,
    @Query('assigneeEmployeeId') assigneeEmployeeId?: string,
    @Query('status') status?: TaskStatus,
  ) {
    return this.tasks.list({ projectId, assigneeEmployeeId, status });
  }

  @Get('board')
  board(@Query('projectId') projectId: string) {
    return this.tasks.board(projectId);
  }

  @Post()
  @Roles(Role.ADMIN, Role.SENIOR)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto) {
    return this.tasks.create(dto, user.id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.SENIOR)
  update(@Param('id') id: string, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(id, dto);
  }

  @Patch(':id/assign')
  @Roles(Role.ADMIN, Role.SENIOR)
  assign(@Param('id') id: string, @Body() dto: AssignTaskDto) {
    return this.tasks.assign(id, dto.assigneeEmployeeId ?? null);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.SENIOR)
  remove(@Param('id') id: string) {
    return this.tasks.remove(id);
  }
}

@Module({
  controllers: [TasksController],
  providers: [TasksService],
})
export class TasksModule {}
