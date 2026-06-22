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
import {
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

// @db.Date columns -> yyyy-mm-dd; null when absent.
const dateOnly = (d: Date | null | undefined): string | null =>
  d ? d.toISOString().slice(0, 10) : null;

class CreateCompanyDto {
  @IsString() @MinLength(2) name!: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() meetingType?: string;
  @IsOptional() @IsDateString() meetingDate?: string;
  @IsOptional() @IsString() comments?: string;
}

class UpdateCompanyDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() meetingType?: string;
  @IsOptional() @IsDateString() meetingDate?: string;
  @IsOptional() @IsString() comments?: string;
}

class CreateFollowUpDto {
  @IsOptional() @IsDateString() at?: string;
  @IsString() @MinLength(1) note!: string;
}

@Injectable()
export class SalesCompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly include = {
    followUps: { orderBy: { createdAt: 'asc' as const } },
  };

  private toRecord(
    c: Prisma.SalesCompanyGetPayload<{ include: { followUps: true } }>,
  ) {
    return {
      id: c.id,
      name: c.name,
      city: c.city,
      contactName: c.contactName,
      email: c.email,
      phone: c.phone,
      meetingType: c.meetingType,
      meetingDate: dateOnly(c.meetingDate),
      comments: c.comments,
      createdById: c.createdById,
      createdAt: c.createdAt.toISOString(),
      followUpCount: c.followUps.length,
      followUps: c.followUps.map((f) => ({
        id: f.id,
        at: dateOnly(f.at),
        note: f.note,
        createdAt: f.createdAt.toISOString(),
      })),
    };
  }

  async list() {
    const rows = await this.prisma.salesCompany.findMany({
      orderBy: { createdAt: 'desc' },
      include: this.include,
    });
    return rows.map((r) => this.toRecord(r));
  }

  async create(user: AuthUser, dto: CreateCompanyDto) {
    const row = await this.prisma.salesCompany.create({
      data: {
        name: dto.name.trim(),
        city: dto.city?.trim() || null,
        contactName: dto.contactName?.trim() || null,
        email: dto.email?.trim() || null,
        phone: dto.phone?.trim() || null,
        meetingType: dto.meetingType?.trim() || null,
        meetingDate: dto.meetingDate ? new Date(dto.meetingDate) : null,
        comments: dto.comments?.trim() || null,
        createdById: user.id,
      },
      include: this.include,
    });
    return this.toRecord(row);
  }

  async update(id: string, dto: UpdateCompanyDto) {
    const existing = await this.prisma.salesCompany.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Company not found.');
    const row = await this.prisma.salesCompany.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        city: dto.city === undefined ? undefined : dto.city?.trim() || null,
        contactName:
          dto.contactName === undefined ? undefined : dto.contactName?.trim() || null,
        email: dto.email === undefined ? undefined : dto.email?.trim() || null,
        phone: dto.phone === undefined ? undefined : dto.phone?.trim() || null,
        meetingType:
          dto.meetingType === undefined ? undefined : dto.meetingType?.trim() || null,
        meetingDate:
          dto.meetingDate === undefined
            ? undefined
            : dto.meetingDate
              ? new Date(dto.meetingDate)
              : null,
        comments:
          dto.comments === undefined ? undefined : dto.comments?.trim() || null,
      },
      include: this.include,
    });
    return this.toRecord(row);
  }

  async remove(id: string) {
    try {
      await this.prisma.salesCompany.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Company not found.');
    }
    return { ok: true };
  }

  async addFollowUp(companyId: string, dto: CreateFollowUpDto) {
    const existing = await this.prisma.salesCompany.findUnique({ where: { id: companyId } });
    if (!existing) throw new NotFoundException('Company not found.');
    await this.prisma.salesCompanyFollowUp.create({
      data: {
        companyId,
        at: dto.at ? new Date(dto.at) : null,
        note: dto.note.trim(),
      },
    });
    const row = await this.prisma.salesCompany.findUniqueOrThrow({
      where: { id: companyId },
      include: this.include,
    });
    return this.toRecord(row);
  }

  async removeFollowUp(id: string) {
    try {
      await this.prisma.salesCompanyFollowUp.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Follow-up not found.');
    }
    return { ok: true };
  }
}

// Sales prospecting is a manager-tier function: Admin + Senior may view and manage;
// deletion of a whole company is Admin-only.
@Controller('sales-companies')
@Roles(Role.ADMIN, Role.SENIOR)
class SalesCompaniesController {
  constructor(private readonly companies: SalesCompaniesService) {}

  @Get()
  list() {
    return this.companies.list();
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCompanyDto) {
    return this.companies.create(user, dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCompanyDto) {
    return this.companies.update(id, dto);
  }

  @Post(':id/followups')
  addFollowUp(@Param('id') id: string, @Body() dto: CreateFollowUpDto) {
    return this.companies.addFollowUp(id, dto);
  }

  // Declared before the bare ':id' route so the static segment wins the match.
  @Delete('followups/:id')
  removeFollowUp(@Param('id') id: string) {
    return this.companies.removeFollowUp(id);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.companies.remove(id);
  }
}

@Module({
  controllers: [SalesCompaniesController],
  providers: [SalesCompaniesService],
})
export class SalesCompaniesModule {}
