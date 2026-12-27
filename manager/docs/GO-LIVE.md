# Passaggio al gestionale definitivo (go-live)

Obiettivo: lasciare l'ambiente di prova e usare il gestionale per davvero, **senza toccare il sito** e con dati puliti. I passi segnati (TU) li fai tu; nulla viene toccato in produzione senza il tuo ok.

## Prima di partire: lista di controllo
- [x] Test automatici (60) e prove su browser verdi; build di produzione verde; deploy su Vercel verde.
- [ ] (TU) Hai provato dal telefono: aggiungi merce, segna come venduto da scansione, reso, correzione carico, costi standard.
- [ ] (TU) Hai stampato e attaccato almeno un'etichetta e scansionata con la fotocamera.

## 1. Database definitivo (TU, 10 minuti)
I dati di prova (prodotti «[TEST]», vendite finte) **non** devono finire nel gestionale vero. Soluzione più sicura: un database nuovo e vuoto.
1. Neon → Branches → **Create branch** (nome `gestionale-produzione`) partendo dal ramo principale; oppure un progetto Neon nuovo.
2. Copia la stringa **diretta** (senza `-pooler`) del nuovo ramo, aggiungi `&schema=manager`. Non incollarla in chat.

## 2. Progetto Vercel (TU)
1. Nel progetto del gestionale: *Settings → Environments → Production → Branch Tracking* = `feature/fmf-manager` (non serve toccare `master`, né il progetto del sito).
2. Variabili d'ambiente **Production**:
   - `DATABASE_URL` = stringa del nuovo database (con `schema=manager`);
   - `MANAGER_AUTH_SECRET` = nuovo segreto lungo (≥ 32 caratteri casuali, diverso da quello di prova);
   - `INV_QR_ORIGIN` = `https://gestionale.fmfcards.com` (l'indirizzo che userai: finisce dentro i QR delle etichette, **non va cambiato più**: scegli quello definitivo prima di stampare);
   - `MANAGER_RUN_MIGRATIONS` = `1` **solo per il primo deploy**, poi toglila.
3. *Settings → Deployment Protection → Vercel Authentication*: Disabled (il gestionale ha già il suo login).
4. *Settings → Domains*: aggiungi `gestionale.fmfcards.com` e crea nel DNS il CNAME indicato da Vercel.
5. *Redeploy*.

## 3. Primo accesso (TU)
Dal tuo computer (la password non passa dalla riga di comando né da chat):
```bash
DATABASE_URL="…stringa definitiva…" MANAGER_NEW_PASSWORD="…" npm run user:create -- tuo@indirizzo.it ADMIN "Il tuo nome"
```
Poi accedi dal dominio, vai in *Altro → Costi standard* e imposta commissioni e costi.

## 4. Carico iniziale (insieme)
- Giacenze iniziali: *Altro → Importa da CSV*, oppure «Aggiungi merce» prodotto per prodotto (con costo, così i margini sono veri fin da subito).
- Stampa le etichette QR e attaccale. Da qui in poi **ogni movimento passa dal gestionale**.

## 5. Cosa NON cambia
Il sito resta com'è e continua a scalare da solo le sue scorte. Il collegamento sito ↔ gestionale e TikTok si attivano dopo, per fasi, con il tuo ok (vedi `GUIDA-INTEGRAZIONI.md`). Finché non sono collegati, quantità e ordini dei canali vanno tenuti allineati a mano: per questo conviene collegare presto un prodotto pilota.

## 6. Se qualcosa va storto
- Pagina `/api/salute`: dice se il database è a posto.
- Torna indietro: la produzione del sito non è toccata; il gestionale si può mettere offline senza conseguenze.
- Backup: Neon mantiene lo storico per il ripristino a un istante passato (controlla il periodo incluso nel tuo piano).
