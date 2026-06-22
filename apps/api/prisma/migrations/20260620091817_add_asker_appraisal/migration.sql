-- CreateEnum
CREATE TYPE "AskerGrade" AS ENUM ('A', 'B_PERFORMANCE', 'B_COMMITMENT', 'C');

-- CreateTable
CREATE TABLE "asker_reviews" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "department" TEXT,
    "periodLabel" TEXT,
    "reviewDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attitude" DOUBLE PRECISION NOT NULL,
    "skills" DOUBLE PRECISION NOT NULL,
    "knowledge" DOUBLE PRECISION NOT NULL,
    "execution" DOUBLE PRECISION NOT NULL,
    "results" DOUBLE PRECISION NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "grade" "AskerGrade" NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "asker_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asker_sub_scores" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "parameter" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "asker_sub_scores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "asker_reviews_employeeId_idx" ON "asker_reviews"("employeeId");

-- CreateIndex
CREATE INDEX "asker_sub_scores_reviewId_idx" ON "asker_sub_scores"("reviewId");

-- AddForeignKey
ALTER TABLE "asker_reviews" ADD CONSTRAINT "asker_reviews_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asker_reviews" ADD CONSTRAINT "asker_reviews_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asker_reviews" ADD CONSTRAINT "asker_reviews_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asker_sub_scores" ADD CONSTRAINT "asker_sub_scores_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "asker_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;
