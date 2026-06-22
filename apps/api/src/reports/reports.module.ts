import {
  Controller,
  Get,
  Module,
  Param,
  ParseIntPipe,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ReportsService } from './reports.service';
import { ExcelService } from './excel.service';
import { EmployeesModule } from '../employees/employees.module';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { VisibilityService } from '../common/visibility.service';

@Controller()
class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly excel: ExcelService,
    private readonly visibility: VisibilityService,
  ) {}

  // Reports/exports are role-scoped: a Junior only sees/exports their own record.
  @Get('reports/yearly')
  yearly(
    @CurrentUser() user: AuthUser,
    @Query('year', new ParseIntPipe({ optional: true })) year?: number,
  ) {
    return this.reports.yearly(year ?? new Date().getUTCFullYear(), user);
  }

  @Get('exports/employee/:id.xlsx')
  async export(
    @Param('id') id: string,
    @Query('year', new ParseIntPipe({ optional: true })) year: number | undefined,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    this.visibility.assertCanViewEmployee(user, id);
    const { buffer, filename } = await this.excel.employeeWorkbook(
      id,
      year ?? new Date().getUTCFullYear(),
    );
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }
}

@Module({
  imports: [EmployeesModule],
  controllers: [ReportsController],
  providers: [ReportsService, ExcelService],
})
export class ReportsModule {}
