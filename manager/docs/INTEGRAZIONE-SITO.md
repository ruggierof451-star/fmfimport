# Integrazione col sito e attivazione graduale

## Principi
- **Una sola fonte di verità**: il registro nello schema `manager`. Sito e TikTok sono *canali* che prenotano e ricevono la disponibilità.
- **Nessuno scrive nel DB dell'altro.** Sito → gestionale: API (`/api/v1/…`, chiave `X-Api-Key`, solo hash salvato). Gestionale → sito: endpoint firmato HMAC `POST /api/manager/stock` (quantità *assoluta*, mai delta).
- **Ruoli PostgreSQL separati** (`prisma/roles.sql`): `fmf_site` non ha alcun accesso a `manager`; `fmf_manager` ha DML su `manager`, sola lettura su `User`/`Product` del sito e nessuna scrittura in `public`. Provato su Postgres locale.

## Protezioni (e dove sono provate)
| Rischio | Difesa | Test |
|---|---|---|
| Vendite simultanee sull'ultimo pezzo | riga di saldo `FOR UPDATE` + CHECK `reserved+blocked ≤ onHand` | due checkout / due telefoni / due scorpori |
| Doppia decurtazione | chiave di idempotenza per comando; riserva unica per (canale, ordine, riga); uscita = −fisico −riservato, mai due volte | replay, webhook ×3, uscita dopo annullo |
| Ordine multi-riga parziale | `reserveOrder` atomico: tutte le righe o nessuna (409) | checkout multi-riga |
| Disallineamento canali | outbox persistente, valore ricalcolato dal saldo all'invio, rilettura dell'esito, riconciliazione, aumenti sospesi se "Da verificare" | coda, PARTIAL, API giù |
| Manomissione storico | trigger che vieta UPDATE/DELETE su `InvMovement` | test dedicato |
| Messaggi in ritardo/replay verso il sito | firma HMAC + finestra 5 min + quantità assoluta | `src/lib/manager-bridge.test.ts` (sito) |

## Cosa è già pronto sul sito (inattivo)
- `src/lib/manager-bridge.ts`: client `reserveInManager` / `releaseInManager` + verifica firma.
- `src/app/api/manager/stock/route.ts`: risponde 404 finché `SITE_SYNC_SECRET` non è impostato.

## Cosa NON è ancora attivo (richiede la tua autorizzazione)
1. **Checkout** (`api/checkout`, `order-stock.ts`, webhook Stripe): oggi decurta `Product.stockQty` da solo. Per i prodotti "gestiti dal magazzino" va sostituito con: `reserveInManager(orderNumber, righe)` prima di creare l'ordine (409 → rifiuta), `releaseInManager` su annullo/scadenza/pagamento fallito, e **nessun** decremento locale (altrimenti doppia decurtazione). Si abilita per prodotto pilota, con `MANAGER_API_URL`/`MANAGER_API_KEY` impostati.
2. **TikTok Shop**: nessun client reale (credenziali mancanti). Eventi e coda sono provati solo col simulatore.
3. **Deploy**: nuovo progetto Vercel (Root Directory `manager`), `npx prisma migrate deploy` con un ruolo proprietario, poi `roles.sql`. Prima backup del DB.
4. Ordine consigliato: DB di prova → SKU pilota in sola lettura (confronto) → sincronizzazione attiva su 1 SKU → estensione.
