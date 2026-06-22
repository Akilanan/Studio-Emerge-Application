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
  Query,
} from '@nestjs/common';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { Prisma, Role, SalesStage } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

const OPEN_STAGES: SalesStage[] = [SalesStage.NEW, SalesStage.QUALIFIED, SalesStage.QUOTED];
const num = (v: Prisma.Decimal | number | null | undefined): number | null =>
  v == null ? null : typeof v === 'number' ? v : Number(v);

class CreateOpportunityDto {
  @IsString() @MinLength(2) title!: string;
  @IsOptional() @IsString() client?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsEmail() contactEmail?: string;
  @IsOptional() @IsNumber() @Min(0) estimatedValue?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsEnum(SalesStage) stage?: SalesStage;
  @IsOptional() @IsString() ownerId?: string;
  @IsOptional() @IsDateString() expectedCloseDate?: string;
  @IsOptional() @IsString() notes?: string;
  // v3: richer pipeline fields imported from the architecture sales tracker.
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() leadName?: string;
  @IsOptional() @IsString() projectType?: string;
  @IsOptional() @IsString() statusNote?: string;
  @IsOptional() @IsNumber() closedValue?: number;
  @IsOptional() @IsDateString() followUpForMeeting?: string;
  @IsOptional() @IsDateString() meetingDate?: string;
  @IsOptional() @IsDateString() ndpDate?: string;
  @IsOptional() @IsDateString() proposalDate?: string;
  @IsOptional() @IsDateString() objectionDate?: string;
  @IsOptional() @IsDateString() followUpDate?: string;
  @IsOptional() @IsDateString() closingDate?: string;
}

