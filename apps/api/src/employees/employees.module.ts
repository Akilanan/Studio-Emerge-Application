import { Module } from '@nestjs/common';
import { EmployeesService } from './employees.service';
import { AppraisalService } from './appraisal.service';
import { EmployeesController } from './employees.controller';
import { PeriodsModule } from '../periods/periods.module';

@Module({
  imports: [PeriodsModule],
  controllers: [EmployeesController],
  providers: [EmployeesService, AppraisalService],
  exports: [EmployeesService, AppraisalService],
})
export class EmployeesModule {}
