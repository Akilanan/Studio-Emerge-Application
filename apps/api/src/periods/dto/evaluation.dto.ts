import {
  IsDateString,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Min,
  MinLength,
  Validate,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

/**
 * Validates that every value in a counts record is a non-negative integer. Keys are arbitrary metric
 * keys (so admins can add NEW metrics at runtime) — we don't whitelist them, we only constrain values.
 */
@ValidatorConstraint({ name: 'isCountsRecord', async: false })
export class IsCountsRecordConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (value === null || value === undefined) return true; // optional-ness handled by @IsOptional
    if (typeof value !== 'object' || Array.isArray(value)) return false;
    return Object.values(value as Record<string, unknown>).every(
      (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0,
    );
  }
  defaultMessage(): string {
    return 'counts must be an object whose values are non-negative integers';
  }
}

/**
 * Raw COUNT inputs keyed by metric key (e.g. QC1, QC2, a custom QC3, …). Which keys matter depends on the
 * detailer's level — the engine iterates the level's KRAs and ignores the rest. Arbitrary keys are allowed
 * (data-driven custom metrics); only the values are constrained (non-negative integers). NOTE: this is a
 * plain record, NOT a nested class — so the global `forbidNonWhitelisted` ValidationPipe can't strip
 * unknown metric keys.
 */
export type CountsDto = Record<string, number>;

export class CreateEvaluationDto {
  @IsString()
  projectId!: string;

  @IsString()
  @MinLength(1)
  shopName!: string;

  @IsOptional() @IsString() revision?: string;
  @IsOptional() @IsString() qcReviewer?: string;
  @IsOptional() @IsDateString() drawingDate?: string;

  @IsInt() @Min(0) estimateMinutes!: number;
  @IsInt() @Min(0) detailingMinutes!: number;

  @IsObject()
  @Validate(IsCountsRecordConstraint)
  counts!: CountsDto;
}

export class UpdateEvaluationDto {
  @IsOptional() @IsString() projectId?: string;
  @IsOptional() @IsString() @MinLength(1) shopName?: string;
  @IsOptional() @IsString() revision?: string;
  @IsOptional() @IsString() qcReviewer?: string;
  @IsOptional() @IsDateString() drawingDate?: string;
  @IsOptional() @IsInt() @Min(0) estimateMinutes?: number;
  @IsOptional() @IsInt() @Min(0) detailingMinutes?: number;

  @IsOptional()
  @IsObject()
  @Validate(IsCountsRecordConstraint)
  counts?: CountsDto;
}

/** RFI Preparation (Junior) or Error Discussion (Senior). The metric is derived from the employee's level. */
export class SecondaryEntryDto {
  @IsInt() @Min(0) rawValue!: number;
  @IsOptional() @IsString() note?: string;
}

/** Stateless live-score preview for the Log Evaluation form. */
export class ScorePreviewDto {
  @IsString()
  level!: 'JUNIOR' | 'SENIOR' | 'JUNIOR_ARCHITECT' | 'SENIOR_ARCHITECT';

  @IsInt() @Min(0) estimateMinutes!: number;
  @IsInt() @Min(0) detailingMinutes!: number;

  @IsObject()
  @Validate(IsCountsRecordConstraint)
  counts!: CountsDto;
}
