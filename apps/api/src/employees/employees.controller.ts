import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { EmployeesService } from './employees.service';
import { AppraisalService } from './appraisal.service';
import { PeriodsService } from '../periods/periods.service';
import { CreateEmployeeDto, ListEmployeesQuery, UpdateEmployeeDto } from './dto/employee.dto';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { VisibilityService } from '../common/visibility.service';

@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly appraisal: AppraisalService,
    private readonly periods: PeriodsService,
    private readonly visibility: VisibilityService,
  ) {}

  // Viewing is role-scoped (a Junior sees only their own record); create/edit is Admin-only.

  @Get()
  list(@Query() query: ListEmployeesQuery, @CurrentUser() user: AuthUser) {
    return this.employees.list({
      level: query.level,
      active: query.active,
      scope: this.visibility.employeeScope(user),
    });
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateEmployeeDto) {
    return this.employees.create(dto);
  }

  @Get(':id')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    this.visibility.assertCanViewEmployee(user, id);
    return this.employees.get(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateEmployeeDto) {
    return this.employees.update(id, dto);
  }

  @Get(':id/appraisal')
  getAppraisal(
    @Param('id') id: string,
    @Query('year', new ParseIntPipe({ optional: true })) year: number | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    this.visibility.assertCanViewEmployee(user, id);
    const fiscalYear = year ?? new Date().getUTCFullYear();
    return this.appraisal.getEmployeeAppraisal(id, fiscalYear);
  }

  @Get(':id/periods')
  listPeriods(
    @Param('id') id: string,
    @Query('year', new ParseIntPipe({ optional: true })) year: number | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    this.visibility.assertCanViewEmployee(user, id);
    const fiscalYear = year ?? new Date().getUTCFullYear();
    return this.periods.listEmployeePeriods(id, fiscalYear);
  }
}
