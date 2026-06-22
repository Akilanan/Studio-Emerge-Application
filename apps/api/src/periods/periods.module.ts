import { Module } from '@nestjs/common';
import { PeriodsService } from './periods.service';
import { EvaluationsService } from './evaluations.service';
import { PeriodsController } from './periods.controller';
import { EvaluationsController } from './evaluations.controller';

@Module({
  controllers: [PeriodsController, EvaluationsController],
  providers: [PeriodsService, EvaluationsService],
  exports: [PeriodsService, EvaluationsService],
})
export class PeriodsModule {}
