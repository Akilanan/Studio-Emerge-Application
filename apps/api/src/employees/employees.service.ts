import { Injectable, NotFoundException } from '@nestjs/common';
import { DetailerLevel, EmploymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  list(filter: { level?: DetailerLevel; active?: boolean; scope?: Prisma.EmployeeWhereInput }) {
    const where: Prisma.EmployeeWhereInput = { ...(filter.scope ?? {}) };
    if (filter.level) where.detailerLevel = filter.level;
    if (filter.active !== undefined) where.isActive = filter.active;
    return this.prisma.employee.findMany({
      where,
      orderBy: { fullName: 'asc' },
      include: {
        user: { select: { id: true, email: true, role: true } },
        reportingManager: { select: { id: true, displayName: true } },
      },
    });
  }

  async get(id: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, email: true, role: true } },
        reportingManager: { select: { id: true, displayName: true } },
      },
    });
    if (!employee) throw new NotFoundException(`Employee ${id} not found.`);
    return employee;
  }

  create(dto: CreateEmployeeDto) {
    return this.prisma.employee.create({
      data: {
        fullName: dto.fullName,
        employeeCode: dto.employeeCode,
        detailerLevel: dto.detailerLevel,
        email: dto.email ?? null,
        joinDate: dto.joinDate ? new Date(dto.joinDate) : null,
        isActive: dto.isActive ?? true,
        // New hires default to probation unless the admin states otherwise.
        employmentStatus: dto.employmentStatus ?? EmploymentStatus.PROBATION,
        reportingManagerId: dto.reportingManagerId ?? null,
        earnedLeaveCarryForward: dto.earnedLeaveCarryForward ?? 0,
        userId: dto.userId ?? null,
      },
    });
  }

  async update(id: string, dto: UpdateEmployeeDto) {
    await this.get(id);
    return this.prisma.employee.update({
      where: { id },
      data: {
        fullName: dto.fullName,
        employeeCode: dto.employeeCode,
        detailerLevel: dto.detailerLevel,
        email: dto.email === undefined ? undefined : dto.email,
        joinDate: dto.joinDate ? new Date(dto.joinDate) : undefined,
        isActive: dto.isActive,
        employmentStatus: dto.employmentStatus,
        reportingManagerId: dto.reportingManagerId === undefined ? undefined : dto.reportingManagerId,
        earnedLeaveCarryForward: dto.earnedLeaveCarryForward === undefined ? undefined : dto.earnedLeaveCarryForward,
        userId: dto.userId === undefined ? undefined : dto.userId,
      },
    });
  }
}
