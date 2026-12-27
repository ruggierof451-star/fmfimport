import { Prisma } from "@/generated/prisma";

/** Schema PostgreSQL del gestionale, letto da DATABASE_URL (?schema=…). Mai "public": il sito vive lì. */
export function managerSchema(url = process.env.DATABASE_URL ?? ""): string {
  const m = /[?&]schema=([^&]+)/.exec(url);
  const s = m ? decodeURIComponent(m[1]) : "manager";
  if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new Error("Nome schema non valido in DATABASE_URL.");
  if (s === "public") throw new Error("Il gestionale non può usare lo schema public (è quello del sito).");
  return s;
}

/** Tabella qualificata per le query SQL grezze: non dipende dal search_path della connessione (pooler, sessioni riusate). */
export const tbl = (name: string) => Prisma.raw(`"${managerSchema()}"."${name}"`);
export const tblSql = (name: string) => `"${managerSchema()}"."${name}"`;
