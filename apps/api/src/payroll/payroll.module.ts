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
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

/** Decimal | number | null -> number (treats null/undefined as 0). */
const num = (v: Prisma.Decimal | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number(v);

/** Round to 2 decimal places. */
const round2 = (n: number): number => Math.round(n * 100) / 100;

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const monthName = (m: number): string | null =>
  m >= 1 && m <= 12 ? MONTH_NAMES[m - 1] : null;

/** Statutory constants for the Indian payroll rules applied here. */
const EPF_RATE = 0.12; // employee provident-fund contribution
const EPF_WAGE_CAP = 15000; // PF is computed on basic+DA capped at this monthly wage
const ESIC_RATE = 0.0075; // employee ESIC contribution
const ESIC_GROSS_CEILING = 21000; // ESIC applies only when gross is at or below this

class SalaryStructureDto {
  @IsString() employeeId!: string;
  @IsNumber() @Min(0) basicDa!: number;
  @IsNumber() @Min(0) hra!: number;
  @IsNumber() @Min(0) conveyance!: number;
  @IsNumber() @Min(0) medical!: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsString() bankName?: string;
  @IsOptional() @IsString() branch?: string;
  @IsOptional() @IsString() ifsc?: string;
  @IsOptional() @IsString() accountNo?: string;
}

class StatementDto {
  @IsString() employeeId!: string;
  @IsInt() @Min(2000) @Max(2100) year!: number;
  @IsInt() @Min(1) @Max(12) month!: number;
  @IsNumber() @Min(0) @Max(31) payDays!: number;
  @IsOptional() @IsNumber() @Min(1) @Max(31) monthDays?: number;
  @IsOptional() @IsNumber() @Min(0) tds?: number;
  @IsOptional() @IsNumber() @Min(0) pt?: number;
  @IsOptional() @IsNumber() @Min(0) lwf?: number;
  @IsOptional() @IsNumber() @Min(0) advance?: number;
}

@Injectable()
export class PayrollService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Salary structure -------------------------------------------------

  async getStructure(employeeId: string) {
    if (!employeeId) throw new BadRequestException('employeeId is required.');
    const s = await this.prisma.salaryStructure.findUnique({ where: { employeeId } });
    if (!s) return null;
    const basicDa = num(s.basicDa);
    const hra = num(s.hra);
    const conveyance = num(s.conveyance);
    const medical = num(s.medical);
    return {
      id: s.id,
      employeeId: s.employeeId,
      basicDa,
      hra,
      conveyance,
      medical,
      gross: round2(basicDa + hra + conveyance + medical),
      currency: s.currency,
      bankName: s.bankName,
      branch: s.branch,
      ifsc: s.ifsc,
      accountNo: s.accountNo,
      updatedAt: s.updatedAt.toISOString(),
    };
  }

  async upsertStructure(dto: SalaryStructureDto) {
    const emp = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      select: { id: true },
    });
    if (!emp) throw new NotFoundException('Employee not found.');

    const writable = {
      basicDa: dto.basicDa,
      hra: dto.hra,
      conveyance: dto.conveyance,
      medical: dto.medical,
      currency: dto.currency?.trim() || 'INR',
      bankName: dto.bankName?.trim() || null,
      branch: dto.branch?.trim() || null,
      ifsc: dto.ifsc?.trim() || null,
      accountNo: dto.accountNo?.trim() || null,
    };
    await this.prisma.salaryStructure.upsert({
      where: { employeeId: dto.employeeId },
      create: { employeeId: dto.employeeId, ...writable },
      update: writable,
    });
    // Return the response in the same shape as GET, including computed gross.
    return this.getStructure(dto.employeeId);
  }

  // ---- Statements -------------------------------------------------------

  async listStatements(employeeId: string, year?: number) {
    if (!employeeId) throw new BadRequestException('employeeId is required.');
    const where: Prisma.SalaryStatementWhereInput = { employeeId };
    if (year) where.year = year;
    const rows = await this.prisma.salaryStatement.findMany({
      where,
      orderBy: [{ year: 'desc' }, { month: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((r) => this.toStatementRecord(r));
  }

  /**
   * Compute a monthly statement from the employee's salary structure.
   * Pure (no DB writes); used by both preview and save.
   */
  private async compute(dto: StatementDto) {
    const structure = await this.prisma.salaryStructure.findUnique({
      where: { employeeId: dto.employeeId },
    });
    if (!structure) throw new BadRequestException('Set the salary structure first');

    const monthDays = dto.monthDays && dto.monthDays > 0 ? dto.monthDays : 24;
    const ratio = Math.min(1, Math.max(0, dto.payDays / monthDays));

    const basicDa = round2(num(structure.basicDa) * ratio);
    const hra = round2(num(structure.hra) * ratio);
    const conveyance = round2(num(structure.conveyance) * ratio);
    const medical = round2(num(structure.medical) * ratio);
    const grossEarned = round2(basicDa + hra + conveyance + medical);

    const epf = round2(EPF_RATE * Math.min(basicDa, EPF_WAGE_CAP));
    const esic = grossEarned <= ESIC_GROSS_CEILING ? round2(ESIC_RATE * grossEarned) : 0;
    const tds = round2(dto.tds ?? 0);
    const pt = round2(dto.pt ?? 0);
    const lwf = round2(dto.lwf ?? 0);
    const advance = round2(dto.advance ?? 0);

    const totalDeduction = round2(epf + esic + tds + pt + lwf + advance);
    const netPay = round2(grossEarned - totalDeduction);

    return {
      employeeId: dto.employeeId,
      year: dto.year,
      month: dto.month,
      monthName: monthName(dto.month),
      monthDays,
      payDays: dto.payDays,
      basicDa,
      hra,
      conveyance,
      medical,
      grossEarned,
      epf,
      esic,
      tds,
      pt,
      lwf,
      advance,
      totalDeduction,
      netPay,
    };
  }

  /** Compute and return a statement WITHOUT persisting it. */
  preview(dto: StatementDto) {
    return this.compute(dto);
  }

  /** Compute the statement and upsert it (unique employeeId+year+month). */
  async saveStatement(user: AuthUser, dto: StatementDto) {
    const c = await this.compute(dto);
    const data = {
      monthDays: c.monthDays,
      payDays: c.payDays,
      basicDa: c.basicDa,
      hra: c.hra,
      conveyance: c.conveyance,
      medical: c.medical,
      grossEarned: c.grossEarned,
      epf: c.epf,
      esic: c.esic,
      tds: c.tds,
      pt: c.pt,
      lwf: c.lwf,
      advance: c.advance,
      totalDeduction: c.totalDeduction,
      netPay: c.netPay,
    };
    const saved = await this.prisma.salaryStatement.upsert({
      where: {
        employeeId_year_month: {
          employeeId: dto.employeeId,
          year: dto.year,
          month: dto.month,
        },
      },
      create: {
        employeeId: dto.employeeId,
        year: dto.year,
        month: dto.month,
        createdById: user.id,
        ...data,
      },
      update: { ...data, createdById: user.id },
    });
    return this.toStatementRecord(saved);
  }

  async removeStatement(id: string) {
    try {
      await this.prisma.salaryStatement.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Salary statement not found.');
    }
    return { ok: true };
  }

  private toStatementRecord(s: {
    id: string; employeeId: string; year: number; month: number; monthDays: number;
    payDays: Prisma.Decimal; basicDa: Prisma.Decimal; hra: Prisma.Decimal;
    conveyance: Prisma.Decimal; medical: Prisma.Decimal; grossEarned: Prisma.Decimal;
    epf: Prisma.Decimal; esic: Prisma.Decimal; tds: Prisma.Decimal; pt: Prisma.Decimal;
    lwf: Prisma.Decimal; advance: Prisma.Decimal; totalDeduction: Prisma.Decimal;
    netPay: Prisma.Decimal; note: string | null; createdById: string | null; createdAt: Date;
  }) {
    return {
      id: s.id,
      employeeId: s.employeeId,
      year: s.year,
      month: s.month,
      monthName: monthName(s.month),
      monthDays: s.monthDays,
      payDays: num(s.payDays),
      basicDa: num(s.basicDa),
      hra: num(s.hra),
      conveyance: num(s.conveyance),
      medical: num(s.medical),
      grossEarned: num(s.grossEarned),
      epf: num(s.epf),
      esic: num(s.esic),
      tds: num(s.tds),
      pt: num(s.pt),
      lwf: num(s.lwf),
      advance: num(s.advance),
      totalDeduction: num(s.totalDeduction),
      netPay: num(s.netPay),
      note: s.note,
      createdById: s.createdById,
      createdAt: s.createdAt.toISOString(),
    };
  }
}

// Entire module is administrator-only — it carries salary and bank data.
@Controller('payroll')
@Roles(Role.ADMIN)
class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Get('structure')
  getStructure(@Query('employeeId') employeeId: string) {
    return this.payroll.getStructure(employeeId);
  }

  @Put('structure')
  upsertStructure(@Body() dto: SalaryStructureDto) {
    return this.payroll.upsertStructure(dto);
  }

  @Get('statements')
  listStatements(@Query('employeeId') employeeId: string, @Query('year') year?: string) {
    return this.payroll.listStatements(employeeId, year ? Number(year) : undefined);
  }

  @Post('preview')
  preview(@Body() dto: StatementDto) {
    return this.payroll.preview(dto);
  }

  @Post('statements')
  saveStatement(@CurrentUser() user: AuthUser, @Body() dto: StatementDto) {
    return this.payroll.saveStatement(user, dto);
  }

  @Delete('statements/:id')
  removeStatement(@Param('id') id: string) {
    return this.payroll.removeStatement(id);
  }
}

@Module({
  controllers: [PayrollController],
  providers: [PayrollService],
})
export class PayrollModule {}
