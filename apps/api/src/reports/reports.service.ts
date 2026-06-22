import { Injectable } from '@nestjs/common';
import { DetailerLevel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppraisalService } from '../employees/appraisal.service';
import { VisibilityService } from '../common/visibility.service';
import type { AuthUser } from '../common/current-user.decorator';

export interface YearlyReportRow {
  employeeId: string;
  fullName: string;
  employeeCode: string;
  detailerLevel: DetailerLevel;
  yearlyTotal: number;
  yearlyMax: number;
  shopAverage: number | null;
  secondaryAverage: number | null;
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appraisal: AppraisalService,
    private readonly visibility: VisibilityService,
  ) {}

  async yearly(year: number, user: AuthUser): Promise<{ year: number; rows: YearlyReportRow[] }> {
    const employees = await this.prisma.employee.findMany({
      where: { isActive: true, ...this.visibility.employeeScope(user) },
      orderBy: { fullName: 'asc' },
    });

    const rows: YearlyReportRow[] = [];
    for (const e of employees) {
      const a = await this.appraisal.getEmployeeAppraisal(e.id, year);
      rows.push({
        employeeId: e.id,
        fullName: e.fullName,
        employeeCode: e.employeeCode,
        detailerLevel: e.detailerLevel,
        yearlyTotal: a.yearly.total,
        yearlyMax: a.yearly.max,
        shopAverage: a.yearly.shopAverage,
        secondaryAverage: a.yearly.secondaryAverage,
      });
    }
    return { year, rows };
  }
}
