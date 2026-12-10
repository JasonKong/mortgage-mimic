-- CreateEnum
CREATE TYPE "RateType" AS ENUM ('FIXED', 'VARIABLE');

-- CreateEnum
CREATE TYPE "RepaymentType" AS ENUM ('PI', 'IO');

-- CreateTable
CREATE TABLE "lenders" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lenders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "lenderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rateType" "RateType" NOT NULL,
    "fixedTermYears" INTEGER,
    "repayment" "RepaymentType" NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "comparisonRateBps" INTEGER NOT NULL,
    "upfrontFeeCents" INTEGER NOT NULL DEFAULT 0,
    "annualFeeCents" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "rules" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lenders_name_key" ON "lenders"("name");

-- CreateIndex
CREATE INDEX "products_lenderId_idx" ON "products"("lenderId");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_lenderId_fkey" FOREIGN KEY ("lenderId") REFERENCES "lenders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
