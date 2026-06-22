import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from './current-user.decorator';

/**
 * Central access-control policy for who may see whose data.
 *
 * Performance / appraisal data (role-scoped, per the platform spec):
 *   - ADMIN  → everyone.
 *   - SENIOR → everyone (Senior is the org-wide reviewer who logs evaluations for all staff).
 *   - JUNIOR → only their own linked employee record.
 *
 * Salary / employment-event data is ADMIN-only.
 *
 * Team-scoped workflows (leave approvals, feedback pairing) use the `reportingManager`
 * relationship rather than the broad performance scope above.
 */
@Injectable()
export class VisibilityService {
  // A scope value that matches no real (uuid) employee id — used to return an empty set safely.
  private static readonly NONE = '__no_employee__';

  constructor(private readonly prisma: PrismaService) {}

  /** Admin and Senior (reviewer tier) see all performance data; Junior sees only their own. */
  seesAllPerformance(user: AuthUser): boolean {
    return user.role === Role.ADMIN || user.role === Role.SENIOR;
  }

  /** A Prisma where-filter restricting an employee query to what this user may see. */
  employeeScope(user: AuthUser): Prisma.EmployeeWhereInput {
    if (this.seesAllPerformance(user)) return {};
    return { id: user.employeeId ?? VisibilityService.NONE };
  }

  /** Throw 403 unless the user may view this employee's performance / appraisal. */
  assertCanViewEmployee(user: AuthUser, employeeId: string): void {
    if (this.seesAllPerformance(user)) return;
    if (user.employeeId && user.employeeId === employeeId) return;
    throw new ForbiddenException('You can only view your own record.');
  }

  /** Salary / employment-event data is administrator-only. */
  assertCanSeeSalary(user: AuthUser): void {
    if (user.role !== Role.ADMIN) {
      throw new ForbiddenException('Only an administrator can view salary and employment records.');
    }
  }

  /**
   * Employee ids this user manages (direct reports + themselves), for team-scoped
   * approvals/feedback. Returns null to mean "all employees" (administrators).
   */
  async managedEmployeeIds(user: AuthUser): Promise<string[] | null> {
    if (user.role === Role.ADMIN) return null;
    const reports = await this.prisma.employee.findMany({
      where: { reportingManagerId: user.id },
      select: { id: true },
    });
    const ids = reports.map((r) => r.id);
    if (user.employeeId) ids.push(user.employeeId);
    return ids;
  }

  /** True if this user is admin, manages, or *is* the given employee. */
  async managesEmployee(user: AuthUser, employeeId: string): Promise<boolean> {
    if (user.role === Role.ADMIN) return true;
    if (user.employeeId && user.employeeId === employeeId) return true;
    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { reportingManagerId: true },
    });
    return !!emp && emp.reportingManagerId === user.id;
  }

  /** Throw 403 unless this user is admin, manages, or is the given employee. */
  async assertManagesEmployee(user: AuthUser, employeeId: string): Promise<void> {
    if (!(await this.managesEmployee(user, employeeId))) {
      throw new ForbiddenException('You do not manage this employee.');
    }
  }
}
