# FMF Manager

Gestionale di magazzino (QR, ordini LIVE, scorte condivise sito ↔ TikTok Shop). **App separata dal sito**: proprio
`package.json`, proprio deploy (progetto Vercel con *Root Directory* = `manager`), proprio schema PostgreSQL `manager`.
Il sito (`../`) non importa nulla da qui e questa app non scrive mai nel database del sito.

```bash
cd manager
npm install
cp .env.example .env        # DATABASE_URL con ?schema=manager, MANAGER_AUTH_SECRET
npx prisma migrate deploy   # crea lo schema "manager" (non tocca "public")
npm run inv:demo            # scenario demo (solo DB locale)
npm run dev                 # http://localhost:3200 — accesso con un account ADMIN del sito
INV_TEST_DATABASE_URL="postgresql://…/fmf_test?schema=manager" npm test
```

Documenti: `docs/STATO.md` (avanzamento), `docs/GUIDA.md` (uso quotidiano), `docs/INTEGRAZIONE-SITO.md` (collegamento col sito, ruoli DB, attivazione).
