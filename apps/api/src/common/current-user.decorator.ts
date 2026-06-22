import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Role } from '@prisma/client';

/** Shape of the authenticated principal attached to the request by JwtStrategy. */
export interface AuthUser {
  id: string;
  username: string;
  role: Role;
  displayName: string;
  /** Employee id, if this user is linked to a detailer record. */
  employeeId: string | null;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user as AuthUser;
  },
);
