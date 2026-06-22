import { IsString, MaxLength, MinLength } from 'class-validator';

/** Self-service: a signed-in user changes their own password after confirming the current one. */
export class ChangePasswordDto {
  @IsString()
  @MinLength(1, { message: 'Enter your current password.' })
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(8, { message: 'New password must be at least 8 characters.' })
  @MaxLength(128)
  newPassword!: string;
}
