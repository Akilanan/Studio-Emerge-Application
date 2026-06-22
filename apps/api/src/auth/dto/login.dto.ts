import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Username + password login — the only sign-in. The username is the admin-generated "user ID"
 * (no format rule). The token issued carries the linked employee so personal features
 * (dashboard, Time Clock, leave) run as that person.
 */
export class PasswordLoginDto {
  @IsString()
  @MinLength(1, { message: 'Enter your user ID.' })
  @MaxLength(64)
  username!: string;

  @IsString()
  @MinLength(1, { message: 'Enter your password.' })
  @MaxLength(128)
  password!: string;
}
