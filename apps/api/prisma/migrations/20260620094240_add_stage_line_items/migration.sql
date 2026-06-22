-- AlterTable
ALTER TABLE "timeline_entries" ADD COLUMN     "lineItemId" TEXT;

-- CreateTable
CREATE TABLE "stage_line_items" (
    "id" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "floor" TEXT NOT NULL DEFAULT '-',
    "name" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "estimatedHours" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stage_line_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stage_line_items_projectId_idx" ON "stage_line_items"("projectId");

-- CreateIndex
CREATE INDEX "stage_line_items_stageId_sequence_idx" ON "stage_line_items"("stageId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "stage_line_items_stageId_floor_name_key" ON "stage_line_items"("stageId", "floor", "name");

-- CreateIndex
CREATE INDEX "timeline_entries_lineItemId_idx" ON "timeline_entries"("lineItemId");

-- AddForeignKey
ALTER TABLE "timeline_entries" ADD CONSTRAINT "timeline_entries_lineItemId_fkey" FOREIGN KEY ("lineItemId") REFERENCES "stage_line_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_line_items" ADD CONSTRAINT "stage_line_items_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "stages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
