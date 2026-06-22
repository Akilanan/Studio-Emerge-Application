import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/current-user.decorator';

export interface JwtPayload {
  sub: string;
  username: string;
  /** The employee this session acts as — the user's linked employee record. */
  employeeId?: string | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    // Must match the signing secret in AuthModule exactly; fail fast rather than verify against a
    // known/default key (which would accept forged tokens).
    const secret = config.get<string>('JWT_SECRET');
    if (!secret || secret.length < 16) {
      throw new Error('JWT_SECRET must be set (>=16 chars) — refusing to start with a weak/absent signing key.');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  /** Runs on every authenticated request. Re-reads the user so role/employee links stay current. */
  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { employee: true },
    });
    if (!user) throw new UnauthorizedException('User no longer exists.');
    if (!user.isActive) throw new UnauthorizedException('This account has been deactivated.');
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      displayName: user.displayName,
      // Prefer the employee resolved at the identity step; fall back to a linked employee.
      employeeId: payload.employeeId ?? user.employee?.id ?? null,
    };
  }
}
