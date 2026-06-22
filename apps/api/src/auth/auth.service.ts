import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/current-user.decorator';
import type { JwtPayload } from './jwt.strategy';

export interface LoginResult {
  token: string;
  user: AuthUser;
}

// Best-effort brute-force protection for password login. In-memory and per-instance
// (fine for a single dyno); resets on restart.
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 5 * 60 * 1000;
const LOCK_MS = 5 * 60 * 1000;

// Pre-computed bcrypt hash (cost 10, matching hashSecret). A login for a missing/inactive user still
// runs a comparison against this so response timing can't be used to enumerate valid usernames.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('username-enumeration-guard', 10);

interface AttemptState {
  count: number;
  firstAt: number;
  lockedUntil: number;
}

@Injectable()
export class AuthService {
  private readonly attempts = new Map<string, AttemptState>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** bcrypt hash for a secret (password). */
  static async hashSecret(plain: string): Promise<string> {
    return bcrypt.hash(plain, 10);
  }

  private assertNotLocked(key: string): void {
    const s = this.attempts.get(key);
    if (s && s.lockedUntil > Date.now()) {
      const secs = Math.ceil((s.lockedUntil - Date.now()) / 1000);
      throw new HttpException(
        `Too many login attempts. Try again in ${secs}s.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private recordFailure(key: string): void {
    const now = Date.now();
    let s = this.attempts.get(key);
    if (!s || now - s.firstAt > WINDOW_MS) s = { count: 0, firstAt: now, lockedUntil: 0 };
    s.count += 1;
    if (s.count >= MAX_ATTEMPTS) {
      s.lockedUntil = now + LOCK_MS;
      s.count = 0;
      s.firstAt = now;
    }
    this.attempts.set(key, s);
  }

  private async issue(userId: string, employeeIdOverride?: string | null): Promise<LoginResult> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { employee: true } });
    const employeeId = employeeIdOverride !== undefined ? employeeIdOverride : user.employee?.id ?? null;
    const payload: JwtPayload = { sub: user.id, username: user.username, employeeId };
    const token = await this.jwt.signAsync(payload);
    return {
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        displayName: user.displayName,
        employeeId,
      },
    };
  }

  /**
   * Username + password login — the only sign-in. We look the user up by their username (the
   * admin-generated user ID), verify the bcrypt password hash, and issue a token carrying their
   * linked employee (so personal features — dashboard, Time Clock, leave balance — run as that
   * person). The sign-in is recorded as a LoginEvent.
   */
  async loginWithPassword(username: string, password: string, ip = 'unknown'): Promise<LoginResult> {
    const uname = username.trim();
    const unameLower = uname.toLowerCase();
    // Throttle on BOTH a per-IP+user key and a per-user key. The per-user key means credential
    // stuffing from rotating IPs still trips the account lock; either lock blocks the attempt.
    const ipKey = `${ip}|pw|${unameLower}`;
    const userKey = `pw|${unameLower}`;
    this.assertNotLocked(ipKey);
    this.assertNotLocked(userKey);

    const user = await this.prisma.user.findUnique({
      where: { username: uname },
      include: { employee: true },
    });
    // Always run a bcrypt compare (dummy hash when the user/hash is absent) so timing is constant
    // and cannot reveal whether a username exists.
    const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    const ok = !!user && user.isActive && !!user.passwordHash && passwordMatches;
    if (!ok) {
      this.recordFailure(ipKey);
      this.recordFailure(userKey);
      // Audit failed attempts against a real account (verified:false) so admins can spot guessing.
      // role is non-nullable, so we only record when the user exists.
      if (user) {
        await this.prisma.loginEvent.create({
          data: { userId: user.id, role: user.role, email: user.email, displayName: user.displayName, ip, verified: false },
        });
      }
      throw new UnauthorizedException('Invalid user ID or password.');
    }
    this.attempts.delete(ipKey);
    this.attempts.delete(userKey);
    const employeeId = user.employee?.id ?? null;
    await this.prisma.loginEvent.create({
      data: {
        userId: user.id,
        role: user.role,
        email: user.email,
        displayName: user.displayName,
        ip,
        verified: true,
      },
    });
    return this.issue(user.id, employeeId);
  }

  /** Self-service: a signed-in user changes their own password after confirming the current one. */
  async changeOwnPassword(userId: string, currentPassword: string, newPassword: string): Promise<{ ok: true }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const ok = user.passwordHash ? await bcrypt.compare(currentPassword, user.passwordHash) : false;
    if (!ok) throw new BadRequestException('Your current password is incorrect.');
    if (currentPassword === newPassword) {
      throw new BadRequestException('The new password must be different from the current one.');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await AuthService.hashSecret(newPassword) },
    });
    return { ok: true };
  }

  /** Admin audit: recent sign-ins (who, when, from where). */
  async recentLoginEvents(limit = 100) {
    const take = Math.min(Math.max(limit, 1), 500);
    const rows = await this.prisma.loginEvent.findMany({ orderBy: { at: 'desc' }, take });
    return rows.map((e) => ({
      id: e.id,
      at: e.at.toISOString(),
      role: e.role,
      email: e.email,
      displayName: e.displayName,
      ip: e.ip,
      verified: e.verified,
    }));
  }
}
