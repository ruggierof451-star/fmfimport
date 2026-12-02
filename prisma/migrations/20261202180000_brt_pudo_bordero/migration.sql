-- Peso dichiarato a BRT (per il foglio di fine giornata) e punto di ritiro PUDO scelto al
-- checkout. Tutte additive e opzionali.
ALTER TABLE "Order" ADD COLUMN "brtWeightKg" DOUBLE PRECISION;
ALTER TABLE "Order" ADD COLUMN "pudoId" TEXT;
ALTER TABLE "Order" ADD COLUMN "pudoName" TEXT;
