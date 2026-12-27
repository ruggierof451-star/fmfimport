#!/bin/sh
# Build per Vercel. Le migrazioni NON partono mai da sole: solo se MANAGER_RUN_MIGRATIONS=1 (da impostare
# esclusivamente nel progetto/ambiente di PROVA). In produzione si migra a mano, con autorizzazione.
export PRISMA_HIDE_UPDATE_MESSAGE=1
echo "== [1/3] prisma generate"
npx prisma generate || { echo "ERRORE: prisma generate non riuscito."; exit 1; }
if [ "$MANAGER_RUN_MIGRATIONS" = "1" ]; then
  echo "== [2/3] migrazioni (solo ambiente di prova)"
  case "$DATABASE_URL" in
    *schema=manager*) ;;
    *) echo "ERRORE: DATABASE_URL non contiene schema=manager: rifiuto di migrare."; exit 1 ;;
  esac
  case "$DATABASE_URL" in
    *-pooler*) echo "ATTENZIONE: DATABASE_URL usa il pooler di Neon: le migrazioni possono fallire. Usa la stringa DIRETTA (senza -pooler)." ;;
  esac
  # Su Neon il lock consultivo di Prisma può andare in timeout (P1002) se una connessione precedente è rimasta appesa.
  # Migra una sola build alla volta (solo ambiente di prova): disattivo il lock e riprovo con pausa.
  export PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK=1
  ok=0
  for i in 1 2 3; do
    if npx prisma migrate deploy; then ok=1; break; fi
    echo "tentativo $i/3 fallito; riprovo fra 15 secondi (Neon può essere in risveglio)..."; sleep 15
  done
  [ "$ok" = "1" ] || {
    echo "ERRORE: migrazioni fallite (vedi sopra)."
    echo "  P1001/P1002/P1017 o timeout 'advisory lock' → stringa con -pooler o Neon in pausa: usa la diretta e riprova."
    echo "  P3009 → una migrazione precedente è rimasta 'fallita' nel DB di prova: contattare lo sviluppatore (non cancellare tabelle)."
    exit 1
  }
else
  echo "== [2/3] migrazioni saltate (MANAGER_RUN_MIGRATIONS non è 1)"
fi
echo "== [3/3] next build"
next build
