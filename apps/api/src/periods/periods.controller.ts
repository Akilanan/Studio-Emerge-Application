import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PeriodsService } from './periods.service';
import { EvaluationsService } from './evaluations.service';
import { CreatePeriodDto, CreateEvaluationDto, SecondaryEntryDto } from './dto';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

@Controller('periods')
export class PeriodsController {
  constructor(
    private readonly periods: PeriodsService,
    private readonly evaluations: EvaluationsService,
  ) {}

  @Post()
  @Roles(Role.ADMIN, Role.SENIOR)
  create(@Body() dto: CreatePeriodDto) {
    return this.periods.createPeriod(dto);
  }

  // Viewing a period is allowed for any signed-in role.
  @Get(':id')
  detail(@Param('id') id: string) {
    return this.periods.getPeriodDetail(id);
  }

  @Post(':id/evaluations')
  @Roles(Role.ADMIN, Role.SENIOR)
  addEvaluation(@Param('id') id: string, @Body() dto: CreateEvaluationDto, @CurrentUser() user: AuthUser) {
    return this.evaluations.createEvaluation(id, dto, user);
  }

  @Post(':id/secondary')
  @Roles(Role.ADMIN, Role.SENIOR)
  addSecondary(@Param('id') id: string, @Body() dto: SecondaryEntryDto) {
    return this.periods.upsertSecondaryEntry(id, dto);
  }
}
