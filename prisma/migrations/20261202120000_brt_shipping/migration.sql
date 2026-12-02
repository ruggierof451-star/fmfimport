-- Peso prodotto (grammi), per calcolare il peso del collo nell'etichetta BRT. Additiva.
ALTER TABLE "Product" ADD COLUMN "weightGrams" INTEGER;

-- Dati della spedizione BRT (vedi lib/brt.ts). Tutte additive e opzionali.
ALTER TABLE "Order" ADD COLUMN "brtNumericRef" INTEGER;
ALTER TABLE "Order" ADD COLUMN "brtAlphanumericRef" TEXT;
ALTER TABLE "Order" ADD COLUMN "brtParcelId" TEXT;
ALTER TABLE "Order" ADD COLUMN "brtLabelPdf" BYTEA;
ALTER TABLE "Order" ADD COLUMN "brtCreatedAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "brtConfirmedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Order_brtNumericRef_key" ON "Order"("brtNumericRef");
