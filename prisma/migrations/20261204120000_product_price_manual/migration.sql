-- Prezzo fissato a mano (escluso dal calcolo automatico dal costo). Additiva.
ALTER TABLE "Product" ADD COLUMN "priceManual" BOOLEAN NOT NULL DEFAULT false;
