# Provare FMF Manager da browser e iPhone (progetto Vercel separato, ambiente isolato)

Obiettivo: un progetto Vercel **nuovo**, solo per il gestionale, con un database di prova **separato dalla produzione**.
Il sito fmfcards.com non viene toccato: stesso repository, ma progetto, variabili e database diversi.

## 1. Database di prova (Neon) — NON quello del sito
1. Su neon.tech crea un **nuovo progetto** (es. `fmf-manager-prova`), regione Europa. Non usare il progetto del sito.
2. Nella finestra «Connect» **disattiva «Connection pooling»** e copia la stringa **diretta** (l'host NON contiene `-pooler`): le migrazioni e i blocchi di riga del magazzino richiedono una connessione normale. Poi copia la stringa (con `?sslmode=require`) e **aggiungi in fondo `&schema=manager`**.
   Esempio di forma (valori finti): `postgresql://utente:password@host.neon.tech/neondb?sslmode=require&schema=manager`
3. Non incollare mai la stringa in chat né nel repository: va solo nelle variabili di Vercel (passo 3).

## 2. Creare il progetto Vercel
1. Vercel → *Add New… → Project* → importa lo stesso repository GitHub `fmfimport`.
2. **Root Directory: `manager`** (obbligatorio). Framework: Next.js (rilevato).
3. Nome consigliato: `fmf-manager-prova`. Branch di produzione del *progetto*: imposta `feature/fmf-manager`
   (Settings → Git → Production Branch) così nulla parte da `master` per il gestionale.
4. Non collegare dominio fmfcards.com. Usa l'indirizzo `*.vercel.app` assegnato.
5. Settings → Deployment Protection: lascia attiva (o Password) finché provi.

## 3. Variabili d'ambiente (solo nel progetto di prova)
| Nome | Valore |
|---|---|
| `DATABASE_URL` | stringa Neon di prova con `schema=manager` |
| `MANAGER_AUTH_SECRET` | stringa casuale ≥ 32 caratteri (generala con un gestore password) |
| `MANAGER_AUTH_SOURCE` | `local` (account propri del gestionale) |
| `INV_QR_ORIGIN` | l'URL `https://….vercel.app` del progetto (i QR delle etichette puntano lì) |
| `INV_SIMULATOR` | `1` (abilita simulatore canali: solo prova) |
| `MANAGER_RUN_MIGRATIONS` | `1` **solo in questo progetto di prova**: la build applica le migrazioni al DB di prova |
| `CRON_SECRET` | stringa casuale (facoltativa in prova) |

Il build rifiuta di migrare se `DATABASE_URL` non contiene `schema=manager`. In produzione `MANAGER_RUN_MIGRATIONS` resta assente.

## 4. Primo deploy e primo accesso
1. Deploy → la build applica le migrazioni sul DB di prova.
2. Crea il primo account admin dal tuo computer (la password non passa dalla riga di comando):
   ```bash
   cd manager
   DATABASE_URL="…stringa di prova…" MANAGER_NEW_PASSWORD="…" npm run user:create -- tuo@indirizzo.it ADMIN "Il tuo nome"
   ```
3. Apri l'URL su PC e iPhone, accedi. Aggiungi alla schermata Home da Safari (Condividi → Aggiungi a Home).
4. La fotocamera dell'iPhone funziona perché l'URL è HTTPS.
5. Dati dimostrativi (facoltativo, solo DB di prova): `npm run inv:demo` (rifiuta database non locali/produzione se non esplicitamente di prova).

## 4-bis. Controllo di stato
Apri `https://….vercel.app/api/salute`: deve rispondere `{"ok":true}`. Se risponde 503 (o in app compare il riquadro rosso «Database non pronto»), le migrazioni non sono state applicate: verifica `MANAGER_RUN_MIGRATIONS=1`, che `DATABASE_URL` contenga `schema=manager` e rifai il deploy.

## 5. Cosa NON fare
- Non impostare `DATABASE_URL` del sito in questo progetto.
- Non eseguire `roles.sql` né migrazioni sul database di produzione senza autorizzazione.
- Non attivare `MANAGER_API_URL` / `SITE_SYNC_SECRET` sul sito finché non decidi la messa in produzione.
