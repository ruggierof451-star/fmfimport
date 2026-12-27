import { PrismaClient } from "@/generated/prisma";

/** Ripulisce errori di copia nelle variabili d'ambiente (spazi, a capo, virgolette ai bordi) senza cambiare nulla di valido. */
const cleanUrl = (u?: string) => u?.trim().replace(/^["']+|["']+$/g, "").replace(/(schema=[^&#\s"']*)[\s"']+(?=&|#|$)/, "$1");

const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient({ datasourceUrl: cleanUrl(process.env.DATABASE_URL) });
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
