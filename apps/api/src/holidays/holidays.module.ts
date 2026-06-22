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
import { IsDateString, IsInt, IsOptional, IsString, MinLength } from 'class-validator';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

class CreateHolidayDto {
  @IsDateString() date!: string; // yyyy-mm-dd
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsInt() year?: number;
}

class UpdateHolidayDto {
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @IsString() @MinLength(1) name?: string;
}

@Injectable()
export class HolidaysService {
  constructor(private readonly prisma: PrismaService) {}

  private toRecord(h: { id: string; date: Date; name: string; year: number }) {
    const iso = h.date.toISOString().slice(0, 10);
    const weekday = h.date.getUTCDay(); // 0 = Sun, 6 = Sat
    return {
      id: h.id,
      date: iso,
      name: h.name,
      year: h.year,
      weekend: weekday === 0 || weekday === 6,
      weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday],
    };
  }

  async list(year?: number) {
    const where = year ? { year } : {};
    const rows = await this.prisma.holiday.findMany({ where, orderBy: { date: 'asc' } });
    return rows.map((r) => this.toRecord(r));
  }

  async create(user: AuthUser, dto: CreateHolidayDto) {
    const date = new Date(dto.date);
    const row = await this.prisma.holiday.create({
      data: {
        date,
        name: dto.name.trim(),
        year: dto.year ?? date.getUTCFullYear(),
        createdById: user.id,
      },
    });
    return this.toRecord(row);
  }

  async update(id: string, dto: UpdateHolidayDto) {
    const data: { date?: Date; name?: string; year?: number } = {};
    if (dto.date) {
      data.date = new Date(dto.date);
      data.year = data.date.getUTCFullYear();
    }
    if (dto.name !== undefined) data.name = dto.name.trim();
    try {
      return this.toRecord(await this.prisma.holiday.update({ where: { id }, data }));
    } catch {
      throw new NotFoundException('Holiday not found.');
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.holiday.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Holiday not found.');
    }
    return { ok: true };
  }
}

@Controller('holidays')
class HolidaysController {
  constructor(private readonly holidays: HolidaysService) {}

  // Everyone can view the holiday calendar; only Admin edits it.
  @Get()
  list(@Query('year') year?: string) {
    return this.holidays.list(year ? Number(year) : undefined);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateHolidayDto) {
    return this.holidays.create(user, dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateHolidayDto) {
    return this.holidays.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.holidays.remove(id);
  }
}

@Module({
  controllers: [HolidaysController],
  providers: [HolidaysService],
})
export class HolidaysModule {}
