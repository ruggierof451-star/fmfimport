# Audit FMF Manager — stato reale rispetto al progetto originario (27/12/2026)

Metodo: lettura di database, backend (service/azioni/API), frontend e prova su browser. Una voce di menu o una pagina **non** conta come funzione completa.
Legenda: **1** completa · **2** parziale · **3** solo grafica · **4** nel backend ma non raggiungibile dall'interfaccia · **5** assente · **6** presente ma non funzionante.

## A. Moduli del progetto originario
| Modulo | Stato | Verificato / cosa manca |
|---|---|---|
| Dashboard aziendale | **2** | Ci sono: KPI 24h (carichi, uscite, resi, ricavi vendite dirette), disponibilità per prodotto, sotto soglia, stato canali, valore scorte. Mancano: ricavi **netti** e margini, vendite per canale/LIVE, capitale per categoria, grafici. |
| Magazzino centralizzato (registro unico) | **1** | Saldi con blocco di riga, movimenti immutabili (trigger), chiavi di idempotenza, vincoli CHECK, test di concorrenza e doppio tocco. |
| Prodotti, giacenze, lotti | **2** | Creazione con codice/QR automatici, scheda con saldi, ubicazioni, lotti FIFO e costi. Mancano: **modifica/disattivazione** di un prodotto da interfaccia, collegamento al prodotto del sito (`productId`) e **mappatura inserzioni canale** (4: esistono nel database, nessuna pagina per crearle). |
| Carichi e scarichi | **1** | Carico con documento, sconto %, spese ripartite al centesimo, costo "da completare"; uscite da prenotazione, vendita diretta, trasferimenti, rettifiche. |
| Scorporo box | **1** | Prova: 1 box da 380 € → 36 buste, costo totale 380,00 € esatto (quote cumulative), ripetizione sicura, tutto in una transazione. |
| Acquisti e fornitori | **2** | Il fornitore è un testo nel carico (si crea da solo). Manca anagrafica fornitori, storico per fornitore. |
| Ordini di acquisto e ricezione merce | **5** | Esistono solo i carichi (anche parziali) senza un ordine a monte; nessuna "merce in arrivo". |
| Costi e margini | **2** | Margine per riga, box aperto, canale, LIVE; costo storico immutabile; righe incomplete mai azzerate. **Manca il modello delle commissioni**: oggi ogni importo (commissione, spedizione, pubblicità) va fornito dal canale riga per riga; nessuna % configurabile (9 % TikTok variabile), nessuna campagna pubblicitaria, nessun ricavo netto per prodotto/giorno. |
| Carte singole raw e gradate | **2** | Scheda con società, certificato (duplicati bloccati), voto, alias QR, riconoscimento GRAAD/PSA da QR. Mancano: foto, prezzo di listino/valutazione, modifica. |
| Crazy Pick (premi, composizione, riserva) | **5** | Nessun modello, pagina o logica. |
| Gestione LIVE | **2** | Apertura/chiusura, riserva esemplari, associazione per `room_id`; alla chiusura gli esposti si liberano. Mancano: vendite LIVE in tempo reale da TikTok (oggi solo simulatore) e vista "LIVE in corso". |
| Report economici/operativi LIVE | **2** | Filtro per LIVE nel Report; manca un report LIVE dedicato (incassi, costi, margine, venduto/invenduto, durata). |
| Aste | **2** | Evento d'asta → riga "da associare" → associazione con QR → uscita; margine 26,27 € verificato. **Manca il flusso che desideri**: scansioni la busta e il sistema la collega da solo all'ultima asta/ordine aperto. |
| Resi | **2** | Reso su articolo (quarantena / rientra / scarto) con motivo e nota; giacenza corretta. Non collegato alla vendita originale, non storna ricavi/margine, nessun rimborso. |
| Scanner QR universale | **1** | Fotocamera (confermata da te su iPhone), scatta foto, galleria, ricerca; QR/URL, token, codice, certificato; un solo riconoscimento ovunque. |
| Etichette | **1** | A4 e termica con dimensioni libere, testo adattivo, QR ≥ 40 %, caratteri non stampabili gestiti. |
| Account, ruoli, permessi | **1** | Admin/Operatore/Sola lettura, permessi per azione, costi nascosti, disattivazione, anti brute-force. Manca registro accessi. |
| Storico operazioni | **1** | Movimenti immutabili con filtri, dettaglio e CSV (costi solo se permesso). |
| Desktop e mobile | **1** | Layout responsive provato su iPhone emulato e PC; fotocamera su iPhone reale confermata. Non è installabile in modo offline (solo manifest). |
| Predisposizione sincronizzazione sito | **2** | Pronti: API di prenotazione/rilascio/disponibilità, invio quantità firmato, ponte lato sito **scritto e non attivato**. Manca: attivazione nel checkout, interfaccia di mappatura, webhook ricevente. |
| Predisposizione TikTok Shop | **2** | Outbox con riprova, verifica a lettura, riconciliazione, regole ultima unità, tutto provato col simulatore. **Collegamento reale assente (5)**: nessun client API, nessuna ricezione ordini/webhook, nessun recupero commissioni. |

