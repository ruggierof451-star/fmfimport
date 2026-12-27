#!/bin/sh
# Build per Vercel. Le migrazioni NON partono mai da sole: solo se MANAGER_RUN_MIGRATIONS=1 (da impostare
# esclusivamente nel progetto/ambiente di PROVA). In produzione si migra a mano, con autorizzazione.
set -e
npx prisma generate
if [ "$MANAGER_RUN_MIGRATIONS" = "1" ]; then
  case "$DATABASE_URL" in
    *schema=manager*) npx prisma migrate deploy ;;
    *) echo "Rifiuto di migrare: DATABASE_URL non contiene ?schema=manager"; exit 1 ;;
  esac
fi
next build
