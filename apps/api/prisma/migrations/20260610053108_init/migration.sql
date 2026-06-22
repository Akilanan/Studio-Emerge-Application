-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MANAGER', 'REVIEWER', 'DETAILER');

-- CreateEnum
CREATE TYPE "DetailerLevel" AS ENUM ('JUNIOR', 'SENIOR');

-- CreateEnum
CREATE TYPE "MetricKey" AS ENUM ('QC1', 'QC2', 'EXTERNAL_ERROR', 'RFI_NOT_CAPTURED', 'PRESENTATION', 'RFI_PREPARATION', 'TIMELINE', 'ERROR_DISCUSSION');

-- CreateEnum
CREATE TYPE "MetricInputType" AS ENUM ('COUNT', 'HOURS');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "fullName" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "detailerLevel" "DetailerLevel" NOT NULL,
    "joinDate" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "client" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metrics" (
    "id" TEXT NOT NULL,
    "key" "MetricKey" NOT NULL,
    "displayName" TEXT NOT NULL,
    "inputType" "MetricInputType" NOT NULL,

    CONSTRAINT "metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubric_versions" (
    "id" TEXT NOT NULL,
    "versionLabel" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "rubric_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubric_bands" (
    "id" TEXT NOT NULL,
    "rubricVersionId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "minValue" DECIMAL(12,4) NOT NULL,
    "maxValue" DECIMAL(12,4),
    "scorePercent" DECIMAL(5,4) NOT NULL,

    CONSTRAINT "rubric_bands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_kra_weights" (
    "id" TEXT NOT NULL,
    "rubricVersionId" TEXT NOT NULL,
    "detailerLevel" "DetailerLevel" NOT NULL,
    "metricId" TEXT NOT NULL,
    "weightage" DECIMAL(5,4) NOT NULL,

    CONSTRAINT "role_kra_weights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_score_formulas" (
    "id" TEXT NOT NULL,
    "rubricVersionId" TEXT NOT NULL,
    "detailerLevel" "DetailerLevel" NOT NULL,
    "secondaryMetricId" TEXT,
    "shopWeight" DECIMAL(5,4) NOT NULL,
    "secondaryWeight" DECIMAL(5,4) NOT NULL,

    CONSTRAINT "role_score_formulas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appraisal_periods" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "periodIndex" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appraisal_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drawing_evaluations" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "shopName" TEXT NOT NULL,
    "revision" TEXT,
    "qcReviewer" TEXT,
    "drawingDate" TIMESTAMP(3),
    "estimateMinutes" INTEGER NOT NULL DEFAULT 0,
    "detailingMinutes" INTEGER NOT NULL DEFAULT 0,
    "rubricVersionId" TEXT NOT NULL,
    "computedScore" DECIMAL(6,4) NOT NULL,
    "maxScore" DECIMAL(6,4) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "drawing_evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_scores" (
    "id" TEXT NOT NULL,
    "drawingEvaluationId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "rawValue" DECIMAL(12,4) NOT NULL,
    "weightage" DECIMAL(5,4) NOT NULL,
    "bandPercent" DECIMAL(5,4) NOT NULL,
    "weightedPercent" DECIMAL(6,4) NOT NULL,

    CONSTRAINT "evaluation_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "secondary_track_entries" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "rawValue" DECIMAL(12,4) NOT NULL,
    "bandPercent" DECIMAL(5,4) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "secondary_track_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "employees_userId_key" ON "employees"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "employees_employeeCode_key" ON "employees"("employeeCode");

-- CreateIndex
CREATE INDEX "employees_detailerLevel_idx" ON "employees"("detailerLevel");

-- CreateIndex
CREATE UNIQUE INDEX "projects_code_key" ON "projects"("code");

-- CreateIndex
CREATE UNIQUE INDEX "metrics_key_key" ON "metrics"("key");

-- CreateIndex
CREATE UNIQUE INDEX "rubric_versions_versionLabel_key" ON "rubric_versions"("versionLabel");

-- CreateIndex
CREATE INDEX "rubric_bands_rubricVersionId_metricId_idx" ON "rubric_bands"("rubricVersionId", "metricId");

-- CreateIndex
CREATE UNIQUE INDEX "role_kra_weights_rubricVersionId_detailerLevel_metricId_key" ON "role_kra_weights"("rubricVersionId", "detailerLevel", "metricId");

-- CreateIndex
CREATE UNIQUE INDEX "role_score_formulas_rubricVersionId_detailerLevel_key" ON "role_score_formulas"("rubricVersionId", "detailerLevel");

-- CreateIndex
CREATE INDEX "appraisal_periods_employeeId_year_idx" ON "appraisal_periods"("employeeId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "appraisal_periods_employeeId_year_periodIndex_key" ON "appraisal_periods"("employeeId", "year", "periodIndex");

-- CreateIndex
CREATE INDEX "drawing_evaluations_periodId_idx" ON "drawing_evaluations"("periodId");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_scores_drawingEvaluationId_metricId_key" ON "evaluation_scores"("drawingEvaluationId", "metricId");

-- CreateIndex
CREATE UNIQUE INDEX "secondary_track_entries_periodId_metricId_key" ON "secondary_track_entries"("periodId", "metricId");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubric_versions" ADD CONSTRAINT "rubric_versions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubric_bands" ADD CONSTRAINT "rubric_bands_rubricVersionId_fkey" FOREIGN KEY ("rubricVersionId") REFERENCES "rubric_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubric_bands" ADD CONSTRAINT "rubric_bands_metricId_fkey" FOREIGN KEY ("metricId") REFERENCES "metrics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_kra_weights" ADD CONSTRAINT "role_kra_weights_rubricVersionId_fkey" FOREIGN KEY ("rubricVersionId") REFERENCES "rubric_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_kra_weights" ADD CONSTRAINT "role_kra_weights_metricId_fkey" FOREIGN KEY ("metricId") REFERENCES "metrics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_score_formulas" ADD CONSTRAINT "role_score_formulas_rubricVersionId_fkey" FOREIGN KEY ("rubricVersionId") REFERENCES "rubric_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_score_formulas" ADD CONSTRAINT "role_score_formulas_secondaryMetricId_fkey" FOREIGN KEY ("secondaryMetricId") REFERENCES "metrics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appraisal_periods" ADD CONSTRAINT "appraisal_periods_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawing_evaluations" ADD CONSTRAINT "drawing_evaluations_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "appraisal_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawing_evaluations" ADD CONSTRAINT "drawing_evaluations_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawing_evaluations" ADD CONSTRAINT "drawing_evaluations_rubricVersionId_fkey" FOREIGN KEY ("rubricVersionId") REFERENCES "rubric_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawing_evaluations" ADD CONSTRAINT "drawing_evaluations_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawing_evaluations" ADD CONSTRAINT "drawing_evaluations_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_scores" ADD CONSTRAINT "evaluation_scores_drawingEvaluationId_fkey" FOREIGN KEY ("drawingEvaluationId") REFERENCES "drawing_evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_scores" ADD CONSTRAINT "evaluation_scores_metricId_fkey" FOREIGN KEY ("metricId") REFERENCES "metrics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "secondary_track_entries" ADD CONSTRAINT "secondary_track_entries_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "appraisal_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "secondary_track_entries" ADD CONSTRAINT "secondary_track_entries_metricId_fkey" FOREIGN KEY ("metricId") REFERENCES "metrics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
