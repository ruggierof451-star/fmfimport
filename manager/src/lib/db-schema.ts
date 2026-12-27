import { Prisma } from "@/generated/prisma";

/** Schema PostgreSQL del gestionale, letto da DATABASE_URL (?schema=…). Mai "public": il sito vive lì. */
export function managerSchema(url = process.env.DATABASE_URL ?? ""): string {
  const m = /[?&]schema=([^&#]*)/.exec(url.trim());
  // spazi, a capo e virgolette copiati per errore nelle variabili di Vercel vengono ignorati
  const s = m ? decodeURIComponent(m[1]).trim().replace(/^["']+|["']+$/g, "") : "";
  if (!s) throw new Error('DATABASE_URL non contiene "schema=manager": senza, Prisma userebbe lo schema del sito (public). Aggiungi &schema=manager in fondo alla stringa.');
  if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new Error(`Nome schema non valido in DATABASE_URL (trovato «${s.slice(0, 24)}»): deve essere solo lettere, numeri e _ (es. manager).`);
  if (s === "public") throw new Error("Il gestionale non può usare lo schema public (è quello del sito).");
  return s;
}

/** Tabella qualificata per le query SQL grezze: non dipende dal search_path della connessione (pooler, sessioni riusate). */
export const tbl = (name: string) => Prisma.raw(`"${managerSchema()}"."${name}"`);
export const tblSql = (name: string) => `"${managerSchema()}"."${name}"`;
