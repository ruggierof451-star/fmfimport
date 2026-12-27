import { prisma } from "@/lib/prisma";
import { managerSchema } from "@/lib/db-schema";
import { Prisma } from "@/generated/prisma";

const REQUIRED = ["InvSku", "InvBalance", "InvStock", "InvLot", "InvMovement", "InvCommand", "InvReservation", "InvOutbox", "StaffUser", "SaleLine"];

export interface DbHealth { ok: boolean; schema: string; missing: string[]; migrations: number | null; problem?: string }

/** Diagnostica: lo schema esiste, le tabelle ci sono, le migrazioni risultano applicate. Nessun dato sensibile. */
let okUntil = 0;
let lastOk: DbHealth | null = null;
/** Se lo schema era a posto, non lo si ricontrolla a ogni pagina (2-3 query): vale 5 minuti. Un problema si ricontrolla sempre. */
export async function dbHealth(): Promise<DbHealth> {
  if (lastOk && Date.now() < okUntil) return lastOk;
  const h = await dbHealthUncached();
  if (h.ok) { lastOk = h; okUntil = Date.now() + 5 * 60_000; } else { lastOk = null; }
  return h;
}

export async function dbHealthUncached(): Promise<DbHealth> {
  let schema = "?";
  try {
    schema = managerSchema();
    const rows = await prisma.$queryRaw<{ table_name: string }[]>(Prisma.sql`SELECT table_name FROM information_schema.tables WHERE table_schema = ${schema}`);
    const have = new Set(rows.map((r) => r.table_name));
    const missing = REQUIRED.filter((t) => !have.has(t));
    let migrations: number | null = null;
    if (have.has("_prisma_migrations")) {
      migrations = Number((await prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) AS n FROM ${Prisma.raw(`"${schema}"."_prisma_migrations"`)} WHERE finished_at IS NOT NULL`))[0].n);
    }
    return { ok: missing.length === 0, schema, missing, migrations, problem: missing.length ? `Mancano le tabelle: ${missing.join(", ")}. Le migrazioni non sono state applicate a questo database (schema «${schema}»).` : undefined };
  } catch (e) {
    const msg = e instanceof Error && /schema/i.test(e.message) ? e.message : "Database non raggiungibile con DATABASE_URL.";
    return { ok: false, schema, missing: REQUIRED, migrations: null, problem: msg };
  }
}
