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
  npx prisma migrate deploy || {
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
