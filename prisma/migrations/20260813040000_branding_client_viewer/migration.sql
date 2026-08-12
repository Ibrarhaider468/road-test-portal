-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'CLIENT_VIEWER';

-- AlterTable companies
ALTER TABLE "companies" ADD COLUMN "brandPrimaryColor" TEXT;
ALTER TABLE "companies" ADD COLUMN "logoStorageKey" TEXT;

-- AlterTable users
ALTER TABLE "users" ADD COLUMN "clientProjectId" TEXT;

CREATE INDEX "users_clientProjectId_idx" ON "users"("clientProjectId");

ALTER TABLE "users" ADD CONSTRAINT "users_clientProjectId_fkey" FOREIGN KEY ("clientProjectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
