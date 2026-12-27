-- AlterTable
ALTER TABLE "InvChannelListing" ADD COLUMN     "simMode" TEXT NOT NULL DEFAULT 'OK',
ADD COLUMN     "simRemoteQty" INTEGER;
