-- AlterEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'CANCELED', 'TRIALING', 'INCOMPLETE', 'UNPAID');

-- AlterEnum
CREATE TYPE "BillingProvider" AS ENUM ('NONE', 'STRIPE', 'JAZZCASH', 'EASYPAISA', 'MANUAL');

-- AlterTable
ALTER TABLE "companies" ADD COLUMN "subscriptionStatus" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "companies" ADD COLUMN "billingProvider" "BillingProvider" NOT NULL DEFAULT 'NONE';
ALTER TABLE "companies" ADD COLUMN "stripeCustomerId" TEXT;
ALTER TABLE "companies" ADD COLUMN "stripeSubscriptionId" TEXT;
ALTER TABLE "companies" ADD COLUMN "currentPeriodEnd" TIMESTAMP(3);

CREATE UNIQUE INDEX "companies_stripeCustomerId_key" ON "companies"("stripeCustomerId");

-- CreateTable
CREATE TABLE "sales_inquiries" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "companyName" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifyMeta" JSONB,

    CONSTRAINT "sales_inquiries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sales_inquiries_companyId_idx" ON "sales_inquiries"("companyId");
CREATE INDEX "sales_inquiries_status_idx" ON "sales_inquiries"("status");

ALTER TABLE "sales_inquiries" ADD CONSTRAINT "sales_inquiries_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
