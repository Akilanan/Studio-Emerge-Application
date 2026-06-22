import { Body, Controller, Get, HttpCode, Ip, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import { PasswordLoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { Public } from '../common/public.decorator';
import { Roles } from '../common/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/current-user.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** The only sign-in: user ID (username) + password. Returns a ready-to-use session. */
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } }) // tight per-IP cap on top of the account lockout
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: PasswordLoginDto, @Ip() ip: string) {
    return this.authService.loginWithPassword(dto.username, dto.password, ip);
  }

  @Post('logout')
  @HttpCode(200)
  logout() {
    // Stateless JWT: the client discards the token. Endpoint exists for symmetry / future denylist.
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  /** Self-service password change for the signed-in user. */
  @Patch('password')
  @HttpCode(200)
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.authService.changeOwnPassword(user.id, dto.currentPassword, dto.newPassword);
  }

  /** Admin: who has been signing in. */
  @Get('login-events')
  @Roles(Role.ADMIN)
  loginEvents(@Query('limit') limit?: string) {
    return this.authService.recentLoginEvents(limit ? Number(limit) : 100);
  }
}
