import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";

/**
 * Test di integrazione del registro di magazzino: girano SOLO su un database dedicato.
 *   INV_TEST_DATABASE_URL=postgresql://.../fmf_test npm test
 * Il nome del database deve finire in "_test": non si tocca mai il database di sviluppo o reale.
 */
const url = process.env.INV_TEST_DATABASE_URL;
const enabled = !!url && /_test(\?|$)/.test(url);
if (enabled) process.env.DATABASE_URL = url;

type Svc = typeof import("@/lib/inventory/service");
type Prisma = typeof import("@/lib/prisma");
let svc: Svc;
let db: Prisma["prisma"];

const TABLES = ["ManagerSetting", "InvCounter", "SaleLine", "LiveSession", "SkuAlias", "InvOutbox", "InvChannelEvent", "InvChannelListing", "InvException", "InvReservation", "InvMovement", "InvCommand", "InvLot", "InvReceiptLine", "InvReceipt", "InvSupplier", "InvStock", "InvBalance", "InvComposition", "InvSku", "InvLocation"];

async function reset() {
  await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`);
}

async function bal(skuId: string) {
  const b = await db.invBalance.findUniqueOrThrow({ where: { skuId } });
  return { onHand: b.onHand, reserved: b.reserved, blocked: b.blocked, available: b.onHand - b.reserved - b.blocked };
}

async function setup() {
  const box = await svc.createSku({ code: "PKM-AL-IT-BOX36", name: "Astri Lucenti · Box 36 bustine IT", kind: "BOX", game: "POKEMON", setName: "Astri Lucenti", language: "IT", format: "BOX36" });
  const pack = await svc.createSku({ code: "PKM-AL-IT-BST", name: "Astri Lucenti · Bustina IT", kind: "PACK", game: "POKEMON", setName: "Astri Lucenti", language: "IT", format: "BST" });
  await svc.setComposition(box.id, pack.id, 36);
  return { box, pack };
}

describe.skipIf(!enabled)("registro di magazzino (database di test)", () => {
  beforeAll(async () => {
    svc = await import("@/lib/inventory/service");
    db = (await import("@/lib/prisma")).prisma;
  });
  beforeEach(reset);
  afterAll(async () => {
    await db?.$disconnect();
  });

  it("caso guida Astri Lucenti: tutte le righe della tabella", async () => {
    const { box, pack } = await setup();
    await svc.receiveGoods({ key: "r1", actor: "t", lines: [{ skuId: box.id, qty: 3, unitCostCents: 38000 }] });
    expect(await bal(box.id)).toMatchObject({ onHand: 3 });
    expect((await bal(pack.id)).onHand).toBe(0);

    await svc.openBox({ key: "o1", actor: "t", boxSkuId: box.id, qty: 1 });
    expect(await bal(box.id)).toMatchObject({ onHand: 2 });
    expect(await bal(pack.id)).toMatchObject({ onHand: 36, reserved: 0, available: 36 });

    const tt = await svc.reserveStock({ actor: "tiktok", skuId: pack.id, qty: 3, channel: "TIKTOK", orderRef: "T1", lineRef: "1" });
    expect(await bal(pack.id)).toMatchObject({ onHand: 36, reserved: 3, available: 33 });
    const site = await svc.reserveStock({ actor: "site", skuId: pack.id, qty: 2, channel: "SITE", orderRef: "S1", lineRef: "1" });
    expect(await bal(pack.id)).toMatchObject({ onHand: 36, reserved: 5, available: 31 });

    // scansione/verifica: nessun movimento
    const before = await db.invMovement.count();
    await db.invSku.findUnique({ where: { qrToken: pack.qrToken } });
    expect(await db.invMovement.count()).toBe(before);

    await svc.fulfillReservation({ key: "f1", actor: "t", reservationId: (tt as { reservationId: string }).reservationId });
    expect(await bal(pack.id)).toMatchObject({ onHand: 33, reserved: 2, available: 31 });

    await svc.releaseReservation({ key: "rel1", actor: "site", reservationId: (site as { reservationId: string }).reservationId });
    expect(await bal(pack.id)).toMatchObject({ onHand: 33, reserved: 0, available: 33 });

    await svc.openBox({ key: "o2", actor: "t", boxSkuId: box.id, qty: 1 });
    expect(await bal(box.id)).toMatchObject({ onHand: 1 });
    expect(await bal(pack.id)).toMatchObject({ onHand: 69, available: 69 });
  });

  it("costo: dopo la prima apertura il valore resta 1.140 € (760 box + 380 buste) e le 36 quote sommano 380 €", async () => {
    const { box, pack } = await setup();
    await svc.receiveGoods({ key: "r1", actor: "t", lines: [{ skuId: box.id, qty: 3, unitCostCents: 38000 }] });
    await svc.openBox({ key: "o1", actor: "t", boxSkuId: box.id, qty: 1 });
    const { stockValueBySku } = await import("@/lib/inventory/queries");
    const v = await stockValueBySku();
    expect(v.get(box.id)).toBe(76000);
    expect(v.get(pack.id)).toBe(38000);
    // vendo 36 buste una alla volta: la somma dei costi attribuiti è esattamente 38000
    let total = 0;
    for (let i = 0; i < 36; i++) {
      const r = await svc.reserveStock({ actor: "t", skuId: pack.id, qty: 1, channel: "TIKTOK", orderRef: `O${i}`, lineRef: "1" });
      const f = await svc.fulfillReservation({ key: `f${i}`, actor: "t", reservationId: (r as { reservationId: string }).reservationId });
      total += f.costCents ?? 0;
    }
    expect(total).toBe(38000);
  });

  it("idempotenza: la stessa chiave non duplica carico, scorporo, prenotazione e uscita", async () => {
    const { box, pack } = await setup();
    const a = await svc.receiveGoods({ key: "same", actor: "t", lines: [{ skuId: box.id, qty: 3, unitCostCents: 38000 }] });
    const b = await svc.receiveGoods({ key: "same", actor: "t", lines: [{ skuId: box.id, qty: 3, unitCostCents: 38000 }] });
    expect(b.replayed).toBe(true);
    expect(b.receiptId).toBe(a.receiptId);
    expect((await bal(box.id)).onHand).toBe(3);
    await svc.openBox({ key: "o", actor: "t", boxSkuId: box.id, qty: 1 });
    await svc.openBox({ key: "o", actor: "t", boxSkuId: box.id, qty: 1 });
    expect((await bal(pack.id)).onHand).toBe(36);
    // stesso ordine/riga con eventi diversi: una sola riserva
    await Promise.all([1, 2, 3].map((i) => svc.reserveStock({ key: `evt${i}`, actor: "t", skuId: pack.id, qty: 3, channel: "TIKTOK", orderRef: "T9", lineRef: "1" })));
    expect((await bal(pack.id)).reserved).toBe(3);
  });

  it("apertura fallita a metà: annulla tutto", async () => {
    const { box, pack } = await setup();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: box.id, qty: 1, unitCostCents: 38000 }] });
    await expect(svc.openBox({ key: "boom", actor: "t", boxSkuId: box.id, qty: 1, _failAfterBoxOut: true })).rejects.toThrow();
    expect(await bal(box.id)).toMatchObject({ onHand: 1 });
    expect((await bal(pack.id)).onHand).toBe(0);
    // e il tentativo successivo con la stessa chiave funziona
    await svc.openBox({ key: "boom", actor: "t", boxSkuId: box.id, qty: 1 });
    expect((await bal(pack.id)).onHand).toBe(36);
  });

  it("due operatori scorporano l'ultimo box: ne riesce uno solo", async () => {
    const { box, pack } = await setup();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: box.id, qty: 1, unitCostCents: 38000 }] });
    const res = await Promise.allSettled([svc.openBox({ key: "a", actor: "A", boxSkuId: box.id, qty: 1 }), svc.openBox({ key: "b", actor: "B", boxSkuId: box.id, qty: 1 })]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await bal(box.id)).toMatchObject({ onHand: 0 });
    expect((await bal(pack.id)).onHand).toBe(36);
  });

  it("box già riservato: non si può scorporare; con accantonamento sì", async () => {
    const { box, pack } = await setup();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: box.id, qty: 1, unitCostCents: 38000 }] });
    const hold = await svc.holdForOpening({ key: "h1", actor: "A", boxSkuId: box.id, qty: 1 });
    await expect(svc.openBox({ key: "x", actor: "B", boxSkuId: box.id, qty: 1 })).rejects.toThrow(/insufficienti/);
    await svc.openBox({ key: "y", actor: "A", boxSkuId: box.id, qty: 1, holdReservationId: (hold as { reservationId: string }).reservationId });
    expect(await bal(box.id)).toMatchObject({ onHand: 0, reserved: 0 });
    expect((await bal(pack.id)).onHand).toBe(36);
  });

  it("due telefoni prenotano l'ultimo pezzo: una sola riuscita, mai stock negativo", async () => {
    const { pack } = await setup();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 1, unitCostCents: 1000 }] });
    const res = await Promise.allSettled([
      svc.reserveStock({ actor: "A", skuId: pack.id, qty: 1, channel: "MANUAL", orderRef: "A", local: true }),
      svc.reserveStock({ actor: "B", skuId: pack.id, qty: 1, channel: "MANUAL", orderRef: "B", local: true }),
    ]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await bal(pack.id)).toMatchObject({ onHand: 1, reserved: 1, available: 0 });
  });

  it("ordine esterno non coperto: eccezione, nessuna riserva, saldo non negativo", async () => {
    const { pack } = await setup();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 1, unitCostCents: 1000 }] });
    const r = await svc.reserveStock({ actor: "tiktok", skuId: pack.id, qty: 4, channel: "TIKTOK", orderRef: "BIG", lineRef: "1" });
    expect(r.status).toBe("EXCEPTION");
    expect(await bal(pack.id)).toMatchObject({ onHand: 1, reserved: 0 });
    expect(await db.invException.count()).toBe(1);
  });

  it("rettifica, blocco, trasferimento e reso", async () => {
    const { pack } = await setup();
    const a = await svc.ensureLocation(db, "BANCO");
    const b = await svc.ensureLocation(db, "SCAFFALE-A", "Scaffale A");
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 10, unitCostCents: 1000 }] });
    await svc.transferStock({ key: "t1", actor: "t", skuId: pack.id, qty: 4, fromLocationId: a.id, toLocationId: b.id });
    expect((await bal(pack.id)).onHand).toBe(10);
    const stocks = await db.invStock.findMany({ where: { skuId: pack.id } });
    expect(stocks.find((s) => s.locationId === b.id)?.qty).toBe(4);
    await expect(svc.transferStock({ key: "t2", actor: "t", skuId: pack.id, qty: 50, fromLocationId: a.id, toLocationId: b.id })).rejects.toThrow();
    await svc.setBlocked({ key: "b1", actor: "t", skuId: pack.id, qty: 2, block: true, reason: "danneggiate" });
    expect(await bal(pack.id)).toMatchObject({ onHand: 10, blocked: 2, available: 8 });
    await expect(svc.adjustStock({ key: "a0", actor: "t", skuId: pack.id, delta: -1, reason: "" })).rejects.toThrow(/motivo/);
    await svc.adjustStock({ key: "a1", actor: "t", skuId: pack.id, delta: -1, reason: "conteggio" });
    expect((await bal(pack.id)).onHand).toBe(9);
    await svc.registerReturn({ key: "ret", actor: "t", skuId: pack.id, qty: 1, disposition: "QUARANTINE", unitCostCents: 1000 });
    expect(await bal(pack.id)).toMatchObject({ onHand: 10, blocked: 3 });
  });

  it("vendita diretta richiede disponibile e non tocca il riservato", async () => {
    const { pack } = await setup();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 5, unitCostCents: 1000 }] });
    await svc.reserveStock({ actor: "t", skuId: pack.id, qty: 4, channel: "SITE", orderRef: "S", local: true });
    await expect(svc.sellDirect({ key: "d1", actor: "t", skuId: pack.id, qty: 2, revenueCents: 2000 })).rejects.toThrow();
    await svc.sellDirect({ key: "d2", actor: "t", skuId: pack.id, qty: 1, revenueCents: 2000 });
    expect(await bal(pack.id)).toMatchObject({ onHand: 4, reserved: 4, available: 0 });
  });

  it("certificato gradato duplicato rifiutato, zeri iniziali conservati", async () => {
    await svc.createSku({ code: "GRAAD-0012345", name: "Carta GRAAD", kind: "SINGLE", game: "POKEMON", gradingCompany: "graad", certNumber: "0012345" });
    await expect(svc.createSku({ code: "GRAAD-X", name: "Doppione", kind: "SINGLE", game: "POKEMON", gradingCompany: "GRAAD", certNumber: "0012345" })).rejects.toThrow(/Certificato/);
    const s = await db.invSku.findFirstOrThrow({ where: { certNumber: "0012345" } });
    expect(s.certNumber).toBe("0012345");
  });

  it("pubblicabile: soglia, moltiplicatore (set da 3) e quota", () => {
    const b = { onHand: 8, reserved: 0, blocked: 0 };
    expect(svc.publishableQty(b, { multiplier: 3, mode: "SHARED", quota: null })).toBe(2);
    expect(svc.publishableQty(b, { multiplier: 1, mode: "SHARED", quota: null }, 2)).toBe(6);
    expect(svc.publishableQty(b, { multiplier: 1, mode: "QUOTA", quota: 4 })).toBe(4);
  });

  it("checkout del sito: ordine atomico (tutte le righe o nessuna), idempotente, due checkout sull'ultimo pezzo → uno solo", async () => {
    const { box, pack } = await setup();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 5, unitCostCents: 1000 }, { skuId: box.id, qty: 1, unitCostCents: 38000 }] });
    // riga 2 non coperta → rifiutato tutto, nulla riservato
    await expect(svc.reserveOrder({ actor: "site", channel: "SITE", orderRef: "S1", lines: [{ skuId: pack.id, qty: 2, lineRef: "1" }, { skuId: box.id, qty: 3, lineRef: "2" }] })).rejects.toThrow(/insufficiente/);
    expect(await bal(pack.id)).toMatchObject({ reserved: 0 });
    // ripetuto dopo timeout: stesso esito, una sola riserva
    const a = await svc.reserveOrder({ actor: "site", channel: "SITE", orderRef: "S2", lines: [{ skuId: pack.id, qty: 2, lineRef: "1" }] });
    const b = await svc.reserveOrder({ actor: "site", channel: "SITE", orderRef: "S2", lines: [{ skuId: pack.id, qty: 2, lineRef: "1" }] });
    expect(b.replayed).toBe(true);
    expect(b.reservations[0].reservationId).toBe(a.reservations[0].reservationId);
    expect((await bal(pack.id)).reserved).toBe(2);
    // due checkout simultanei per le 3 buste rimaste, ognuno ne vuole 2 → uno solo passa
    const res = await Promise.allSettled(["X", "Y"].map((o) => svc.reserveOrder({ actor: "site", channel: "SITE", orderRef: o, lines: [{ skuId: pack.id, qty: 2, lineRef: "1" }] })));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await bal(pack.id)).reserved).toBe(4);
    // annullo: libera una sola volta; dopo l'uscita fisica non restituisce nulla
    expect((await svc.releaseOrder({ actor: "site", channel: "SITE", orderRef: "S2", reason: "annullato" })).released).toBe(2);
    expect((await svc.releaseOrder({ actor: "site", channel: "SITE", orderRef: "S2", reason: "annullato" })).replayed).toBe(true);
    const open = await db.invReservation.findFirstOrThrow({ where: { status: "OPEN" } });
    await svc.fulfillReservation({ key: "ff", actor: "t", reservationId: open.id });
    expect((await svc.releaseOrder({ actor: "site", channel: "SITE", orderRef: open.orderRef, reason: "tardivo" })).released).toBe(0);
  });

  it("movimenti append-only: UPDATE e DELETE sono respinti dal database", async () => {
    const { pack } = await setup();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 1, unitCostCents: 1 }] });
    await expect(db.invMovement.updateMany({ data: { reason: "manomesso" } })).rejects.toThrow(/append-only/);
    await expect(db.invMovement.deleteMany({})).rejects.toThrow(/append-only/);
  });
});