## B. Funzioni aggiuntive proposte
| Funzione | Stato | Note |
|---|---|---|
| Inventario fisico tramite QR | **5** | Serve sessione di conteggio, scansione per ubicazione, differenze e rettifiche in blocco. |
| Ubicazione prodotti | **2** | Ubicazioni, giacenza per ubicazione, trasferimenti. Manca: gestione/modifica ubicazioni, QR ubicazione, ricerca "dove sta". |
| Avvisi scorte basse | **2** | Soglia per prodotto ed elenco "sotto soglia"; nessuna notifica attiva. |
| Analisi invenduti | **2** | "Fermi da 30 giorni" nel Report; mancano età del lotto, filtri, azioni. |
| Capitale immobilizzato | **2** | Valore scorte al costo totale; mancano per categoria/età/fornitore. |
| Prenotazione giacenze | **1** | Atomica, multi-riga, idempotente, rilascio, parziali. |
| Merce in arrivo | **5** | Dipende dagli ordini di acquisto. |
| Spese aziendali | **5** | Nessun modello (servono per il margine "vero" oltre quello di contribuzione). |
| Rettifiche inventariali | **1** | Solo admin, motivo obbligatorio, tracciate. |
| Esportazione dati | **2** | Solo movimenti CSV; mancano prodotti, giacenze, vendite, report. |
| Storico prezzi | **5** | Costi per lotto sì (storico costi di acquisto parziale); nessuno storico prezzi di vendita/listino. |
| Gestione centralizzata ordini | **2** | Coda di preparazione per canale ed eccezioni; manca la scheda ordine completa (righe, canale, costi, stato spedizione). |

## C. Incoerenze, duplicazioni, rischi architetturali
1. **Margine incompleto per ordini manuali (reale)**: «Prepara ordine» crea la prenotazione ma **non** la riga venduta: dopo l'uscita il margine non esiste. Da correggere con priorità (ogni uscita deve generare/aggiornare una vendita).
2. Le vendite hanno due fonti di costo (movimento e riga venduta): oggi coerenti (copia al momento dell'uscita) ma vanno unificate con un solo punto di scrittura.
3. Ricavi/commissioni dipendono da valori inseriti per riga: serve un **modello di costi** (percentuali per canale con valore effettivo successivo, spedizione, pubblicità, imballo).
4. **Nessun cron programmato** sul gestionale: le riprove della coda verso i canali partono solo dopo una scrittura o a mano. Serve un job periodico (o worker) prima dell'attivazione.
5. **Nessun endpoint webhook** per ordini TikTok (oggi eventi solo da simulatore).
6. Doppioni di percorso: «Prepara ordine» sulla scheda e «Coda ordini»; «Simulatore» e «Integrazioni» → verranno unificati nella nuova navigazione.
7. Prodotti non modificabili dopo la creazione (nome, soglia, formato).
8. La connessione al database deve essere diretta (non pooler): documentato e verificato da `/api/salute`.
9. Dipendenze: costi/margini ← vendite ← mappatura inserzioni ← integrazioni; ordini di acquisto ← fornitori ← carichi; resi ← vendite.

## D. Roadmap
### Fase 1 — indispensabile per la versione ufficiale
1. **Ogni vendita genera la riga venduta** (ordini manuali, diretta, canali) e un'unica regola per costo e margine. *(bug di coerenza)*
2. **Modello costi e ricavi netti**: percentuale commissione per canale con data di validità, override per singola vendita, spedizione, pubblicità/campagne, imballo; stima alla vendita e **riconciliazione con i dati reali** quando il canale li comunica. Dashboard **ricavi lordi/netti per vendita, per prodotto, per LIVE, per giorno**, con la scomposizione «pagato 2 € → venduto 3,50 € → − commissioni − … = guadagno».
3. **Scansione = vendita**: scansioni la busta/carta e il sistema propone l'ultimo ordine/asta non evaso compatibile (un tocco per confermare), poi scala il sito e TikTok.
4. **Mappatura prodotti ↔ inserzioni** (sito/TikTok) da interfaccia, con moltiplicatori e quote.
5. Anagrafica fornitori, **ordini di acquisto con ricezione parziale** e merce in arrivo.
6. Modifica/disattivazione prodotti; resi collegati alla vendita (storno margine, rimborso).
7. Inventario fisico tramite QR con differenze e rettifiche.
8. Attivazione sito (checkout → prenotazione) e **client TikTok Shop** in tre passi: solo lettura/confronto → sincronizzazione su prodotto pilota → piena. Serve la tua autorizzazione e le credenziali.
9. Job periodico per la coda e la riconciliazione; esportazioni CSV complete.

### Fase 2 — dopo il lancio
Crazy Pick (composizione premi e riserve), report LIVE dedicato, spese aziendali e margine netto aziendale, storico prezzi, foto carte, notifiche scorte, modalità offline, QR ubicazione, grafici avanzati.

## E. Collegamento reale con TikTok Shop — cosa è realistico
- Ordini e vendite in tempo reale: tramite app **Partner Center** autorizzata sul vostro negozio e **webhook** di TikTok. Va verificato con le API reali se gli ordini d'**asta** indicano prezzo finale e `room_id` (finora sono ipotesi simulate).
- Le **commissioni effettive, campagne pubblicitarie e spedizioni a carico** spesso arrivano solo con gli estratti/liquidazioni: all'inizio il netto è una **stima** (con la vostra % del momento), poi si **riconcilia** con il dato reale. Non prometto un netto esatto al secondo.
- Nulla di reale parte senza il vostro via libera: ora tutto è nel simulatore.

## F. Già eseguito in questo giro (non è una funzione nuova della lista)
Codici interni automatici e progressivi (BOX-0001, BST-0001, CAR-0001, ALT-0001; contatore atomico, nessun duplicato anche in parallelo), grafica chiara con navigazione semplificata (5 voci + «Altro»), azioni rapide in Oggi.
