#!/bin/sh
# Test end-to-end su browser (Playwright, emulazione iPhone/PC) contro un DB LOCALE usa-e-getta. Uso (da manager): sh e2e/run.sh
# Richiede Postgres locale e Playwright installato globalmente (NODE_PATH).
export S="${S:-/tmp/fmf-e2e}"; mkdir -p "$S"
pkill -f "next dev -p 3200" 2>/dev/null; sleep 1
sh e2e/reset.sh
export DATABASE_URL="postgresql://${PGUSER:-postgres}@localhost:${PGPORT:-5433}/fmf_e2e?schema=manager" MANAGER_AUTH_SECRET="e2e-secret-e2e-secret-e2e-secret-123456" MANAGER_AUTH_SOURCE=local INV_SIMULATOR=1 INV_QR_ORIGIN=http://localhost:3200
(npx next dev -p 3200 > "$S/dev.log" 2>&1 &)
sleep 9; curl -s -o /dev/null localhost:3200/login
for f in e2e1 e2e2 e2e3 e2e4 e2e5; do echo "== $f"; node e2e/$f.js || exit 1; done
pkill -f "next dev -p 3200"
