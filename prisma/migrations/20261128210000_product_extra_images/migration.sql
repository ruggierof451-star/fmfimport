-- Foto aggiuntive del prodotto (galleria nella scheda prodotto). Additiva: default lista vuota.
ALTER TABLE "Product" ADD COLUMN "extraImages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
