import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';

/** Allowed lifecycle states for a forthcoming project. */
const PROJECT_STATUSES = ['PLANNING', 'PROPOSED', 'APPROVED', 'SCHEDULED', 'ARCHIVED'] as const;

class CreateUpcomingDto {
  @IsString() @MinLength(2) title!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsIn(PROJECT_STATUSES) status?: string;
}

class UpdateUpcomingDto {
  @IsOptional() @IsString() @MinLength(2) title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsIn(PROJECT_STATUSES) status?: string;
}

class CreateIdeaDto {
  @IsString() @MinLength(1) content!: string;
}

const ideaInclude = {
  ideas: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.UpcomingProjectInclude;

type ProjectWithIdeas = Prisma.UpcomingProjectGetPayload<{
  include: { ideas: { orderBy: { createdAt: 'asc' } } };
}>;

@Injectable()
export class UpcomingService {
  constructor(private readonly prisma: PrismaService) {}

  private toProject(p: ProjectWithIdeas) {
    return {
      id: p.id,
      title: p.title,
      description: p.description,
      status: p.status,
      createdById: p.createdById,
      createdAt: p.createdAt.toISOString(),
      ideaCount: p.ideas.length,
      ideas: p.ideas.map((i) => ({
        id: i.id,
        content: i.content,
        byName: i.byName,
        createdAt: i.createdAt.toISOString(),
      })),
    };
  }

  async list() {
    const rows = await this.prisma.upcomingProject.findMany({
      orderBy: { createdAt: 'desc' },
      include: ideaInclude,
    });
    return rows.map((p) => this.toProject(p));
  }

  async get(id: string) {
    const p = await this.prisma.upcomingProject.findUnique({
      where: { id },
      include: ideaInclude,
    });
    if (!p) throw new NotFoundException('Upcoming project not found.');
    return this.toProject(p);
  }

  async create(user: AuthUser, dto: CreateUpcomingDto) {
    const p = await this.prisma.upcomingProject.create({
      data: {
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        status: dto.status ?? 'PLANNING',
        createdById: user.id,
      },
      include: ideaInclude,
    });
    return this.toProject(p);
  }

  async update(id: string, dto: UpdateUpcomingDto) {
    const existing = await this.prisma.upcomingProject.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Upcoming project not found.');
    const p = await this.prisma.upcomingProject.update({
      where: { id },
      data: {
        title: dto.title?.trim(),
        description: dto.description === undefined ? undefined : dto.description.trim() || null,
        status: dto.status,
      },
      include: ideaInclude,
    });
    return this.toProject(p);
  }

  async remove(id: string) {
    const existing = await this.prisma.upcomingProject.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Upcoming project not found.');
    // ProjectIdea cascades on delete (see schema), so child ideas are removed with the project.
    await this.prisma.upcomingProject.delete({ where: { id } });
    return { ok: true };
  }

  /** Any signed-in user may contribute an idea/input to a forthcoming project. */
  async addIdea(user: AuthUser, id: string, dto: CreateIdeaDto) {
    const existing = await this.prisma.upcomingProject.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Upcoming project not found.');
    await this.prisma.projectIdea.create({
      data: {
        upcomingProjectId: id,
        byUserId: user.id,
        byName: user.displayName,
        content: dto.content.trim(),
      },
    });
    // Return the refreshed project so the board can re-render with the new idea in place.
    return this.get(id);
  }

  /** Curate (remove) an idea. The project is returned so the caller sees the updated board. */
  async removeIdea(ideaId: string) {
    const idea = await this.prisma.projectIdea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException('Idea not found.');
    await this.prisma.projectIdea.delete({ where: { id: ideaId } });
    return this.get(idea.upcomingProjectId);
  }
}

@Controller('upcoming')
class UpcomingController {
  constructor(private readonly upcoming: UpcomingService) {}

  @Get()
  list() {
    return this.upcoming.list();
  }

  // Curating an idea lives at /upcoming/ideas/:ideaId; declare it before ':id'
  // so it is not shadowed by the single-project route.
  @Delete('ideas/:ideaId')
  @Roles(Role.ADMIN, Role.SENIOR)
  removeIdea(@Param('ideaId') ideaId: string) {
    return this.upcoming.removeIdea(ideaId);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.upcoming.get(id);
  }

  @Post()
  @Roles(Role.ADMIN, Role.SENIOR)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUpcomingDto) {
    return this.upcoming.create(user, dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.SENIOR)
  update(@Param('id') id: string, @Body() dto: UpdateUpcomingDto) {
    return this.upcoming.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.upcoming.remove(id);
  }

  // Any authenticated role may submit an idea/input to plan the project.
  @Post(':id/ideas')
  addIdea(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateIdeaDto) {
    return this.upcoming.addIdea(user, id, dto);
  }
}

@Module({
  controllers: [UpcomingController],
  providers: [UpcomingService],
})
export class UpcomingModule {}
