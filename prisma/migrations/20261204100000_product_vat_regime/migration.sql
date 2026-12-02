-- Regime IVA del prodotto (ordinario / del margine). Additiva: default ORDINARY.
CREATE TYPE "VatRegime" AS ENUM ('ORDINARY', 'MARGIN');
ALTER TABLE "Product" ADD COLUMN "vatRegime" "VatRegime" NOT NULL DEFAULT 'ORDINARY';
