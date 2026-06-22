-- Add the Architecture department: two architect roles and two architecture-specific metrics.
-- The scoring engine is data-driven by level, so this only widens the enums; the rubric rows
-- (bands/weights/formulas) for these new values are inserted by the seed.

-- AlterEnum
-- (PostgreSQL adds enum values outside a transaction; one ADD VALUE per statement.)
ALTER TYPE "DetailerLevel" ADD VALUE 'JUNIOR_ARCHITECT';
ALTER TYPE "DetailerLevel" ADD VALUE 'SENIOR_ARCHITECT';

-- AlterEnum
ALTER TYPE "MetricKey" ADD VALUE 'ARCH_QC2';
ALTER TYPE "MetricKey" ADD VALUE 'ARCH_PRESENTATION';
