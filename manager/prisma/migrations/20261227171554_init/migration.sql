-- CreateEnum
CREATE TYPE "InvSkuKind" AS ENUM ('BOX', 'PACK', 'SINGLE', 'OTHER');

-- CreateEnum
CREATE TYPE "InvMovementType" AS ENUM ('RECEIVE', 'OPEN_OUT', 'OPEN_IN', 'RESERVE', 'RELEASE', 'FULFILL', 'SELL_DIRECT', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUST', 'RETURN', 'BLOCK', 'UNBLOCK');

-- CreateEnum
CREATE TYPE "InvReservationStatus" AS ENUM ('OPEN', 'FULFILLED', 'RELEASED');

-- CreateTable
CREATE TABLE "InvLocation" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvSku" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "InvSkuKind" NOT NULL,
    "game" TEXT NOT NULL,
    "setName" TEXT,
    "language" TEXT,
    "format" TEXT,
    "edition" TEXT,
    "condition" TEXT,
    "qrToken" TEXT NOT NULL,
    "productId" TEXT,
    "safetyThreshold" INTEGER NOT NULL DEFAULT 0,
    "lowStockAt" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "gradingCompany" TEXT,
    "certNumber" TEXT,
    "grade" TEXT,
    "cardNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvSku_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvBalance" (
    "skuId" TEXT NOT NULL,
    "onHand" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "blocked" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvBalance_pkey" PRIMARY KEY ("skuId")
);

-- CreateTable
CREATE TABLE "InvStock" (
    "id" TEXT NOT NULL,
    "skuId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvComposition" (
    "id" TEXT NOT NULL,
    "parentSkuId" TEXT NOT NULL,
    "childSkuId" TEXT NOT NULL,
    "unitsPerParent" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvComposition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvSupplier" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvSupplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvReceipt" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "skuId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitCostCents" INTEGER,
    "lotCode" TEXT,

    CONSTRAINT "InvReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvLot" (
    "id" TEXT NOT NULL,
    "skuId" TEXT NOT NULL,
    "code" TEXT,
    "receivedQty" INTEGER NOT NULL,
    "consumedQty" INTEGER NOT NULL DEFAULT 0,
    "totalCostCents" INTEGER,
    "parentLotId" TEXT,
    "originFifo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvMovement" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "type" "InvMovementType" NOT NULL,
    "skuId" TEXT NOT NULL,
    "lotId" TEXT,
    "locationId" TEXT,
    "channel" TEXT,
    "actor" TEXT NOT NULL,
    "reason" TEXT,
    "deltaOnHand" INTEGER NOT NULL DEFAULT 0,
    "deltaReserved" INTEGER NOT NULL DEFAULT 0,
    "deltaBlocked" INTEGER NOT NULL DEFAULT 0,
    "onHandAfter" INTEGER NOT NULL,
    "reservedAfter" INTEGER NOT NULL,
    "blockedAfter" INTEGER NOT NULL,
    "costCents" INTEGER,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "revenueCents" INTEGER,
    "orderRef" TEXT,
    "lineRef" TEXT,
    "reservationId" TEXT,
    "groupId" TEXT,
    "reversesId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvCommand" (
    "key" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvCommand_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "InvReservation" (
    "id" TEXT NOT NULL,
    "skuId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "orderRef" TEXT NOT NULL,
    "lineRef" TEXT NOT NULL DEFAULT '',
    "qty" INTEGER NOT NULL,
    "qtyFulfilled" INTEGER NOT NULL DEFAULT 0,
    "qtyReleased" INTEGER NOT NULL DEFAULT 0,
    "status" "InvReservationStatus" NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvException" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "orderRef" TEXT NOT NULL,
    "lineRef" TEXT NOT NULL DEFAULT '',
    "skuId" TEXT,
    "qty" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "InvException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvChannelListing" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "skuId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "multiplier" INTEGER NOT NULL DEFAULT 1,
    "mode" TEXT NOT NULL DEFAULT 'SHARED',
    "quota" INTEGER,
    "simulated" BOOLEAN NOT NULL DEFAULT true,
    "lastPushedQty" INTEGER,
    "lastObservedQty" INTEGER,
    "lastVerifiedAt" TIMESTAMP(3),
    "syncStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "lastError" TEXT,
    "simRemoteQty" INTEGER,
    "simMode" TEXT NOT NULL DEFAULT 'OK',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvChannelListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvOutbox" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMP(3),

    CONSTRAINT "InvOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvChannelEvent" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "error" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "InvChannelEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiClient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiClient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvLocation_code_key" ON "InvLocation"("code");

-- CreateIndex
CREATE UNIQUE INDEX "InvSku_code_key" ON "InvSku"("code");

-- CreateIndex
CREATE UNIQUE INDEX "InvSku_qrToken_key" ON "InvSku"("qrToken");

-- CreateIndex
CREATE INDEX "InvSku_kind_idx" ON "InvSku"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "InvSku_gradingCompany_certNumber_key" ON "InvSku"("gradingCompany", "certNumber");

-- CreateIndex
CREATE UNIQUE INDEX "InvStock_skuId_locationId_key" ON "InvStock"("skuId", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "InvComposition_parentSkuId_version_key" ON "InvComposition"("parentSkuId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "InvSupplier_name_key" ON "InvSupplier"("name");

-- CreateIndex
CREATE UNIQUE INDEX "InvReceiptLine_receiptId_lineNo_key" ON "InvReceiptLine"("receiptId", "lineNo");

-- CreateIndex
CREATE INDEX "InvLot_skuId_createdAt_idx" ON "InvLot"("skuId", "createdAt");

-- CreateIndex
CREATE INDEX "InvMovement_skuId_createdAt_idx" ON "InvMovement"("skuId", "createdAt");

-- CreateIndex
CREATE INDEX "InvMovement_orderRef_idx" ON "InvMovement"("orderRef");

-- CreateIndex
CREATE INDEX "InvMovement_groupId_idx" ON "InvMovement"("groupId");

-- CreateIndex
CREATE INDEX "InvMovement_seq_idx" ON "InvMovement"("seq");

-- CreateIndex
CREATE INDEX "InvReservation_skuId_status_idx" ON "InvReservation"("skuId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "InvReservation_channel_orderRef_lineRef_key" ON "InvReservation"("channel", "orderRef", "lineRef");

-- CreateIndex
CREATE UNIQUE INDEX "InvException_channel_orderRef_lineRef_reason_key" ON "InvException"("channel", "orderRef", "lineRef", "reason");

-- CreateIndex
CREATE INDEX "InvChannelListing_skuId_idx" ON "InvChannelListing"("skuId");

-- CreateIndex
CREATE UNIQUE INDEX "InvChannelListing_channel_externalId_key" ON "InvChannelListing"("channel", "externalId");

-- CreateIndex
CREATE INDEX "InvOutbox_status_nextAttemptAt_idx" ON "InvOutbox"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "InvChannelEvent_channel_eventId_key" ON "InvChannelEvent"("channel", "eventId");

-- CreateIndex
CREATE INDEX "LoginAttempt_email_createdAt_idx" ON "LoginAttempt"("email", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApiClient_name_key" ON "ApiClient"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ApiClient_keyHash_key" ON "ApiClient"("keyHash");

-- AddForeignKey
ALTER TABLE "InvBalance" ADD CONSTRAINT "InvBalance_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "InvSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvStock" ADD CONSTRAINT "InvStock_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "InvSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvStock" ADD CONSTRAINT "InvStock_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "InvLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvComposition" ADD CONSTRAINT "InvComposition_parentSkuId_fkey" FOREIGN KEY ("parentSkuId") REFERENCES "InvSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvComposition" ADD CONSTRAINT "InvComposition_childSkuId_fkey" FOREIGN KEY ("childSkuId") REFERENCES "InvSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvReceipt" ADD CONSTRAINT "InvReceipt_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "InvSupplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvReceiptLine" ADD CONSTRAINT "InvReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "InvReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvLot" ADD CONSTRAINT "InvLot_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "InvSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvLot" ADD CONSTRAINT "InvLot_parentLotId_fkey" FOREIGN KEY ("parentLotId") REFERENCES "InvLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvMovement" ADD CONSTRAINT "InvMovement_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "InvSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvReservation" ADD CONSTRAINT "InvReservation_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "InvSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvChannelListing" ADD CONSTRAINT "InvChannelListing_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "InvSku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Vincoli di integrità del registro (categorie disgiunte, nessun saldo negativo).
ALTER TABLE "InvBalance" ADD CONSTRAINT "inv_balance_nonneg" CHECK ("onHand" >= 0 AND "reserved" >= 0 AND "blocked" >= 0 AND "reserved" + "blocked" <= "onHand");
ALTER TABLE "InvStock" ADD CONSTRAINT "inv_stock_nonneg" CHECK ("qty" >= 0);
ALTER TABLE "InvReservation" ADD CONSTRAINT "inv_res_qty" CHECK ("qty" > 0 AND "qtyFulfilled" >= 0 AND "qtyReleased" >= 0 AND "qtyFulfilled" + "qtyReleased" <= "qty");
ALTER TABLE "InvLot" ADD CONSTRAINT "inv_lot_qty" CHECK ("consumedQty" >= 0 AND "consumedQty" <= "receivedQty");
-- I movimenti sono append-only: nessun UPDATE né DELETE (le rettifiche sono storni).
CREATE FUNCTION inv_movement_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'InvMovement è append-only'; END $$;
CREATE TRIGGER inv_movement_no_update BEFORE UPDATE OR DELETE ON "InvMovement" FOR EACH ROW EXECUTE FUNCTION inv_movement_immutable();
