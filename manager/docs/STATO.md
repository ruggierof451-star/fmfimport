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


## Aggiornamento — ruoli, abbinamento, LIVE, report, import

| Area | Stato |
|---|---|
| Ruoli ADMIN / OPERATOR / VIEWER, account personali (`StaffUser`), permessi per azione, costi nascosti ai non-admin | Fatto, testato |
| Abbinamento telefono→PC (QR monouso 3 min, revoca, scarto scansioni obsolete, contesto ordine) | Fatto, 3 test |
| Aste/inserzioni generiche "Da associare", esemplare unico riservato per LIVE, rifiuto carta già venduta | Fatto, testato (97−60−8,73−2=26,27 €) |
| LIVE (sessioni, room_id, chiusura libera gli esposti), righe vendute con dati economici | Fatto |
| Report margini per canale / LIVE / box aperto (594−53,46−20−380=140,54 €), incompleti mai azzerati, costo storico immutabile | Fatto, testato |
| Alias QR certificati (GRAAD/PSA, domini ammessi, nessun URL aperto), associazione manuale | Fatto |
| Import CSV giacenze con anteprima/validazione | Fatto, testato |
| Build Vercel senza migrazioni automatiche (solo `MANAGER_RUN_MIGRATIONS=1` in prova, solo schema=manager) | Fatto |
| Guida Vercel + DB di prova | `docs/VERCEL-PROVA.md` |

## Ancora da fare / da verificare con voi
- TikTok Shop reale: richiede credenziali (guida passo-passo quando vorrete attivarlo). Finora solo simulatore: **nessuna integrazione reale è verificata**.
- Collegamento del checkout del sito al ponte: preparato, **non attivato**.
- Ordini di acquisto con ricezioni parziali: i carichi parziali esistono; manca l'ordine fornitore come documento a sé.
- PWA offline per le bozze, foto delle carte singole, UI riconciliazione dedicata e modalità go-live a tre stati (oggi: simulatore/HTTP).

## Correzioni beta 27/12 (vedi REPORT-CORREZIONI-BETA.md)
Query SQL con schema esplicito, scanner riscritto, etichette adattive, QR unificato (aste/LIVE), form resi, pagina Ordini, diagnostica DB, suite end-to-end `e2e/`.

## Vendite collegate all'ordine e resi (28/12)
- Ogni vendita ha il **numero d'ordine** del sito o di TikTok (`orderRef`); vendite dirette `DIR-000001`, manuali `MAN-000001`. Pagina **Vendite e resi** con ricerca per numero.
- **Reso a distanza di giorni** (totale o parziale): storna rimborso, costo e commissioni restituite; la merce rientra, va in quarantena o viene scartata; i canali si riallineano da soli. La vendita originale resta nello storico (tabella `SaleReturn`).
- **Annullamento** di un ordine non ancora evaso: libera la merce, la riga diventa «Annullata» ed esce dai margini.
- L'API del sito accetta `title` e `revenueCents` per riga; `orderRef` = numero ordine del sito.

## Pulsanti con nomi chiari, modifica prodotto, collegamenti (28/12)
- Operazioni rinominate con spiegazione: Aggiungi merce, Apri box, Registra ordine, Spedisci ordine, Vendita al banco, Sposta merce, Merce tornata (reso senza ordine), Correggi quantità (collezione, regalo, perdita, errore: sempre con motivo).
- «Modifica scheda» (nome, espansione, lingua, soglie…): codice e QR non cambiano. «Archivia prodotto» solo a magazzino vuoto e senza collegamenti.
- Integrazioni: collegamento prodotto ↔ inserzione sito/TikTok dall'interfaccia.
- Build: lock consultivo Prisma disattivato (solo ambiente di prova) + 3 tentativi, per il timeout P1002 su Neon.

## Carichi modificabili/eliminabili (28/12)
- Carico: modifica fornitore/documento/nota sempre; costo finché la merce non è usata. «Elimina» = annullo con storno (resta nello storico come «Annullato»), solo se la merce è intatta e non riservata. Migrazione additiva `receipt_void`.

## Vendita in un tocco (28/12)
- Operazioni ridotte a: Segna come venduto · Aggiungi merce · Apri box · Merce tornata · Correggi quantità. Tolti: vendita al banco, sposta merce, spedisci ordine (dalla scheda prodotto).
- «Segna come venduto»: scansioni il QR → propone l'ordine/asta appena arrivato (anche «da associare») oppure nuova vendita su TikTok Live/Asta/Negozio/Sito (l'ultima scelta resta memorizzata). Scala subito magazzino e canali. Dopo la scansione di un solo prodotto si apre già in questa modalità.
- Prezzo e costi di ogni vendita correggibili in «Vendite e resi». Quantità correggibili anche da «Modifica scheda».

## Quando scala la merce (28/12)
- **TikTok**: scala subito all'arrivo dell'ordine (si paga all'acquisto). Se il pagamento non riesce / l'ordine salta (`ORDER_CANCELLED`), la merce rientra da sola e la vendita diventa «Annullata». A mano: pulsante «Pagamento non riuscito» in Vendite e resi.
- **Sito**: l'ordine **prenota** (vendibile già sceso su sito e TikTok, nessun doppione sull'ultimo pezzo); la merce esce a pagamento riuscito (`ORDER_PAID` o `POST /api/v1/reservations/paid`, per Stripe e bonifico). Non pagato entro 7 giorni (`SITE_UNPAID_DAYS`): `POST /api/v1/maintenance/expire-unpaid` (da chiamare 1 volta al giorno) libera la merce.

## Costi standard e guadagno netto (28/12)
- **Altro → Costi standard**: commissione % e quota fissa per canale, spedizione e imballo per ordine. Ogni vendita li applica da sola come **stima** (etichetta «stima»), senza mai sovrascrivere dati reali del canale; correggendo i costi dalla vendita la stima diventa dato confermato. Se correggi il prezzo, la commissione stimata si ricalcola.
- **Oggi**: guadagno netto di oggi / 7 giorni / 30 giorni (solo amministratori). Migrazione additiva `settings_costs_estimated`.
