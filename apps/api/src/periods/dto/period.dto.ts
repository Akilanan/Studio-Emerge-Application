import { IsInt, IsString, Max, Min } from 'class-validator';

export class CreatePeriodDto {
  @IsString()
  employeeId!: string;

  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @IsInt()
  @Min(1)
  @Max(24)
  periodIndex!: number;
}
