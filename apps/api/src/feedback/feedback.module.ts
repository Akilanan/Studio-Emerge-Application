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
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { VisibilityService } from '../common/visibility.service';

class CreateFeedbackDto {
  @IsString() employeeId!: string;
  @IsString() @MinLength(2) topic!: string;
  @IsString() @MinLength(2) managerNotes!: string;
  @IsOptional() @IsString() date?: string;
}

class EditFeedbackDto {
  @IsOptional() @IsString() @MinLength(2) topic?: string;
  @IsOptional() @IsString() @MinLength(2) managerNotes?: string;
}

class RespondDto {
  @IsString() @MinLength(1) employeeResponse!: string;
}

class SignDto {
  @IsIn(['manager', 'employee']) party!: 'manager' | 'employee';
  @IsString() @MinLength(2) name!: string;
}

@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly visibility: VisibilityService,
  ) {}

  private readonly include = {
    employee: { select: { id: true, fullName: true } },
    manager: { select: { id: true, displayName: true } },
    events: {
      orderBy: { at: 'asc' as const },
      include: { byUser: { select: { displayName: true } } },
    },
  };

  private toRecord(r: Prisma.FeedbackRecordGetPayload<{ include: {
    employee: { select: { id: true; fullName: true } };
    manager: { select: { id: true; displayName: true } };
    events: { include: { byUser: { select: { displayName: true } } } };
  } }>) {
    return {
      id: r.id,
      employeeId: r.employeeId,
      employeeName: r.employee.fullName,
      managerId: r.managerId,
      managerName: r.manager.displayName,
      date: r.date.toISOString(),
      topic: r.topic,
      managerNotes: r.managerNotes,
      employeeResponse: r.employeeResponse,
      managerSignedAt: r.managerSignedAt?.toISOString() ?? null,
      managerSignedName: r.managerSignedName,
      employeeSignedAt: r.employeeSignedAt?.toISOString() ?? null,
      employeeSignedName: r.employeeSignedName,
      fullySigned: !!r.managerSignedAt && !!r.employeeSignedAt,
      createdAt: r.createdAt.toISOString(),
      events: r.events.map((e) => ({
        action: e.action,
        by: e.byUser?.displayName ?? null,
        detail: e.detail,
        at: e.at.toISOString(),
      })),
    };
  }

  private isManager(user: AuthUser): boolean {
    return this.visibility.seesAllPerformance(user);
  }

  async list(user: AuthUser, employeeId?: string) {
    // Confidential: only Admin, the subject employee, and the manager who wrote it can see a record.
    const where: Prisma.FeedbackRecordWhereInput = {};
    if (user.role !== Role.ADMIN) {
      where.OR = [{ employeeId: user.employeeId ?? '__none__' }, { managerId: user.id }];
    }
    if (employeeId) where.employeeId = employeeId;
    const rows = await this.prisma.feedbackRecord.findMany({
      where,
      orderBy: { date: 'desc' },
      include: this.include,
    });
    return rows.map((r) => this.toRecord(r));
  }

  async get(user: AuthUser, id: string) {
    const r = await this.prisma.feedbackRecord.findUnique({ where: { id }, include: this.include });
    if (!r) throw new NotFoundException('Feedback record not found.');
    const canView = user.role === Role.ADMIN || r.employeeId === user.employeeId || r.managerId === user.id;
    if (!canView) throw new ForbiddenException('This feedback is confidential.');
    return this.toRecord(r);
  }

  async create(user: AuthUser, dto: CreateFeedbackDto) {
    if (!this.isManager(user)) throw new ForbiddenException('Only a manager can record feedback.');
    const emp = await this.prisma.employee.findUnique({ where: { id: dto.employeeId }, select: { id: true } });
    if (!emp) throw new NotFoundException('Employee not found.');
    const r = await this.prisma.feedbackRecord.create({
      data: {
        employeeId: dto.employeeId,
        managerId: user.id,
        topic: dto.topic.trim(),
        managerNotes: dto.managerNotes.trim(),
        date: dto.date ? new Date(dto.date) : new Date(),
        createdById: user.id,
        events: { create: { action: 'CREATED', byUserId: user.id } },
      },
      include: this.include,
    });
    return this.toRecord(r);
  }

  async edit(user: AuthUser, id: string, dto: EditFeedbackDto) {
    const r = await this.prisma.feedbackRecord.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Feedback record not found.');
    if (!this.isManager(user)) throw new ForbiddenException('Only a manager can edit feedback.');
    if (r.managerSignedAt && r.employeeSignedAt) {
      throw new BadRequestException('This record is fully signed and locked.');
    }
    const detail = [
      dto.topic && dto.topic.trim() !== r.topic ? 'topic' : null,
      dto.managerNotes && dto.managerNotes.trim() !== r.managerNotes ? 'manager notes' : null,
    ].filter(Boolean).join(', ');
    const updated = await this.prisma.feedbackRecord.update({
      where: { id },
      data: {
        topic: dto.topic?.trim(),
        managerNotes: dto.managerNotes?.trim(),
        // A manager edit invalidates a prior manager signature (must re-sign the changed text).
        managerSignedAt: null,
        managerSignedName: null,
        events: { create: { action: 'EDITED', byUserId: user.id, detail: detail || 'edited' } },
      },
      include: this.include,
    });
    return this.toRecord(updated);
  }

  async respond(user: AuthUser, id: string, dto: RespondDto) {
    const r = await this.prisma.feedbackRecord.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Feedback record not found.');
    // Only the subject employee (their login) may add the employee response.
    if (user.employeeId !== r.employeeId) {
      throw new ForbiddenException('Only the employee this feedback is about can respond.');
    }
    const updated = await this.prisma.feedbackRecord.update({
      where: { id },
      data: {
        employeeResponse: dto.employeeResponse.trim(),
        events: { create: { action: 'EMPLOYEE_RESPONDED', byUserId: user.id } },
      },
      include: this.include,
    });
    return this.toRecord(updated);
  }

  async sign(user: AuthUser, id: string, dto: SignDto) {
    const r = await this.prisma.feedbackRecord.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Feedback record not found.');
    const now = new Date();
    if (dto.party === 'manager') {
      if (!this.isManager(user)) throw new ForbiddenException('Only a manager can add the manager signature.');
      const updated = await this.prisma.feedbackRecord.update({
        where: { id },
        data: {
          managerSignedAt: now,
          managerSignedName: dto.name.trim(),
          events: { create: { action: 'MANAGER_SIGNED', byUserId: user.id, detail: dto.name.trim() } },
        },
        include: this.include,
      });
      return this.toRecord(updated);
    }
    // employee signature
    if (user.employeeId !== r.employeeId) {
      throw new ForbiddenException('Only the employee this feedback is about can sign as the employee.');
    }
    const updated = await this.prisma.feedbackRecord.update({
      where: { id },
      data: {
        employeeSignedAt: now,
        employeeSignedName: dto.name.trim(),
        events: { create: { action: 'EMPLOYEE_SIGNED', byUserId: user.id, detail: dto.name.trim() } },
      },
      include: this.include,
    });
    return this.toRecord(updated);
  }
}

@Controller('feedback')
class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('employeeId') employeeId?: string) {
    return this.feedback.list(user, employeeId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.feedback.get(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFeedbackDto) {
    return this.feedback.create(user, dto);
  }

  @Patch(':id')
  edit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: EditFeedbackDto) {
    return this.feedback.edit(user, id, dto);
  }

  @Patch(':id/response')
  respond(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RespondDto) {
    return this.feedback.respond(user, id, dto);
  }

  @Patch(':id/sign')
  sign(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SignDto) {
    return this.feedback.sign(user, id, dto);
  }
}

@Module({
  controllers: [FeedbackController],
  providers: [FeedbackService],
})
export class FeedbackModule {}
