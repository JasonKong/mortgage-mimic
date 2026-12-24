-- CreateEnum
CREATE TYPE "IntegrationKind" AS ENUM ('KYC', 'LENDER', 'ESIGN');

-- CreateEnum
CREATE TYPE "IntegrationStatus" AS ENUM ('PENDING', 'SENT', 'SUCCEEDED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "CommissionStatus" AS ENUM ('EXPECTED', 'PAYABLE', 'PAID', 'CANCELLED');

-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "productId" TEXT;

-- CreateTable
CREATE TABLE "integration_requests" (
    "id" TEXT NOT NULL,
    "kind" "IntegrationKind" NOT NULL,
    "clientId" TEXT NOT NULL,
    "applicationId" TEXT,
    "status" "IntegrationStatus" NOT NULL DEFAULT 'PENDING',
    "providerRef" TEXT,
    "activeKey" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integration_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("provider","eventId")
);

-- CreateTable
CREATE TABLE "commission_rules" (
    "lenderId" TEXT NOT NULL,
    "upfrontBps" INTEGER NOT NULL,
    "trailBps" INTEGER NOT NULL,
    "brokerShareBps" INTEGER NOT NULL,

    CONSTRAINT "commission_rules_pkey" PRIMARY KEY ("lenderId")
);

-- CreateTable
CREATE TABLE "commissions" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "brokerId" TEXT NOT NULL,
    "lenderName" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "loanCents" INTEGER NOT NULL,
    "upfrontBps" INTEGER NOT NULL,
    "trailBps" INTEGER NOT NULL,
    "brokerShareBps" INTEGER NOT NULL,
    "upfrontCents" INTEGER NOT NULL,
    "brokerCents" INTEGER NOT NULL,
    "trailAnnualCents" INTEGER NOT NULL,
    "status" "CommissionStatus" NOT NULL DEFAULT 'EXPECTED',
    "accruedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payableAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "commissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_requests_activeKey_key" ON "integration_requests"("activeKey");

-- CreateIndex
CREATE INDEX "integration_requests_clientId_kind_createdAt_idx" ON "integration_requests"("clientId", "kind", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "commissions_applicationId_key" ON "commissions"("applicationId");

-- CreateIndex
CREATE INDEX "commissions_brokerId_status_idx" ON "commissions"("brokerId", "status");

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_requests" ADD CONSTRAINT "integration_requests_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_lenderId_fkey" FOREIGN KEY ("lenderId") REFERENCES "lenders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
