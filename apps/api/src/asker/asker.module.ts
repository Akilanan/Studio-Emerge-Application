import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsNumber, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { Prisma, Role } from '@prisma/client';
import {
  ASKER_GRADE_LABELS,
  ASKER_PARAMETERS,
  averageSubCriteria,
  gradeAsker,
  type AskerParameter,
} from '@detailer/scoring';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';
import { VisibilityService } from '../common/visibility.service';

const PARAMS = ASKER_PARAMETERS as readonly AskerParameter[];

class SubScoreDto {
  @IsIn(PARAMS as unknown as string[]) parameter!: AskerParameter;
  @IsString() label!: string;
  @IsNumber() @Min(1) @Max(5) score!: number;
}

class CreateAskerDto {
  @IsString() employeeId!: string;
  @IsOptional() @IsString() department?: string;
  @IsOptional() @IsString() periodLabel?: string;
  @IsOptional() @IsString() reviewDate?: string;
  // Direct parameter scores (1-5). Used when a parameter has no sub-criteria.
  @IsOptional() @IsNumber() @Min(1) @Max(5) attitude?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(5) skills?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(5) knowledge?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(5) execution?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(5) results?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => SubScoreDto) subScores?: SubScoreDto[];
  @IsOptional() @IsString() notes?: string;
  // Per-parameter feedback ("feedback under each ASKER cell").
  @IsOptional() @IsString() attitudeNote?: string;
  @IsOptional() @IsString() skillsNote?: string;
  @IsOptional() @IsString() knowledgeNote?: string;
  @IsOptional() @IsString() executionNote?: string;
  @IsOptional() @IsString() resultsNote?: string;
}

class UpdateAskerDto {
  @IsOptional() @IsString() department?: string;
  @IsOptional() @IsString() periodLabel?: string;
  @IsOptional() @IsString() reviewDate?: string;
  @IsOptional() @IsNumber() @Min(1) @Max(5) attitude?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(5) skills?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(5) knowledge?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(5) execution?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(5) results?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => SubScoreDto) subScores?: SubScoreDto[];
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() attitudeNote?: string;
  @IsOptional() @IsString() skillsNote?: string;
  @IsOptional() @IsString() knowledgeNote?: string;
  @IsOptional() @IsString() executionNote?: string;
  @IsOptional() @IsString() resultsNote?: string;
}

type ReviewWith = Prisma.AskerReviewGetPayload<{
  include: {
    employee: { select: { id: true; fullName: true; detailerLevel: true } };
    manager: { select: { id: true; displayName: true } };
    subScores: true;
  };
}>;

