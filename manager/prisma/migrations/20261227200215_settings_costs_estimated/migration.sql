-- AlterTable
ALTER TABLE "SaleLine" ADD COLUMN     "costsEstimated" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ManagerSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagerSetting_pkey" PRIMARY KEY ("key")
);
