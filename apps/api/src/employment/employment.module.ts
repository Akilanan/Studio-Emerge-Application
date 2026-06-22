import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { EmploymentEventType, EmploymentStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

const num = (v: Prisma.Decimal | number | null | undefined): number | null =>
  v == null ? null : typeof v === 'number' ? v : Number(v);

/** Event types that imply a change to the employee's lifecycle status. */
const STATUS_FROM_EVENT: Partial<Record<EmploymentEventType, EmploymentStatus>> = {
  PROBATION_START: EmploymentStatus.PROBATION,
  CONFIRMATION: EmploymentStatus.CONFIRMED,
  PROBATION_END: EmploymentStatus.CONFIRMED,
  NOTICE: EmploymentStatus.NOTICE,
  EXIT: EmploymentStatus.EXITED,
};

class CreateEmploymentEventDto {
  @IsString() employeeId!: string;
  @IsEnum(EmploymentEventType) type!: EmploymentEventType;
  @IsDateString() effectiveDate!: string;
  @IsOptional() @IsNumber() @Min(0) amount?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() notes?: string;
}

@Injectable()
export class EmploymentService {
  constructor(private readonly prisma: PrismaService) {}

  private toRecord(e: Prisma.EmploymentEventGetPayload<{ include: { recordedBy: { select: { displayName: true } } } }>) {
    return {
      id: e.id,
      employeeId: e.employeeId,
      type: e.type,
      effectiveDate: e.effectiveDate.toISOString().slice(0, 10),
      amount: num(e.amount),
      currency: e.currency,
      title: e.title,
      notes: e.notes,
      recordedBy: e.recordedBy?.displayName ?? null,
      createdAt: e.createdAt.toISOString(),
    };
  }

  async listForEmployee(employeeId: string) {
    const rows = await this.prisma.employmentEvent.findMany({
      where: { employeeId },
      orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
      include: { recordedBy: { select: { displayName: true } } },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async create(user: AuthUser, dto: CreateEmploymentEventDto) {
    const emp = await this.prisma.employee.findUnique({ where: { id: dto.employeeId }, select: { id: true } });
    if (!emp) throw new NotFoundException('Employee not found.');

    const created = await this.prisma.$transaction(async (tx) => {
      const event = await tx.employmentEvent.create({
        data: {
          employeeId: dto.employeeId,
          type: dto.type,
          effectiveDate: new Date(dto.effectiveDate),
          amount: dto.amount ?? null,
          currency: dto.currency?.trim() || 'INR',
          title: dto.title?.trim() || null,
          notes: dto.notes?.trim() || null,
          recordedById: user.id,
        },
        include: { recordedBy: { select: { displayName: true } } },
      });
      // Keep the employee's lifecycle status in sync with the event, if applicable.
      const nextStatus = STATUS_FROM_EVENT[dto.type];
      if (nextStatus) {
        await tx.employee.update({ where: { id: dto.employeeId }, data: { employmentStatus: nextStatus } });
      }
      return event;
    });
    return this.toRecord(created);
  }

  async remove(id: string) {
    try {
      await this.prisma.employmentEvent.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Employment event not found.');
    }
    return { ok: true };
  }

  /** Current HR snapshot for an employee: lifecycle status + latest salary. */
  async summary(employeeId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, fullName: true, employmentStatus: true, joinDate: true },
    });
    if (!employee) throw new NotFoundException('Employee not found.');
    const latestSalary = await this.prisma.employmentEvent.findFirst({
      where: { employeeId, type: EmploymentEventType.SALARY_REVISION },
      orderBy: { effectiveDate: 'desc' },
    });
    return {
      employeeId,
      employmentStatus: employee.employmentStatus,
      joinDate: employee.joinDate ? employee.joinDate.toISOString().slice(0, 10) : null,
      currentSalary: latestSalary
        ? { amount: num(latestSalary.amount), currency: latestSalary.currency, since: latestSalary.effectiveDate.toISOString().slice(0, 10) }
        : null,
    };
  }
}

// Entire module is administrator-only — it carries salary and HR data.
@Controller('employment')
@Roles(Role.ADMIN)
class EmploymentController {
  constructor(private readonly employment: EmploymentService) {}

  @Get('events')
  list(@Query('employeeId') employeeId: string) {
    return this.employment.listForEmployee(employeeId);
  }

  @Get('summary')
  summary(@Query('employeeId') employeeId: string) {
    return this.employment.summary(employeeId);
  }

  @Post('events')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateEmploymentEventDto) {
    return this.employment.create(user, dto);
  }

  @Delete('events/:id')
  remove(@Param('id') id: string) {
    return this.employment.remove(id);
  }
}

@Module({
  controllers: [EmploymentController],
  providers: [EmploymentService],
})
export class EmploymentModule {}
