import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { CreateUserDto, ResetPasswordDto, UpdateUserDto } from './dto';

/** Never return the password hash to clients. */
const userSelect = {
  id: true,
  username: true,
  displayName: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  employee: { select: { id: true, fullName: true, employeeCode: true, detailerLevel: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.user.findMany({ orderBy: { createdAt: 'asc' }, select: userSelect });
  }

  async get(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: userSelect });
    if (!user) throw new NotFoundException(`User ${id} not found.`);
    return user;
  }

  async create(dto: CreateUserDto) {
    const username = dto.username.trim();
    if (!username) throw new BadRequestException('Enter a user ID.');
    const existing = await this.prisma.user.findUnique({ where: { username } });
    if (existing) throw new BadRequestException(`A user with ID "${username}" already exists.`);
    if (dto.employeeId) await this.assertEmployeeLinkable(dto.employeeId);

    return this.prisma.user.create({
      data: {
        username,
        passwordHash: await AuthService.hashSecret(dto.password),
        displayName: dto.displayName,
        role: dto.role,
        employee: dto.employeeId ? { connect: { id: dto.employeeId } } : undefined,
      },
      select: userSelect,
    });
  }

  /** Admin: set/replace a user's password (the value the person types to sign in). */
  async resetPassword(id: string, dto: ResetPasswordDto) {
    await this.get(id);
    const passwordHash = await AuthService.hashSecret(dto.password);
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
    return { ok: true };
  }

  /** Hard-delete a user (Admin only). Self-delete is blocked. */
  async remove(id: string, actingUserId: string) {
    if (id === actingUserId) throw new ForbiddenException('You cannot delete your own account.');
    await this.get(id);
    await this.prisma.user.delete({ where: { id } });
    return { ok: true };
  }

  async update(id: string, dto: UpdateUserDto, actingUserId: string) {
    const target = await this.prisma.user.findUnique({ where: { id }, include: { employee: true } });
    if (!target) throw new NotFoundException(`User ${id} not found.`);

    // Guard: an admin can't deactivate or demote themselves (avoids locking yourself out).
    if (id === actingUserId) {
      if (dto.isActive === false) throw new ForbiddenException('You cannot deactivate your own account.');
      if (dto.role && dto.role !== target.role) throw new ForbiddenException('You cannot change your own role.');
    }

    if (dto.employeeId) await this.assertEmployeeLinkable(dto.employeeId, id);

    return this.prisma.user.update({
      where: { id },
      data: {
        displayName: dto.displayName,
        role: dto.role,
        isActive: dto.isActive,
        employee:
          dto.employeeId === undefined
            ? undefined
            : dto.employeeId === null
              ? { disconnect: true }
              : { connect: { id: dto.employeeId } },
      },
      select: userSelect,
    });
  }

  /** Ensure the employee exists and isn't already linked to a different user. */
  private async assertEmployeeLinkable(employeeId: string, allowUserId?: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new NotFoundException(`Employee ${employeeId} not found.`);
    if (employee.userId && employee.userId !== allowUserId) {
      throw new BadRequestException('That employee is already linked to another login.');
    }
  }
}
