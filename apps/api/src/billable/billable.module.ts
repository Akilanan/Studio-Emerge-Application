import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { IsString, MinLength } from 'class-validator';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';

class CreateBillableClientDto {
  @IsString() @MinLength(1) name!: string;
}

@Injectable()
export class BillableService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.billableClient.findMany({ orderBy: { name: 'asc' } });
    return rows.map((r) => ({ id: r.id, name: r.name }));
  }

  async create(dto: CreateBillableClientDto) {
    const name = dto.name.trim();
    try {
      const row = await this.prisma.billableClient.create({ data: { name } });
      return { id: row.id, name: row.name };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        // Already billable — return the existing row idempotently.
        const existing = await this.prisma.billableClient.findUnique({ where: { name } });
        if (existing) return { id: existing.id, name: existing.name };
      }
      throw e;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.billableClient.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Billable client not found.');
    }
    return { ok: true };
  }
}

@Controller('billable-clients')
class BillableController {
  constructor(private readonly billable: BillableService) {}

  // Everyone can read the billable list (to classify the report); only Admin edits it.
  @Get()
  list() {
    return this.billable.list();
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateBillableClientDto) {
    return this.billable.create(dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.billable.remove(id);
  }
}

@Module({
  controllers: [BillableController],
  providers: [BillableService],
})
export class BillableModule {}
