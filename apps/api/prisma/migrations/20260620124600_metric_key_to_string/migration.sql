-- Convert metrics.key from the MetricKey enum to free-form TEXT (preserving existing values),
-- so admins can add new aspects/metrics at runtime. ALTER ... TYPE preserves the unique index.
ALTER TABLE "metrics" ALTER COLUMN "key" TYPE TEXT USING "key"::text;

-- The enum is now unused.
DROP TYPE "MetricKey";
