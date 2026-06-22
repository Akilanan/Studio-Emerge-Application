import { Module } from '@nestjs/common';
import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';

class CreateProjectDto {
  @IsString() @MinLength(1) name!: string;
  @IsString() @MinLength(1) code!: string;
  @IsOptional() @IsString() client?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class UpdateProjectDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsString() @MinLength(1) code?: string;
  @IsOptional() @IsString() client?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

@Controller('projects')
class ProjectsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list() {
    return this.prisma.project.findMany({ orderBy: { name: 'asc' } });
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateProjectDto) {
    return this.prisma.project.create({
      data: { name: dto.name, code: dto.code, client: dto.client ?? null, isActive: dto.isActive ?? true },
    });
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateProjectDto) {
    return this.prisma.project.update({
      where: { id },
      data: {
        name: dto.name,
        code: dto.code,
        client: dto.client,
        isActive: dto.isActive,
      },
    });
  }
}

@Module({
  controllers: [ProjectsController],
})
export class ProjectsModule {}
