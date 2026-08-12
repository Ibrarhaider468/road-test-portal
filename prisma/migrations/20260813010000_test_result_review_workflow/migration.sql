-- AlterTable
ALTER TABLE "test_results" ADD COLUMN "locked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "test_results" ADD COLUMN "rejectedByUserId" TEXT;
ALTER TABLE "test_results" ADD COLUMN "rejectionReason" TEXT;
ALTER TABLE "test_results" ADD COLUMN "supersedesId" TEXT;
ALTER TABLE "test_results" ADD COLUMN "rejectedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "test_results_status_idx" ON "test_results"("status");
CREATE INDEX "test_results_supersedesId_idx" ON "test_results"("supersedesId");

-- AddForeignKey
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_rejectedByUserId_fkey" FOREIGN KEY ("rejectedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "test_results"("id") ON DELETE SET NULL ON UPDATE CASCADE;
