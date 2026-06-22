-- CreateEnum
CREATE TYPE "TimelineTeam" AS ENUM ('ARCHITECTURE', 'DETAILING');

-- CreateTable
CREATE TABLE "timeline_entries" (
    "id" TEXT NOT NULL,
    "team" "TimelineTeam" NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "hours" DECIMAL(6,3) NOT NULL,
    "timeIn" TEXT,
    "timeOut" TEXT,
    "projects" TEXT,
    "projectType" TEXT,
    "rev" TEXT,
    "descOfWork" TEXT,
    "stages" TEXT,
    "typeOfWork" TEXT,
    "notes" TEXT,
    "client" TEXT,
    "buildingNo" TEXT,
    "level" TEXT,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timeline_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "timeline_entries_team_date_idx" ON "timeline_entries"("team", "date");

-- AddForeignKey
ALTER TABLE "timeline_entries" ADD CONSTRAINT "timeline_entries_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
