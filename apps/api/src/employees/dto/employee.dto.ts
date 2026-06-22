import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { DetailerLevel, EmploymentStatus } from '@prisma/client';

export class CreateEmployeeDto {
  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsString()
  @MinLength(1)
  employeeCode!: string;

  @IsEnum(DetailerLevel)
  detailerLevel!: DetailerLevel;

  /** Work email — optional profile/contact field; not used for login. */
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsDateString()
  joinDate?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsEnum(EmploymentStatus)
  employmentStatus?: EmploymentStatus;

  /** The login (User id) this employee reports to — powers team-scoped approvals/feedback. */
  @IsOptional()
  @IsString()
  reportingManagerId?: string | null;

  /** Earned-Leave days carried forward from the previous year. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  earnedLeaveCarryForward?: number;

  /** Optionally link an existing user account (login) to this employee. */
  @IsOptional()
  @IsString()
  userId?: string;
}

export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  employeeCode?: string;

  @IsOptional()
  @IsEnum(DetailerLevel)
  detailerLevel?: DetailerLevel;

  @IsOptional()
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsDateString()
  joinDate?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsEnum(EmploymentStatus)
  employmentStatus?: EmploymentStatus;

  @IsOptional()
  @IsString()
  reportingManagerId?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  earnedLeaveCarryForward?: number;

  @IsOptional()
  @IsString()
  userId?: string | null;
}

export class ListEmployeesQuery {
  @IsOptional()
  @IsEnum(DetailerLevel)
  level?: DetailerLevel;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  active?: boolean;
}
