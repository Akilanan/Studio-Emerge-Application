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
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import {
  BillingCurrency,
  BillingInvoiceType,
  BillingPaymentStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';

const num = (d: Prisma.Decimal | number | null | undefined): number =>
  d == null ? 0 : typeof d === 'number' ? d : Number(d);
const isoDate = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);

class CreateProjectDto {
  @IsOptional() @IsInt() sno?: number;
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsString() client?: string | null;
  @IsOptional() @IsString() location?: string | null;
  @IsOptional() @IsString() projectType?: string | null;
  @IsOptional() @IsEnum(BillingCurrency) currency?: BillingCurrency;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() gstin?: string | null;
  @IsOptional() @IsString() notes?: string | null;
}
class UpdateProjectDto {
  @IsOptional() @IsInt() sno?: number;
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsString() client?: string | null;
  @IsOptional() @IsString() location?: string | null;
  @IsOptional() @IsString() projectType?: string | null;
  @IsOptional() @IsEnum(BillingCurrency) currency?: BillingCurrency;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() gstin?: string | null;
  @IsOptional() @IsString() notes?: string | null;
}

class CreateInvoiceDto {
  @IsInt() stageNo!: number;
  @IsString() @MinLength(1) stageDescription!: string;
  @IsOptional() @IsString() invoiceNumber?: string | null;
  @IsOptional() @IsEnum(BillingInvoiceType) invoiceType?: BillingInvoiceType | null;
  @IsOptional() @IsDateString() invoiceDate?: string | null;
  @IsOptional() @IsEnum(BillingCurrency) currency?: BillingCurrency;
  @IsOptional() @IsNumber() @Min(0) amountBilled?: number;
  @IsOptional() @IsNumber() @Min(0) amountReceived?: number;
  @IsOptional() @IsDateString() receivedOn?: string | null;
  @IsOptional() @IsNumber() @Min(0) taxPercent?: number;
  @IsOptional() @IsBoolean() interState?: boolean;
  @IsOptional() @IsNumber() @Min(0) dollarRateWhileReceived?: number | null;
  @IsOptional() @IsNumber() @Min(0) dollarRateXe?: number | null;
  @IsOptional() @IsEnum(BillingPaymentStatus) paymentStatus?: BillingPaymentStatus;
  @IsOptional() @IsString() notes?: string | null;
}
class UpdateInvoiceDto {
  @IsOptional() @IsInt() stageNo?: number;
  @IsOptional() @IsString() @MinLength(1) stageDescription?: string;
  @IsOptional() @IsString() invoiceNumber?: string | null;
  @IsOptional() @IsEnum(BillingInvoiceType) invoiceType?: BillingInvoiceType | null;
  @IsOptional() @IsDateString() invoiceDate?: string | null;
  @IsOptional() @IsEnum(BillingCurrency) currency?: BillingCurrency;
  @IsOptional() @IsNumber() @Min(0) amountBilled?: number;
  @IsOptional() @IsNumber() @Min(0) amountReceived?: number;
  @IsOptional() @IsDateString() receivedOn?: string | null;
  @IsOptional() @IsNumber() @Min(0) taxPercent?: number;
  @IsOptional() @IsBoolean() interState?: boolean;
  @IsOptional() @IsNumber() @Min(0) dollarRateWhileReceived?: number | null;
  @IsOptional() @IsNumber() @Min(0) dollarRateXe?: number | null;
  @IsOptional() @IsEnum(BillingPaymentStatus) paymentStatus?: BillingPaymentStatus;
  @IsOptional() @IsString() notes?: string | null;
}

