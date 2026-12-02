-- Spedizione fissa per i prodotti in importazione (su ordinazione, non in magazzino).
ALTER TABLE "PricingSettings" ADD COLUMN "importShippingFeeCents" INTEGER NOT NULL DEFAULT 1800;
