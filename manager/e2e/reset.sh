#!/bin/sh
# Ricrea il database LOCALE di prova "fmf_e2e" (mai produzione) con tre account di test. Uso: sh e2e/reset.sh dalla cartella manager.
set -e
PSQL="psql -h ${PGHOST:-/tmp} -p ${PGPORT:-5433} -U ${PGUSER:-postgres}"
$PSQL -qc 'DROP DATABASE IF EXISTS fmf_e2e WITH (FORCE)' -c 'CREATE DATABASE fmf_e2e'
export DATABASE_URL="postgresql://${PGUSER:-postgres}@localhost:${PGPORT:-5433}/fmf_e2e?schema=manager"
npx prisma migrate deploy >/dev/null 2>&1
MANAGER_NEW_PASSWORD="E2e-Password-1!" npx tsx scripts/user-create.ts admin@e2e.test ADMIN Admin >/dev/null
MANAGER_NEW_PASSWORD="E2e-Password-2!" npx tsx scripts/user-create.ts op@e2e.test OPERATOR Operatore >/dev/null
MANAGER_NEW_PASSWORD="E2e-Password-3!" npx tsx scripts/user-create.ts view@e2e.test VIEWER Lettore >/dev/null
echo "database fmf_e2e pronto"