class UpdateOpportunityDto {
  @IsOptional() @IsString() @MinLength(2) title?: string;
  @IsOptional() @IsString() client?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsString() contactEmail?: string;
  @IsOptional() @IsNumber() @Min(0) estimatedValue?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsEnum(SalesStage) stage?: SalesStage;
  @IsOptional() @IsString() ownerId?: string | null;
  @IsOptional() @IsDateString() expectedCloseDate?: string;
  @IsOptional() @IsString() lostReason?: string;
  @IsOptional() @IsString() notes?: string;
  // v3: richer pipeline fields imported from the architecture sales tracker.
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() leadName?: string;
  @IsOptional() @IsString() projectType?: string;
  @IsOptional() @IsString() statusNote?: string;
  @IsOptional() @IsNumber() closedValue?: number;
  @IsOptional() @IsDateString() followUpForMeeting?: string;
  @IsOptional() @IsDateString() meetingDate?: string;
  @IsOptional() @IsDateString() ndpDate?: string;
  @IsOptional() @IsDateString() proposalDate?: string;
  @IsOptional() @IsDateString() objectionDate?: string;
  @IsOptional() @IsDateString() followUpDate?: string;
  @IsOptional() @IsDateString() closingDate?: string;
}

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  private toRecord(o: Prisma.SalesOpportunityGetPayload<{ include: { owner: { select: { id: true; displayName: true } } } }>) {
    return {
      id: o.id,
      title: o.title,
      client: o.client,
      contactName: o.contactName,
      contactEmail: o.contactEmail,
      estimatedValue: num(o.estimatedValue),
      currency: o.currency,
      stage: o.stage,
      ownerId: o.ownerId,
      ownerName: o.owner?.displayName ?? null,
      expectedCloseDate: o.expectedCloseDate ? o.expectedCloseDate.toISOString().slice(0, 10) : null,
      wonAt: o.wonAt?.toISOString() ?? null,
      lostAt: o.lostAt?.toISOString() ?? null,
      lostReason: o.lostReason,
      notes: o.notes,
      reference: o.reference,
      leadName: o.leadName,
      projectType: o.projectType,
      statusNote: o.statusNote,
      closedValue: num(o.closedValue),
      followUpForMeeting: o.followUpForMeeting ? o.followUpForMeeting.toISOString().slice(0, 10) : null,
      meetingDate: o.meetingDate ? o.meetingDate.toISOString().slice(0, 10) : null,
      ndpDate: o.ndpDate ? o.ndpDate.toISOString().slice(0, 10) : null,
      proposalDate: o.proposalDate ? o.proposalDate.toISOString().slice(0, 10) : null,
      objectionDate: o.objectionDate ? o.objectionDate.toISOString().slice(0, 10) : null,
      followUpDate: o.followUpDate ? o.followUpDate.toISOString().slice(0, 10) : null,
      closingDate: o.closingDate ? o.closingDate.toISOString().slice(0, 10) : null,
      createdAt: o.createdAt.toISOString(),
    };
  }

  async list(filter: { stage?: SalesStage; ownerId?: string }) {
    const where: Prisma.SalesOpportunityWhereInput = {};
    if (filter.stage) where.stage = filter.stage;
    if (filter.ownerId) where.ownerId = filter.ownerId;
    const rows = await this.prisma.salesOpportunity.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: { owner: { select: { id: true, displayName: true } } },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async create(user: AuthUser, dto: CreateOpportunityDto) {
    const stage = dto.stage ?? SalesStage.NEW;
    const row = await this.prisma.salesOpportunity.create({
      data: {
        title: dto.title.trim(),
        client: dto.client?.trim() || null,
        contactName: dto.contactName?.trim() || null,
        contactEmail: dto.contactEmail?.trim() || null,
        estimatedValue: dto.estimatedValue ?? null,
        currency: dto.currency?.trim() || 'INR',
        stage,
        ownerId: dto.ownerId ?? user.id,
        expectedCloseDate: dto.expectedCloseDate ? new Date(dto.expectedCloseDate) : null,
        wonAt: stage === SalesStage.WON ? new Date() : null,
        lostAt: stage === SalesStage.LOST ? new Date() : null,
        notes: dto.notes?.trim() || null,
        reference: dto.reference?.trim() || null,
        leadName: dto.leadName?.trim() || null,
        projectType: dto.projectType?.trim() || null,
        statusNote: dto.statusNote?.trim() || null,
        closedValue: dto.closedValue ?? null,
        followUpForMeeting: dto.followUpForMeeting ? new Date(dto.followUpForMeeting) : null,
        meetingDate: dto.meetingDate ? new Date(dto.meetingDate) : null,
        ndpDate: dto.ndpDate ? new Date(dto.ndpDate) : null,
        proposalDate: dto.proposalDate ? new Date(dto.proposalDate) : null,
        objectionDate: dto.objectionDate ? new Date(dto.objectionDate) : null,
        followUpDate: dto.followUpDate ? new Date(dto.followUpDate) : null,
        closingDate: dto.closingDate ? new Date(dto.closingDate) : null,
        createdById: user.id,
      },
      include: { owner: { select: { id: true, displayName: true } } },
    });
    return this.toRecord(row);
  }

  async update(id: string, dto: UpdateOpportunityDto) {
    const existing = await this.prisma.salesOpportunity.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Opportunity not found.');

    const data: Prisma.SalesOpportunityUpdateInput = {
      title: dto.title?.trim(),
      client: dto.client === undefined ? undefined : dto.client?.trim() || null,
      contactName: dto.contactName === undefined ? undefined : dto.contactName?.trim() || null,
      contactEmail: dto.contactEmail === undefined ? undefined : dto.contactEmail?.trim() || null,
      estimatedValue: dto.estimatedValue,
      currency: dto.currency?.trim() || undefined,
      expectedCloseDate: dto.expectedCloseDate ? new Date(dto.expectedCloseDate) : undefined,
      notes: dto.notes === undefined ? undefined : dto.notes?.trim() || null,
      reference: dto.reference === undefined ? undefined : dto.reference?.trim() || null,
      leadName: dto.leadName === undefined ? undefined : dto.leadName?.trim() || null,
      projectType: dto.projectType === undefined ? undefined : dto.projectType?.trim() || null,
      statusNote: dto.statusNote === undefined ? undefined : dto.statusNote?.trim() || null,
      closedValue: dto.closedValue,
      followUpForMeeting:
        dto.followUpForMeeting === undefined
          ? undefined
          : dto.followUpForMeeting
            ? new Date(dto.followUpForMeeting)
            : null,
      meetingDate:
        dto.meetingDate === undefined ? undefined : dto.meetingDate ? new Date(dto.meetingDate) : null,
      ndpDate: dto.ndpDate === undefined ? undefined : dto.ndpDate ? new Date(dto.ndpDate) : null,
      proposalDate:
        dto.proposalDate === undefined ? undefined : dto.proposalDate ? new Date(dto.proposalDate) : null,
      objectionDate:
        dto.objectionDate === undefined ? undefined : dto.objectionDate ? new Date(dto.objectionDate) : null,
      followUpDate:
        dto.followUpDate === undefined ? undefined : dto.followUpDate ? new Date(dto.followUpDate) : null,
      closingDate:
        dto.closingDate === undefined ? undefined : dto.closingDate ? new Date(dto.closingDate) : null,
    };
    if (dto.ownerId !== undefined) {
      data.owner = dto.ownerId ? { connect: { id: dto.ownerId } } : { disconnect: true };
    }
    // Stage transitions stamp the won/lost timestamps.
    if (dto.stage && dto.stage !== existing.stage) {
      data.stage = dto.stage;
      data.wonAt = dto.stage === SalesStage.WON ? new Date() : null;
      data.lostAt = dto.stage === SalesStage.LOST ? new Date() : null;
      if (dto.stage === SalesStage.LOST) data.lostReason = dto.lostReason?.trim() || existing.lostReason || null;
      if (dto.stage !== SalesStage.LOST) data.lostReason = null;
    } else if (dto.lostReason !== undefined && existing.stage === SalesStage.LOST) {
      data.lostReason = dto.lostReason?.trim() || null;
    }

    const row = await this.prisma.salesOpportunity.update({
      where: { id },
      data,
      include: { owner: { select: { id: true, displayName: true } } },
    });
    return this.toRecord(row);
  }

  async remove(id: string) {
    try {
      await this.prisma.salesOpportunity.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Opportunity not found.');
    }
    return { ok: true };
  }

  async summary() {
    const all = await this.prisma.salesOpportunity.findMany();
    const val = (o: { estimatedValue: Prisma.Decimal | null }) => num(o.estimatedValue) ?? 0;
    const byStage = Object.values(SalesStage).map((stage) => {
      const rows = all.filter((o) => o.stage === stage);
      return { stage, count: rows.length, value: rows.reduce((a, o) => a + val(o), 0) };
    });
    const won = all.filter((o) => o.stage === SalesStage.WON);
    const lost = all.filter((o) => o.stage === SalesStage.LOST);
    const open = all.filter((o) => OPEN_STAGES.includes(o.stage));
    const decided = won.length + lost.length;
    return {
      total: all.length,
      byStage,
      openPipelineValue: open.reduce((a, o) => a + val(o), 0),
      openCount: open.length,
      won: { count: won.length, value: won.reduce((a, o) => a + val(o), 0) },
      lost: { count: lost.length, value: lost.reduce((a, o) => a + val(o), 0) },
      winRate: decided > 0 ? Math.round((won.length / decided) * 1000) / 10 : null,
    };
  }
}

// Sales is a manager-tier function: Admin + Senior may view and manage; deletion is Admin-only.
@Controller('sales')
@Roles(Role.ADMIN, Role.SENIOR)
class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  list(@Query('stage') stage?: SalesStage, @Query('ownerId') ownerId?: string) {
    return this.sales.list({ stage, ownerId });
  }

  @Get('summary')
  summary() {
    return this.sales.summary();
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOpportunityDto) {
    return this.sales.create(user, dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateOpportunityDto) {
    return this.sales.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.sales.remove(id);
  }
}

@Module({
  controllers: [SalesController],
  providers: [SalesService],
})
export class SalesModule {}
