/** Crea (o ruota) la chiave API di un client, es.: npm run api:key -- site. La chiave si mostra UNA volta e si salva solo l'hash. */
import "dotenv/config";
import { randomBytes } from "node:crypto";

async function main() {
  const name = process.argv[2];
  if (!name) throw new Error("Uso: npm run api:key -- <nome-client>");
  const { prisma } = await import("../src/lib/prisma");
  const { hashKey } = await import("../src/lib/api-auth");
  const key = randomBytes(32).toString("base64url");
  await prisma.apiClient.upsert({ where: { name }, create: { name, keyHash: hashKey(key) }, update: { keyHash: hashKey(key), active: true } });
  console.log(`Chiave per "${name}" (copiala ora nella variabile d'ambiente del client, non verrà più mostrata):\n${key}`);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
