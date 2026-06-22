import { Body, Controller, Delete, Param, Patch } from '@nestjs/common';
import { Role } from '@prisma/client';
import { EvaluationsService } from './evaluations.service';
import { UpdateEvaluationDto } from './dto';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

@Controller('evaluations')
export class EvaluationsController {
  constructor(private readonly evaluations: EvaluationsService) {}

  @Patch(':id')
  @Roles(Role.ADMIN, Role.SENIOR)
  update(@Param('id') id: string, @Body() dto: UpdateEvaluationDto, @CurrentUser() user: AuthUser) {
    return this.evaluations.updateEvaluation(id, dto, user);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.SENIOR)
  remove(@Param('id') id: string) {
    return this.evaluations.deleteEvaluation(id);
  }
}
