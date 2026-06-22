-- CreateEnum
CREATE TYPE "BillingCurrency" AS ENUM ('INR', 'USD');

-- CreateEnum
CREATE TYPE "BillingPaymentStatus" AS ENUM ('NOT_INVOICED', 'INVOICED', 'RECEIVED');

-- CreateEnum
CREATE TYPE "BillingInvoiceType" AS ENUM ('PROFORMA', 'TAX');

-- CreateTable
CREATE TABLE "billing_projects" (
    "id" TEXT NOT NULL,
    "sno" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "client" TEXT,
    "location" TEXT,
    "projectType" TEXT,
    "currency" "BillingCurrency" NOT NULL DEFAULT 'INR',
    "status" TEXT NOT NULL DEFAULT 'Active',
    "gstin" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_invoices" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "stageNo" INTEGER NOT NULL,
    "stageDescription" TEXT NOT NULL,
    "invoiceNumber" TEXT,
    "invoiceType" "BillingInvoiceType",
    "invoiceDate" DATE,
    "currency" "BillingCurrency" NOT NULL DEFAULT 'INR',
    "amountBilled" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "amountReceived" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "receivedOn" DATE,
    "taxPercent" DECIMAL(5,2) NOT NULL DEFAULT 18,
    "interState" BOOLEAN NOT NULL DEFAULT true,
    "dollarRateWhileReceived" DECIMAL(10,4),
    "dollarRateXe" DECIMAL(10,4),
    "paymentStatus" "BillingPaymentStatus" NOT NULL DEFAULT 'NOT_INVOICED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "billing_projects_sno_idx" ON "billing_projects"("sno");

-- CreateIndex
CREATE INDEX "billing_invoices_projectId_stageNo_idx" ON "billing_invoices"("projectId", "stageNo");

-- AddForeignKey
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "billing_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
