-- AlterTable
ALTER TABLE "attachments" ADD COLUMN "fileName" TEXT NOT NULL DEFAULT 'attachment';
ALTER TABLE "attachments" ADD COLUMN "storageKey" TEXT NOT NULL DEFAULT '';
ALTER TABLE "attachments" ADD COLUMN "fileSizeBytes" INTEGER NOT NULL DEFAULT 0;
