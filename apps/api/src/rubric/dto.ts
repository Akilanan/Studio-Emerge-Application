import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { DetailerLevel, MetricInputType } from '@prisma/client';

export class BandInput {
  @IsString() @MinLength(1) metric!: string;
  @IsNumber() @Min(0) minValue!: number;
  @IsOptional() @IsNumber() maxValue?: number | null;
  @IsNumber() @Min(0) scorePercent!: number;
}

export class WeightInput {
  @IsEnum(DetailerLevel) detailerLevel!: DetailerLevel;
  @IsString() @MinLength(1) metric!: string;
  @IsNumber() @Min(0) weightage!: number;
}

export class FormulaInput {
  @IsEnum(DetailerLevel) detailerLevel!: DetailerLevel;
  @IsOptional() @IsString() secondaryMetric?: string | null;
  @IsNumber() @Min(0) shopWeight!: number;
  @IsNumber() @Min(0) secondaryWeight!: number;
}

/** A NEW aspect (metric) to create as part of saving a rubric version. */
export class MetricDefInput {
  @IsString() @MinLength(1) key!: string;
  @IsString() @MinLength(1) displayName!: string;
  @IsEnum(MetricInputType) inputType!: MetricInputType; // COUNT | HOURS
}

export class CreateRubricVersionDto {
  @IsString() @MinLength(1) versionLabel!: string;

  /** Clone bands/weights/formulas from this version when explicit arrays are omitted (defaults to active). */
  @IsOptional() @IsString() sourceVersionId?: string;

  /** New aspects (metrics) referenced by the bands/weights below — created if their key doesn't exist yet. */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => MetricDefInput) metrics?: MetricDefInput[];

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => BandInput) bands?: BandInput[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => WeightInput) weights?: WeightInput[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => FormulaInput) formulas?: FormulaInput[];

  /** Activate immediately on create. */
  @IsOptional() @IsBoolean() activate?: boolean;
}
