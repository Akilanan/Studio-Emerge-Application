-- CreateEnum
CREATE TYPE "EmploymentStatus" AS ENUM ('PROBATION', 'CONFIRMED', 'NOTICE', 'EXITED');

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "employmentStatus" "EmploymentStatus" NOT NULL DEFAULT 'CONFIRMED',
ADD COLUMN     "reportingManagerId" TEXT;

-- CreateIndex
CREATE INDEX "employees_reportingManagerId_idx" ON "employees"("reportingManagerId");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_reportingManagerId_fkey" FOREIGN KEY ("reportingManagerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