@Injectable()
export class AskerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly visibility: VisibilityService,
  ) {}

  private readonly include = {
    employee: { select: { id: true, fullName: true, detailerLevel: true } },
    manager: { select: { id: true, displayName: true } },
    subScores: true,
  } as const;

  private isManager(user: AuthUser): boolean {
    return this.visibility.seesAllPerformance(user);
  }

  private toRecord(r: ReviewWith) {
    return {
      id: r.id,
      employeeId: r.employeeId,
      employeeName: r.employee.fullName,
      detailerLevel: r.employee.detailerLevel,
      managerId: r.managerId,
      managerName: r.manager.displayName,
      department: r.department,
      periodLabel: r.periodLabel,
      reviewDate: r.reviewDate.toISOString(),
      attitude: r.attitude,
      skills: r.skills,
      knowledge: r.knowledge,
      execution: r.execution,
      results: r.results,
      total: r.total,
      grade: r.grade,
      gradeLabel: ASKER_GRADE_LABELS[r.grade],
      notes: r.notes,
      feedback: {
        attitude: r.attitudeNote,
        skills: r.skillsNote,
        knowledge: r.knowledgeNote,
        execution: r.executionNote,
        results: r.resultsNote,
      },
      subScores: r.subScores.map((s) => ({ parameter: s.parameter as AskerParameter, label: s.label, score: s.score })),
      createdAt: r.createdAt.toISOString(),
    };
  }

  /** Map the five per-parameter feedback DTO fields to Prisma columns (trim → null). */
  private feedbackData(dto: { attitudeNote?: string; skillsNote?: string; knowledgeNote?: string; executionNote?: string; resultsNote?: string }, partial: boolean) {
    const v = (s: string | undefined) => (partial && s === undefined ? undefined : s?.trim() || null);
    return {
      attitudeNote: v(dto.attitudeNote),
      skillsNote: v(dto.skillsNote),
      knowledgeNote: v(dto.knowledgeNote),
      executionNote: v(dto.executionNote),
      resultsNote: v(dto.resultsNote),
    };
  }

  /**
   * Resolve the five parameter scores: a parameter with sub-criteria gets the
   * rounded average; otherwise it uses the directly-entered value (or the existing
   * one on edit). Then compute total + grade with the verified scoring engine.
   */
  private resolve(
    dto: CreateAskerDto | UpdateAskerDto,
    existing?: { attitude: number; skills: number; knowledge: number; execution: number; results: number },
  ) {
    const byParam = new Map<AskerParameter, number[]>();
    for (const s of dto.subScores ?? []) {
      const list = byParam.get(s.parameter) ?? [];
      list.push(s.score);
      byParam.set(s.parameter, list);
    }
    const scores = {} as Record<AskerParameter, number>;
    for (const p of PARAMS) {
      const subs = byParam.get(p);
      if (subs && subs.length) scores[p] = averageSubCriteria(subs);
      else if (dto[p] != null) scores[p] = dto[p] as number;
      else if (existing) scores[p] = existing[p];
      else throw new BadRequestException(`Missing score for "${p}".`);
    }
    const graded = gradeAsker(scores);
    return { scores, total: graded.total, grade: graded.grade };
  }

  async list(user: AuthUser, employeeId?: string) {
    // Confidential: only Admin, the subject employee, and the authoring manager can see a review.
    const where: Prisma.AskerReviewWhereInput = {};
    if (user.role !== Role.ADMIN) {
      where.OR = [{ employeeId: user.employeeId ?? '__none__' }, { managerId: user.id }];
    }
    if (employeeId) where.employeeId = employeeId;
    const rows = await this.prisma.askerReview.findMany({
      where,
      orderBy: { reviewDate: 'desc' },
      include: this.include,
    });
    return rows.map((r) => this.toRecord(r));
  }

  async get(user: AuthUser, id: string) {
    const r = await this.prisma.askerReview.findUnique({ where: { id }, include: this.include });
    if (!r) throw new NotFoundException('Appraisal not found.');
    const canView = user.role === Role.ADMIN || r.employeeId === user.employeeId || r.managerId === user.id;
    if (!canView) throw new ForbiddenException('This appraisal is confidential.');
    return this.toRecord(r);
  }

  async create(user: AuthUser, dto: CreateAskerDto) {
    if (!this.isManager(user)) throw new ForbiddenException('Only a manager can record an ASKER appraisal.');
    const emp = await this.prisma.employee.findUnique({ where: { id: dto.employeeId }, select: { id: true } });
    if (!emp) throw new NotFoundException('Employee not found.');
    const { scores, total, grade } = this.resolve(dto);
    const r = await this.prisma.askerReview.create({
      data: {
        employeeId: dto.employeeId,
        managerId: user.id,
        department: dto.department?.trim() || null,
        periodLabel: dto.periodLabel?.trim() || null,
        reviewDate: dto.reviewDate ? new Date(dto.reviewDate) : new Date(),
        attitude: scores.attitude,
        skills: scores.skills,
        knowledge: scores.knowledge,
        execution: scores.execution,
        results: scores.results,
        total,
        grade,
        notes: dto.notes?.trim() || null,
        ...this.feedbackData(dto, false),
        createdById: user.id,
        subScores: { create: (dto.subScores ?? []).map((s) => ({ parameter: s.parameter, label: s.label.trim(), score: s.score })) },
      },
      include: this.include,
    });
    return this.toRecord(r);
  }

  async update(user: AuthUser, id: string, dto: UpdateAskerDto) {
    const existing = await this.prisma.askerReview.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Appraisal not found.');
    if (!this.isManager(user)) throw new ForbiddenException('Only a manager can edit an appraisal.');
    const { scores, total, grade } = this.resolve(dto, existing);
    // If sub-scores were supplied, replace them wholesale.
    const replaceSubs = dto.subScores !== undefined;
    const r = await this.prisma.askerReview.update({
      where: { id },
      data: {
        department: dto.department === undefined ? undefined : dto.department?.trim() || null,
        periodLabel: dto.periodLabel === undefined ? undefined : dto.periodLabel?.trim() || null,
        reviewDate: dto.reviewDate ? new Date(dto.reviewDate) : undefined,
        attitude: scores.attitude,
        skills: scores.skills,
        knowledge: scores.knowledge,
        execution: scores.execution,
        results: scores.results,
        total,
        grade,
        notes: dto.notes === undefined ? undefined : dto.notes?.trim() || null,
        ...this.feedbackData(dto, true),
        ...(replaceSubs
          ? { subScores: { deleteMany: {}, create: (dto.subScores ?? []).map((s) => ({ parameter: s.parameter, label: s.label.trim(), score: s.score })) } }
          : {}),
      },
      include: this.include,
    });
    return this.toRecord(r);
  }

  async remove(user: AuthUser, id: string) {
    const existing = await this.prisma.askerReview.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Appraisal not found.');
    const canDelete = user.role === Role.ADMIN || existing.managerId === user.id;
    if (!canDelete) throw new ForbiddenException('Only the authoring manager or an admin can delete this appraisal.');
    await this.prisma.askerReview.delete({ where: { id } });
    return { ok: true };
  }
}

@Controller('asker')
class AskerController {
  constructor(private readonly asker: AskerService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('employeeId') employeeId?: string) {
    return this.asker.list(user, employeeId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.asker.get(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAskerDto) {
    return this.asker.create(user, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateAskerDto) {
    return this.asker.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.asker.remove(user, id);
  }
}

@Module({
  controllers: [AskerController],
  providers: [AskerService],
})
export class AskerModule {}
