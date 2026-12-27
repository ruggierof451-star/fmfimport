# Guida alle integrazioni: sito FMF Cards e TikTok Shop

Principio: **il gestionale è l'unica fonte di verità delle quantità**. Sito e TikTok gli dicono "è arrivato un ordine / è stato pagato / è stato annullato" e ricevono "la quantità vendibile ora è N". Niente si attiva senza la tua autorizzazione, una fase alla volta, sempre con un solo prodotto pilota prima.

## A. Sito (già in gran parte pronto)

### Cosa fa oggi il sito (verificato nel codice)
- **Bonifico**: all'ordine scala subito `Product.stockQty` (`reserveStockInTx`), restituisce se l'ordine è annullato/scaduto.
- **Carta**: le scorte si scalano solo a pagamento riuscito (webhook Stripe).
- Le **varianti** (es. "busta singola") non hanno scorta propria: oggi non toccano il magazzino. Nel gestionale vanno collegate a un prodotto con un moltiplicatore.

### Cosa cambia con il gestionale (3 punti di aggancio, nessuna riscrittura)
| Evento sul sito | Chiamata al gestionale | Effetto |
|---|---|---|
| Ordine creato con **bonifico** | `reserveInManager(orderRef, righe)` | merce **riservata**: sparisce dal vendibile di sito e TikTok; se non c'è disponibilità l'ordine è rifiutato |
| **Pagamento riuscito** (webhook Stripe, oppure tu segni "bonifico ricevuto") | carta: riserva + `markPaidInManager(orderRef)`; bonifico: `markPaidInManager` | merce **esce** dal magazzino |
| Ordine annullato / scaduto / pagamento fallito | `releaseInManager(orderRef, motivo)` | merce torna disponibile |
Il numero d'ordine del sito diventa il collegamento della vendita (pagina Vendite e resi).
Per i prodotti **non ancora gestiti dal gestionale** il sito continua come oggi (scalo locale): si attiva **prodotto per prodotto**. Quando un prodotto è gestito dal gestionale, il sito **non** deve più scalare `stockQty` (altrimenti doppio scarico): il sito mostra la quantità che gli arriva dal gestionale (`POST /api/manager/stock`, firmato, quantità assoluta).

### Fasi
1. **Sola lettura**: collego i prodotti ai codici del gestionale e confronto le quantità del sito con quelle del gestionale. Nessuna scrittura.
2. **Prodotto pilota**: attivi la gestione per UN prodotto (variabili d'ambiente nel progetto del sito: `MANAGER_API_URL`, `MANAGER_API_KEY`, `SITE_SYNC_SECRET`; chiave creata da me nel gestionale, mostrata una volta sola). Provi acquisto con carta, con bonifico, annullo, scadenza.
3. **Estensione** a tutti i prodotti, in lotti.
Ogni fase ha un modo per tornare indietro in un minuto (basta togliere la variabile d'ambiente: il sito riprende a scalare da solo).

### Cosa serve da te
Autorizzazione a toccare il checkout del sito (branch dedicato, mai su master senza il tuo ok), accesso a Vercel del sito per le variabili, e un prodotto pilota.

## B. TikTok Shop (l'incognita: cosa comporta davvero)

> Le specifiche delle API TikTok cambiano e variano per regione: quello che segue è lo schema generale che conosco; **ogni dettaglio va confermato nella documentazione del Partner Center al momento della registrazione**. Non ho potuto leggerla da qui.

### Cosa è necessario
1. **Account sviluppatore** su TikTok Shop **Partner Center** (regione Europa/Italia), con la stessa identità del tuo negozio venditore.
2. **Creare un'app** ("app privata per il proprio negozio" se disponibile, altrimenti app personalizzata) e chiedere le **autorizzazioni (scope)**: prodotti/inventario, ordini, logistica, finanza (per le commissioni reali). Alcune autorizzazioni richiedono **revisione di TikTok: possono volerci giorni o settimane**. È il collo di bottiglia: da iniziare subito.
3. **Autorizzare l'app dal tuo negozio** (OAuth): ottieni un token di accesso con scadenza (da rinnovare automaticamente) e l'identificativo del negozio. Ogni richiesta è **firmata** (HMAC con la chiave segreta dell'app).
4. **Chiave app e segreto**: li inserisci tu in un modulo sicuro (mai in chat né nel codice). Se compaiono altrove vanno rigenerati.

### Cosa so fare io con quelle API
- **Quantità**: aggiornare l'inventario di ogni SKU (è l'azione "scala su TikTok").
- **Ordini**: ricevere notifiche (webhook) di ordine creato/pagato/annullato e rileggerli per sicurezza (se una notifica si perde, la verifica periodica la recupera).
- **Prodotti**: leggere l'elenco per associare gli SKU TikTok ai prodotti del gestionale (una volta sola, da schermata).
- **Commissioni reali**: di solito arrivano **dopo**, con i resoconti di pagamento (settimane dopo la consegna): fino ad allora si usa la stima dei Costi standard, poi si sostituisce col dato vero.

### Cose da chiarire con la documentazione prima di promettere
- Come si riconosce un ordine **da LIVE o da asta** (campi dell'ordine) e se il nome del prodotto dell'asta è generico → resta il flusso "da associare" con scansione del QR.
- Se l'API consente di aggiornare le quantità di tutte le inserzioni e con che limiti di frequenza.
- Se i resi/rimborsi generano un evento (altrimenti si registrano da "Vendite e resi").

### Fasi TikTok
1. **Solo lettura**: collego l'app, leggo prodotti e ordini, nessuna scrittura. Verifico che i numeri coincidano con quelli reali.
2. **Pilota**: un solo prodotto, quantità scritte su TikTok dal gestionale; prove con ordini veri.
3. **Tutti i prodotti**, con controllo periodico che le quantità di TikTok coincidano con quelle del gestionale (differenze → segnalate, mai corrette in silenzio).

## C. Cosa devo costruire (lavoro mio)
- Client TikTok: OAuth con rinnovo token, firma richieste, aggiornamento inventario, lettura ordini/prodotti, ricezione webhook.
- Lavoro periodico (cron): invio coda aggiornamenti, riconciliazione giornaliera, scadenza ordini non pagati. Su Vercel il cron al minuto richiede il piano Pro; sul piano gratuito è solo giornaliero (le notifiche immediate si elaborano comunque all'arrivo).
- Collegamento nel checkout del sito (3 punti sopra), dietro interruttore.
- Schermata di associazione prodotto ↔ inserzione con anteprima e controlli.

## D. Rischi e come sono coperti
Doppio scarico → un solo "proprietario" della quantità per prodotto, comandi idempotenti. Ordini in ritardo/duplicati → deduplicati per id evento. TikTok non raggiungibile → coda persistente con ritentativi; nel frattempo il vendibile viene ridotto in modo prudente. Modifica manuale su TikTok → segnalata come "Da verificare", mai trattata come carico.