type InvoiceRow = Prisma.BillingInvoiceGetPayload<{}>;
type ProjectRow = Prisma.BillingProjectGetPayload<{ include: { invoices: true } }>;

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Split GST into IGST (inter-state) or CGST+SGST (intra-state), and compute totals. */
  private invoiceRecord(inv: InvoiceRow) {
    const billed = num(inv.amountBilled);
    const received = num(inv.amountReceived);
    const rate = num(inv.taxPercent) / 100;
    const taxBase = billed * rate;
    const igst = inv.interState ? taxBase : 0;
    const cgst = inv.interState ? 0 : taxBase / 2;
    const sgst = inv.interState ? 0 : taxBase / 2;
    const taxTotal = igst + cgst + sgst;
    return {
      id: inv.id,
      projectId: inv.projectId,
      stageNo: inv.stageNo,
      stageDescription: inv.stageDescription,
      invoiceNumber: inv.invoiceNumber,
      invoiceType: inv.invoiceType,
      invoiceDate: isoDate(inv.invoiceDate),
      currency: inv.currency,
      amountBilled: billed,
      amountReceived: received,
      amountPending: Math.max(0, billed - received),
      receivedOn: isoDate(inv.receivedOn),
      taxPercent: num(inv.taxPercent),
      interState: inv.interState,
      igst,
      cgst,
      sgst,
      taxTotal,
      grandTotal: billed + taxTotal,
      dollarRateWhileReceived: inv.dollarRateWhileReceived == null ? null : num(inv.dollarRateWhileReceived),
      dollarRateXe: inv.dollarRateXe == null ? null : num(inv.dollarRateXe),
      paymentStatus: inv.paymentStatus,
      notes: inv.notes,
    };
  }

  private projectRecord(p: ProjectRow) {
    const invoices = [...p.invoices].sort((a, b) => a.stageNo - b.stageNo).map((i) => this.invoiceRecord(i));
    const totals = invoices.reduce(
      (t, i) => ({
        billed: t.billed + i.amountBilled,
        received: t.received + i.amountReceived,
        pending: t.pending + i.amountPending,
        tax: t.tax + i.taxTotal,
      }),
      { billed: 0, received: 0, pending: 0, tax: 0 },
    );
    return {
      id: p.id,
      sno: p.sno,
      name: p.name,
      client: p.client,
      location: p.location,
      projectType: p.projectType,
      currency: p.currency,
      status: p.status,
      gstin: p.gstin,
      notes: p.notes,
      invoices,
      totals: { ...totals, count: invoices.length },
      createdAt: p.createdAt.toISOString(),
    };
  }

  async listProjects() {
    const rows = await this.prisma.billingProject.findMany({
      include: { invoices: true },
      orderBy: { sno: 'asc' },
    });
    return rows.map((r) => this.projectRecord(r));
  }

  async createProject(dto: CreateProjectDto) {
    let sno = dto.sno;
    if (sno == null) {
      const top = await this.prisma.billingProject.aggregate({ _max: { sno: true } });
      sno = (top._max.sno ?? 0) + 1;
    }
    const row = await this.prisma.billingProject.create({
      data: {
        sno,
        name: dto.name.trim(),
        client: dto.client ?? null,
        location: dto.location ?? null,
        projectType: dto.projectType ?? null,
        currency: dto.currency ?? BillingCurrency.INR,
        status: dto.status ?? 'Active',
        gstin: dto.gstin ?? null,
        notes: dto.notes ?? null,
      },
      include: { invoices: true },
    });
    return this.projectRecord(row);
  }

  async updateProject(id: string, dto: UpdateProjectDto) {
    try {
      const row = await this.prisma.billingProject.update({
        where: { id },
        data: {
          sno: dto.sno,
          name: dto.name?.trim(),
          client: dto.client === undefined ? undefined : dto.client,
          location: dto.location === undefined ? undefined : dto.location,
          projectType: dto.projectType === undefined ? undefined : dto.projectType,
          currency: dto.currency,
          status: dto.status,
          gstin: dto.gstin === undefined ? undefined : dto.gstin,
          notes: dto.notes === undefined ? undefined : dto.notes,
        },
        include: { invoices: true },
      });
      return this.projectRecord(row);
    } catch {
      throw new NotFoundException('Billing project not found.');
    }
  }

  async removeProject(id: string) {
    try {
      await this.prisma.billingProject.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Billing project not found.');
    }
    return { ok: true };
  }

  private statusRank(s: BillingPaymentStatus): number {
    return s === BillingPaymentStatus.RECEIVED ? 2 : s === BillingPaymentStatus.INVOICED ? 1 : 0;
  }

  /**
   * Canonical payment status — the money fields are authoritative: received money ⇒ RECEIVED,
   * else an invoice number ⇒ INVOICED, else NOT_INVOICED. An explicit status is honoured only when
   * it is at least as advanced as what the money implies (so a manager can mark INVOICED early, but
   * can't leave a row "Not invoiced" after recording a payment).
   */
  private canonicalStatus(amountReceived: number, invoiceNumber: string | null, explicit?: BillingPaymentStatus): BillingPaymentStatus {
    const implied =
      amountReceived > 0
        ? BillingPaymentStatus.RECEIVED
        : invoiceNumber
          ? BillingPaymentStatus.INVOICED
          : BillingPaymentStatus.NOT_INVOICED;
    if (explicit && this.statusRank(explicit) >= this.statusRank(implied)) return explicit;
    return implied;
  }

  async addInvoice(projectId: string, dto: CreateInvoiceDto) {
    const project = await this.prisma.billingProject.findUnique({ where: { id: projectId } });
    if (!project) throw new NotFoundException('Billing project not found.');
    // Tax + GST split defaults key off the INVOICE's effective currency, not the project's.
    const currency = dto.currency ?? project.currency;
    const invoiceNumber = dto.invoiceNumber ?? null;
    const amountReceived = dto.amountReceived ?? 0;
    const inv = await this.prisma.billingInvoice.create({
      data: {
        projectId,
        stageNo: dto.stageNo,
        stageDescription: dto.stageDescription.trim(),
        invoiceNumber,
        invoiceType: dto.invoiceType ?? null,
        invoiceDate: dto.invoiceDate ? new Date(dto.invoiceDate) : null,
        currency,
        amountBilled: dto.amountBilled ?? 0,
        amountReceived,
        receivedOn: dto.receivedOn ? new Date(dto.receivedOn) : null,
        taxPercent: dto.taxPercent ?? (currency === BillingCurrency.USD ? 0 : 18),
        // Canonical default: intra-state CGST+SGST (matches the web form + a mostly-intra-state studio).
        interState: dto.interState ?? false,
        dollarRateWhileReceived: dto.dollarRateWhileReceived ?? null,
        dollarRateXe: dto.dollarRateXe ?? null,
        paymentStatus: this.canonicalStatus(amountReceived, invoiceNumber, dto.paymentStatus),
        notes: dto.notes ?? null,
      },
    });
    return this.invoiceRecord(inv);
  }

  async getInvoice(id: string) {
    const inv = await this.prisma.billingInvoice.findUnique({ where: { id }, include: { project: true } });
    if (!inv) throw new NotFoundException('Invoice not found.');
    const { project, ...rest } = inv;
    return { ...this.invoiceRecord(rest), project: this.projectMeta(project) };
  }

  private projectMeta(p: Prisma.BillingProjectGetPayload<{}>) {
    return {
      id: p.id,
      name: p.name,
      client: p.client,
      location: p.location,
      projectType: p.projectType,
      currency: p.currency,
      gstin: p.gstin,
    };
  }

  async updateInvoice(id: string, dto: UpdateInvoiceDto) {
    const existing = await this.prisma.billingInvoice.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Invoice not found.');
    // Re-derive payment status from the EFFECTIVE (merged) money/invoice fields so editing the
    // amount received or invoice number keeps the status truthful, instead of passing it through verbatim.
    const effReceived = dto.amountReceived ?? num(existing.amountReceived);
    const effInvoiceNumber = dto.invoiceNumber === undefined ? existing.invoiceNumber : dto.invoiceNumber;
    const inv = await this.prisma.billingInvoice.update({
      where: { id },
      data: {
        stageNo: dto.stageNo,
        stageDescription: dto.stageDescription?.trim(),
        invoiceNumber: dto.invoiceNumber === undefined ? undefined : dto.invoiceNumber,
        invoiceType: dto.invoiceType === undefined ? undefined : dto.invoiceType,
        invoiceDate: dto.invoiceDate === undefined ? undefined : dto.invoiceDate ? new Date(dto.invoiceDate) : null,
        currency: dto.currency,
        amountBilled: dto.amountBilled,
        amountReceived: dto.amountReceived,
        receivedOn: dto.receivedOn === undefined ? undefined : dto.receivedOn ? new Date(dto.receivedOn) : null,
        taxPercent: dto.taxPercent,
        interState: dto.interState,
        dollarRateWhileReceived: dto.dollarRateWhileReceived === undefined ? undefined : dto.dollarRateWhileReceived,
        dollarRateXe: dto.dollarRateXe === undefined ? undefined : dto.dollarRateXe,
        paymentStatus: this.canonicalStatus(effReceived, effInvoiceNumber, dto.paymentStatus),
        notes: dto.notes === undefined ? undefined : dto.notes,
      },
    });
    return this.invoiceRecord(inv);
  }

  async removeInvoice(id: string) {
    try {
      await this.prisma.billingInvoice.delete({ where: { id } });
    } catch {
      throw new NotFoundException('Invoice not found.');
    }
    return { ok: true };
  }

  async summary() {
    const rows = await this.prisma.billingInvoice.findMany();
    const blank = () => ({ billed: 0, received: 0, pending: 0, tax: 0, count: 0 });
    const acc: Record<'INR' | 'USD', ReturnType<typeof blank>> = { INR: blank(), USD: blank() };
    for (const r of rows) {
      const rec = this.invoiceRecord(r);
      const b = acc[rec.currency];
      b.billed += rec.amountBilled;
      b.received += rec.amountReceived;
      b.pending += rec.amountPending;
      b.tax += rec.taxTotal;
      b.count += 1;
    }
    return { inr: acc.INR, usd: acc.USD };
  }
}

