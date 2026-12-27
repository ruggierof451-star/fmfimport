import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

export const hashKey = (k: string) => createHash("sha256").update(k).digest("hex");

/** Autentica un client API (es. il sito) dall'header X-Api-Key. Si confronta l'hash, mai la chiave in chiaro. */
export async function apiClient(req: Request): Promise<{ id: string; name: string } | null> {
  const k = req.headers.get("x-api-key");
  if (!k || k.length < 24) return null;
  const c = await prisma.apiClient.findUnique({ where: { keyHash: hashKey(k) } });
  if (!c || !c.active) return null;
  const a = Buffer.from(hashKey(k)), b = Buffer.from(c.keyHash);
  return a.length === b.length && timingSafeEqual(a, b) ? { id: c.id, name: c.name } : null;
}
