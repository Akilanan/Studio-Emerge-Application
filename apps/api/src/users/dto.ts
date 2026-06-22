import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Role } from '@prisma/client';

export class CreateUserDto {
  /** The login "user ID". Admin-generated, any format — only required to be non-empty and unique. */
  @IsString()
  @MinLength(1, { message: 'Enter a user ID.' })
  @MaxLength(64)
  username!: string;

  /** The login password. Required, minimum 8 characters. */
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters.' })
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(2)
  displayName!: string;

  @IsEnum(Role)
  role!: Role;

  /** Optionally link this login to an existing employee record (enables their personal dashboard + Time Clock). */
  @IsOptional()
  @IsString()
  employeeId?: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters.' })
  @MaxLength(128)
  password!: string;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  displayName?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** Link (string) or unlink (null) the associated employee. */
  @IsOptional()
  @IsString()
  employeeId?: string | null;
}