@Controller('billing')
class BillingController {
  constructor(private readonly billing: BillingService) {}

  // Financial data: managers (Admin + Senior) may read; only Admin may write.
  @Get('projects')
  @Roles(Role.ADMIN, Role.SENIOR)
  listProjects() {
    return this.billing.listProjects();
  }

  @Get('summary')
  @Roles(Role.ADMIN, Role.SENIOR)
  summary() {
    return this.billing.summary();
  }

  @Get('invoices/:id')
  @Roles(Role.ADMIN, Role.SENIOR)
  getInvoice(@Param('id') id: string) {
    return this.billing.getInvoice(id);
  }

  @Post('projects')
  @Roles(Role.ADMIN)
  createProject(@Body() dto: CreateProjectDto) {
    return this.billing.createProject(dto);
  }

  @Patch('projects/:id')
  @Roles(Role.ADMIN)
  updateProject(@Param('id') id: string, @Body() dto: UpdateProjectDto) {
    return this.billing.updateProject(id, dto);
  }

  @Delete('projects/:id')
  @Roles(Role.ADMIN)
  removeProject(@Param('id') id: string) {
    return this.billing.removeProject(id);
  }

  @Post('projects/:id/invoices')
  @Roles(Role.ADMIN)
  addInvoice(@Param('id') id: string, @Body() dto: CreateInvoiceDto) {
    return this.billing.addInvoice(id, dto);
  }

  @Patch('invoices/:id')
  @Roles(Role.ADMIN)
  updateInvoice(@Param('id') id: string, @Body() dto: UpdateInvoiceDto) {
    return this.billing.updateInvoice(id, dto);
  }

  @Delete('invoices/:id')
  @Roles(Role.ADMIN)
  removeInvoice(@Param('id') id: string) {
    return this.billing.removeInvoice(id);
  }
}

@Module({
  controllers: [BillingController],
  providers: [BillingService],
})
export class BillingModule {}
