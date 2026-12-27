# Report correzioni dopo il test beta del 27/12/2026

## Cause effettive
| # | Problema | Causa verificata nel codice |
|---|---|---|
| 1 | Carico fallito, «relation InvBalance does not exist» | 3 query SQL grezze (`$queryRaw` in `service.ts` ×2 e `channels.ts` ×1) nominavano `"InvBalance"`, `"InvLot"`, `"InvOutbox"` **senza schema**. Prisma qualifica da solo le sue query (`"manager"."…"`), le query grezze no: dipendevano dal `search_path` della connessione, che con il pooler di Neon / connessioni riusate non è garantito. Errore riprodotto con `psql` (stesso messaggio). Le tabelle esistono nello schema `manager` (migrazioni a posto). |
| 2 | Dashboard e storico a zero | Conseguenza di (1): nessun carico veniva registrato. Verificato separatamente dopo la correzione: dashboard, saldi, lotti e movimenti coerenti (controllo SQL `e2e/coerenza.sql`). |
| 3 | Scanner: «video non disponibile» / «Permesso negato» | Il `<video>` veniva creato solo dopo `setCam("on")`, quindi `video.current` era `null` al momento dell'uso → eccezione, poi mal classificata. Inoltre ogni errore diverso da `NotAllowedError` era «non supportato», e «negato» non spiegava come sbloccare Safari. Header `Permissions-Policy: camera=(self)` era corretto. |
| 4 | Galleria | Funzionava: conservata (stesso decodificatore). |
| 5 | Etichette troncate | Il testo veniva accorciato con «…» a una larghezza fissa e il QR/testi avevano posizioni fisse. |
| 6 | Aste: QR non accettato | I campi «ID/QR» passavano il testo come ID interno del database: un QR/URL non corrispondeva mai. Mancava anche la scansione dal campo. |
| 7 | Resi: nota nel prezzo | Tutti i moduli (costo, prezzo, ordine, nota, variazione) condividevano **un solo stato** `text`: i valori «scivolavano» da una modalità all'altra. |
| 8 | (trovato io) Pagina Ordini in errore con prenotazioni aperte | Un Server Component passava una funzione a un Client Component (`CommandButton run=…`): errore di Next.js appena esisteva una riga. |
| 9 | (trovato io) Nessuna diagnosi se il DB non è migrato | Aggiunta diagnostica. |

## Correzioni
- Query grezze qualificate con lo schema letto da `DATABASE_URL` (`src/lib/db-schema.ts`; rifiuta `public`). Test di regressione che fallisce se riappare una query grezza senza schema.
- Controllo `/api/salute` + riquadro rosso «Database non pronto» con la causa se mancano tabelle/migrazioni.
- Scanner riscritto: `<video>` sempre nel DOM, avvio protetto da doppi tocchi e chiusure rapide, ripiego su qualsiasi fotocamera, messaggi distinti (negato con istruzioni iPhone, nessuna fotocamera, occupata, HTTPS), niente scansioni doppie (2,5 s), pulsante **Scatta foto** (funziona anche se il permesso è negato) oltre alla galleria.
- Riconoscimento unico (`resolveSkuId`): QR/URL, ID, codice, certificato GRAAD/PSA, alias; usato da aste, LIVE e associazioni, con pulsante **Scansiona** nel campo.
- Etichette: nome a capo e ridotto (mai troncato), codice su 1–2 righe, margine 2 mm, QR ≥ 40 % del lato corto, layout orizzontale/verticale per formato, caratteri non stampabili sostituiti. Verificato a vista e decodificando il QR dal PDF.
- Resi: un campo = uno stato, azzerati a ogni cambio modalità; motivo (elenco) + nota separati; nessun prezzo nel reso.
- Pagina Ordini: pulsanti spostati in Client Component.
- Atomicità: ogni comando è una transazione unica con chiave di idempotenza (già coperto da test: errore a metà = nessuna scrittura).

## Migrazioni
Nessuna nuova rispetto a quelle già pubblicate sul branch (`staff_pairing_sales`, `sale_lot`, additive). Nessuna modifica distruttiva. Nessun cambiamento al sito.

## Test eseguiti (su database LOCALE, mai produzione)
- 47 test automatici (ledger, concorrenza, idempotenza, canali, report, aste, abbinamento, etichette, schema): tutti OK.
- Test end-to-end su browser con emulazione iPhone 13 e PC (4 script, 50+ controlli): login, creazione prodotti, carico da modulo, dashboard e valore scorte, fotocamera (apertura/chiusura/riapertura), galleria, «scatta foto», `/q/token`, carico +12 con doppio tocco (1 movimento), scorporo (costo 380,00 € esatto), vendita diretta, reso, LIVE (avvio, riserva con URL del QR, chiusura), asta con associazione da QR, uscita senza doppio scarico, report asta 26,27 €, PDF etichette, ruoli (operatore/sola lettura), abbinamento telefono-PC (monouso, scadenza, revoca), coerenza SQL globale dei saldi, 15 pagine senza errori.
- Build del gestionale OK; build/test del sito invariati (nessun file del sito toccato in questo giro).

## Limiti noti / da verificare con voi
- **Safari su iPhone reale**: ho emulato il comportamento con Chromium (fotocamera finta). Il permesso dipende dal vostro iPhone (Impostazioni Safari / sito). Se resta negato: «aA» → Impostazioni sito web → Fotocamera → Consenti; in alternativa «Scatta foto». Va provato sul dispositivo.
- Neon: usare la stringa di connessione **diretta** (senza `-pooler`).
- TikTok reale e checkout del sito: ancora non collegati (voluto).

## Ripetere i test
Automatici: `cd manager && INV_TEST_DATABASE_URL="postgresql://…/fmf_test?schema=manager" npx vitest run`
Browser (serve Postgres locale + Playwright): `cd manager && sh e2e/run.sh`
Manuali sul vostro ambiente di prova: aprire `/api/salute` (deve dire ok), poi seguire la lista in `docs/VERCEL-PROVA.md` §4 e il giro «giornata tipo»: crea prodotti → carico → etichette (PDF termico) → scansione iPhone → LIVE → vendita → asta (Ordini → Da associare) → chiusura LIVE → reso → Movimenti → Report.
