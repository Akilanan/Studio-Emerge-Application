import { Body, Controller, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { RubricService } from './rubric.service';
import { CreateRubricVersionDto } from './dto';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

@Controller('rubric')
class RubricController {
  constructor(private readonly rubric: RubricService) {}

  @Get('active')
  active() {
    return this.rubric.getActive();
  }

  // Viewing the rubric (active + versions) is allowed for any signed-in role.
  @Get('versions')
  versions() {
    return this.rubric.listVersions();
  }

  @Get('versions/:id')
  one(@Param('id') id: string) {
    return this.rubric.getOne(id);
  }

  // Editing the rubric (new version / activate) is Admin + Senior.
  @Post('versions')
  @Roles(Role.ADMIN, Role.SENIOR)
  create(@Body() dto: CreateRubricVersionDto, @CurrentUser() user: AuthUser) {
    return this.rubric.createVersion(dto, user.id);
  }

  @Patch('versions/:id/activate')
  @Roles(Role.ADMIN, Role.SENIOR)
  activate(@Param('id') id: string) {
    return this.rubric.activate(id);
  }
}

@Module({
  controllers: [RubricController],
  providers: [RubricService],
  exports: [RubricService],
})
export class RubricModule {}
