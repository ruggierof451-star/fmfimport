-- PIN di accesso all'area admin (secondo fattore oltre al login). Riga singola, hash bcrypt.
-- Nessun PIN precaricato: al primo accesso l'admin lo sceglie dal tastierino (pagina
-- /admin-sblocca), così il codice non compare mai nel repository.
CREATE TABLE "AdminAccessPin" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "pinHash" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    CONSTRAINT "AdminAccessPin_pkey" PRIMARY KEY ("id")
);
