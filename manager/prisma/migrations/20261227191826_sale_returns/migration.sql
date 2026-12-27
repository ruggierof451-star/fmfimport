-- AlterTable
ALTER TABLE "SaleLine" ADD COLUMN     "feesRefundedCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "refundCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "returnedAt" TIMESTAMP(3),
ADD COLUMN     "returnedCostCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "returnedQty" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'OPEN';

-- CreateTable
CREATE TABLE "SaleReturn" (
    "id" TEXT NOT NULL,
    "saleLineId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "disposition" TEXT NOT NULL,
    "refundCents" INTEGER NOT NULL DEFAULT 0,
    "feesRefundedCents" INTEGER NOT NULL DEFAULT 0,
    "costReturnedCents" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleReturn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SaleReturn_saleLineId_idx" ON "SaleReturn"("saleLineId");

-- CreateIndex
CREATE INDEX "SaleLine_orderRef_idx" ON "SaleLine"("orderRef");

-- AddForeignKey
ALTER TABLE "SaleReturn" ADD CONSTRAINT "SaleReturn_saleLineId_fkey" FOREIGN KEY ("saleLineId") REFERENCES "SaleLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
