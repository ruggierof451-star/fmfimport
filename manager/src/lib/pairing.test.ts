import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";

const url = process.env.INV_TEST_DATABASE_URL;
const enabled = !!url && /_test(\?|$)/.test(url);
if (enabled) process.env.DATABASE_URL = url;
let P: typeof import("@/lib/pairing"), db: (typeof import("@/lib/prisma"))["prisma"];

describe.skipIf(!enabled)("abbinamento telefono ↔ PC", () => {
  beforeAll(async () => { P = await import("@/lib/pairing"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe('TRUNCATE "PairedScan","PairingSession" CASCADE'); });
  afterAll(async () => { await db?.$disconnect(); });

  it("codice monouso: il secondo uso, un codice sbagliato e uno scaduto falliscono", async () => {
    const s = await P.openStation("pc@x.it");
    expect((await P.confirmPairing("SBAGLIATO1", "tel@x.it")).ok).toBe(false);
    expect((await P.confirmPairing(s.code, "tel@x.it")).ok).toBe(true);
    expect((await P.confirmPairing(s.code, "altro@x.it")).ok).toBe(false); // già usato
    const s2 = await P.openStation("pc2@x.it", new Date(Date.now() - 10 * 60_000)); // creato "10 minuti fa" → scaduto
    const r = await P.confirmPairing(s2.code, "tel@x.it");
    expect(r.ok).toBe(false);
  });

  it("scansione rimasta indietro: se sul PC è cambiato ordine viene scartata", async () => {
    const s = await P.openStation("pc@x.it");
    const c = await P.confirmPairing(s.code, "tel@x.it");
    if (!c.ok) throw new Error("x");
    await P.setContext(s.id, "pc@x.it", "ORD-1");
    const sess = await db.pairingSession.findUniqueOrThrow({ where: { id: s.id } });
    expect((await P.sendScan(s.id, "tel@x.it", "sku1", sess.contextVersion)).ok).toBe(true);
    await P.setContext(s.id, "pc@x.it", "ORD-2"); // il PC passa a un altro ordine
    const pulled = await P.pullScans(s.id, "pc@x.it");
    expect(pulled.scans).toHaveLength(0);
    expect((await P.sendScan(s.id, "tel@x.it", "sku1", sess.contextVersion)).ok).toBe(false); // versione vecchia rifiutata
    const now = await db.pairingSession.findUniqueOrThrow({ where: { id: s.id } });
    expect((await P.sendScan(s.id, "tel@x.it", "sku2", now.contextVersion)).ok).toBe(true);
    expect((await P.pullScans(s.id, "pc@x.it")).scans.map((x) => x.skuId)).toEqual(["sku2"]);
    expect((await P.pullScans(s.id, "pc@x.it")).scans).toHaveLength(0); // consegnata una volta sola
  });

  it("revoca immediata: nessuna scansione dopo la revoca; un altro telefono non può inviare", async () => {
    const s = await P.openStation("pc@x.it");
    await P.confirmPairing(s.code, "tel@x.it");
    expect((await P.sendScan(s.id, "intruso@x.it", "sku1", 0)).ok).toBe(false);
    await P.revokePairing(s.id);
    expect((await P.sendScan(s.id, "tel@x.it", "sku1", 0)).ok).toBe(false);
  });
});
