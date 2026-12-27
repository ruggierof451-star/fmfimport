# FMF Manager (magazzino QR) — stato di avanzamento

Struttura: app separata in `manager/` (deploy e schema PostgreSQL propri). Branch: `feature/fmf-manager` (nessun merge, deploy o migrazione sul DB reale).
Ultimo aggiornamento: 2026-12-27.

## Architettura esistente (analisi)
- Next.js 16 (App Router) + Prisma 6 + **PostgreSQL**; sessioni JWT (`fmf_session`), ruoli `CUSTOMER/RESELLER/ADMIN`, area `/admin` protetta da `src/proxy.ts` (ruolo riletto dal DB + PIN).
- Scorte oggi: `Product.stockQty` (null = non tracciata). Punti che la toccano: `src/lib/order-stock.ts` (scalo alla creazione ordine, restituzione su annullo/rimborso/pagamento fallito, flag `Order.stockReleased`), `api/checkout`, `api/webhooks/stripe` + `lib/order-payment.ts`, `lib/admin-actions.ts` (modifica manuale), `api/admin/import-toreca`, pagine prodotto/catalogo/feed Google.
- **Componente unico per i movimenti del nuovo sistema:** `src/lib/inventory/service.ts`. Il sito continua a usare `Product.stockQty` finché non si attiva il collegamento per SKU (`InvSku.syncToSite`, di default **false**).
- Il sito NON contiene più nulla del gestionale (solo il ponte inattivo `manager-bridge` e `api/manager/stock`). Il build del sito non applica migrazioni del gestionale: lo schema `manager` si migra a parte, con autorizzazione.

## Fatto e verificato (DB di prova locale `fmf_dev` / `fmf_test`)
| Area | Stato |
|---|---|
| Schema `Inv*` additivo + vincoli CHECK (saldi ≥ 0, riservato+bloccato ≤ fisico) | ✅ 3 migrazioni |
| Registro: carico, scorporo (transazione unica, composizione versionata), accantonamento, prenotazione, uscita, libera, vendita diretta, trasferimento, rettifica motivata, blocco, reso | ✅ test di integrazione |
| Idempotenza per chiave, concorrenza (FOR UPDATE), ordini esterni non coperti → eccezione | ✅ |
| Costi per lotto, quote esatte (somma 380 €), FIFO, "da completare" | ✅ |
| Caso guida Astri Lucenti (tutte le righe) | ✅ |
| QR opaco `/q/<id>`, redirect inerte, etichette PDF A4/termica, decodifica del PNG | ✅ |
| UI: Oggi, Scansiona (fotocamera + jsQR + galleria + ricerca), Prodotti, Carichi, Ordini/LIVE, Movimenti + CSV, Etichette, Integrazioni, Simulatore | ✅ provata in browser (viewport mobile) |
| Aggiornamento live (polling 3 s) con indicatore "dati obsoleti"; conferme bloccate offline | ✅ |
| Coda persistente (outbox) con lease, backoff con jitter, rilettura dell'esito, aumenti sospesi in "Da verificare", riconciliazione | ✅ (solo simulatore) |
| Eventi canale deduplicati, annullamento parziale/in ritardo, eco stock, 36→32→29→41 | ✅ (solo simulatore) |
| API sito→magazzino (`/api/v1`), adattatore HTTP firmato magazzino→sito, ruoli DB separati (provati in locale) | ✅ |
| Regressione sito: `tsc`, 98 test, `next build` | ✅ |

## NON fatto / da fare
- **TikTok Shop reale**: nessun client API (servono credenziali, vedi sotto). Il simulatore NON prova l'integrazione reale.
- **Checkout del sito**: API di prenotazione atomica e ponte lato sito pronti (inattivi); il checkout NON è ancora instradato (vedi INTEGRAZIONE-SITO.md).
- Accoppiamento telefono ↔ PC con QR temporaneo; PWA installabile; bozze offline.
- Ruoli operatore / sola lettura (oggi: solo ADMIN con PIN); tre account personali.
- Aste generiche "Da associare" (UI di associazione riga↔QR), singole carte con foto, QR GRAAD/PSA (alias), prezzi d'asta e margine LIVE, report per box/LIVE/lotto.
- Ordini d'acquisto con ricezioni parziali; importazione giacenze iniziali da CSV; QR di contenitore opzionale.
- Test su iPhone/Android reali (finora solo emulazione Chromium).

## Comandi
```bash
npm install
npx prisma migrate deploy            # su DB di sviluppo
cd manager && npm run inv:demo       # scenario demo (solo DB locale, dati DEMO-)
npm run dev                          # http://localhost:3200 (login con un account ADMIN del sito)
INV_TEST_DATABASE_URL='postgresql://…/fmf_test?schema=manager' npm test
```
