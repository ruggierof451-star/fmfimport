import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";

const url = process.env.INV_TEST_DATABASE_URL;
const enabled = !!url && /_test(\?|$)/.test(url);
if (enabled) process.env.DATABASE_URL = url;

type Svc = typeof import("@/lib/inventory/service");
type Ch = typeof import("@/lib/inventory/channels");
let svc: Svc, ch: Ch, db: (typeof import("@/lib/prisma"))["prisma"];

const TABLES = ["InvCounter", "SaleLine", "LiveSession", "SkuAlias", "InvOutbox", "InvChannelEvent", "InvChannelListing", "InvException", "InvReservation", "InvMovement", "InvCommand", "InvLot", "InvReceiptLine", "InvReceipt", "InvSupplier", "InvStock", "InvBalance", "InvComposition", "InvSku", "InvLocation"];

async function world() {
  const pack = await svc.createSku({ code: "PKM-AL-IT-BST", name: "Bustina", kind: "PACK", game: "POKEMON" });
  const site = await db.invChannelListing.create({ data: { channel: "SITE", skuId: pack.id, externalId: "site-bst" } });
  const tt = await db.invChannelListing.create({ data: { channel: "TIKTOK", skuId: pack.id, externalId: "tt-bst" } });
  return { pack, site, tt };
}
const remote = async (id: string) => (await db.invChannelListing.findUniqueOrThrow({ where: { id } })).simRemoteQty;
const bal = async (skuId: string) => { const b = await db.invBalance.findUniqueOrThrow({ where: { skuId } }); return { onHand: b.onHand, reserved: b.reserved, available: b.onHand - b.reserved - b.blocked }; };

describe.skipIf(!enabled)("canali: coda, eventi, riconciliazione (simulatore)", () => {
  beforeAll(async () => { svc = await import("@/lib/inventory/service"); ch = await import("@/lib/inventory/channels"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`); });
  afterAll(async () => { await db?.$disconnect(); });

  it("sequenza 36 → 32 → 29 → 41 su entrambi i portali, e la preparazione con QR non scala di nuovo", async () => {
    const { pack, site, tt } = await world();
    await svc.receiveGoods({ key: "r1", actor: "t", lines: [{ skuId: pack.id, qty: 36, unitCostCents: 1000 }] });
    await ch.processOutbox();
    expect([await remote(site.id), await remote(tt.id)]).toEqual([36, 36]);

    await ch.ingestChannelEvent({ channel: "SITE", eventId: "s1", type: "ORDER_CREATED", orderRef: "S100", lines: [{ lineRef: "1", listingExternalId: "site-bst", qty: 4 }] });
    await ch.processOutbox();
    expect([await remote(site.id), await remote(tt.id)]).toEqual([32, 32]);

    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "t1", type: "ORDER_CREATED", orderRef: "T200", lines: [{ lineRef: "1", listingExternalId: "tt-bst", qty: 3 }] });
    await ch.processOutbox();
    expect([await remote(site.id), await remote(tt.id)]).toEqual([29, 29]);

    await svc.receiveGoods({ key: "r2", actor: "t", lines: [{ skuId: pack.id, qty: 12, unitCostCents: 1000 }] });
    await ch.processOutbox();
    expect([await remote(site.id), await remote(tt.id)]).toEqual([41, 41]);

    // preparazione con QR = uscita fisica dell'ordine TikTok: il vendibile resta 41
    const r = await db.invReservation.findFirstOrThrow({ where: { orderRef: "T200" } });
    await svc.fulfillReservation({ key: "f", actor: "t", reservationId: r.id });
    await ch.processOutbox();
    expect(await bal(pack.id)).toMatchObject({ onHand: 45, reserved: 4, available: 41 });
    expect([await remote(site.id), await remote(tt.id)]).toEqual([41, 41]);
    const diffs = await ch.reconcile();
    expect(diffs).toHaveLength(0);
  });

  it("stesso webhook tre volte + evento di pagamento + evento stock + stato vecchio in ritardo: una sola riserva, nessun doppio scarico", async () => {
    const { pack } = await world();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 10, unitCostCents: 1000 }] });
    const created = { channel: "TIKTOK" as const, type: "ORDER_CREATED" as const, orderRef: "T1", lines: [{ lineRef: "1", listingExternalId: "tt-bst", qty: 3 }] };
    const results = await Promise.all([1, 2, 3].map(() => ch.ingestChannelEvent({ ...created, eventId: "same" })));
    expect(results.filter((r) => r.duplicate)).toHaveLength(2);
    await ch.ingestChannelEvent({ ...created, eventId: "paid", type: "ORDER_PAID" });
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "inv1", type: "INVENTORY_CHANGED", listingExternalId: "tt-bst", quantity: 7 });
    expect((await bal(pack.id)).reserved).toBe(3);
    // annullamento, poi "creato" arrivato in ritardo: non deve riservare di nuovo
    await ch.ingestChannelEvent({ ...created, eventId: "c1", type: "ORDER_CANCELLED" });
    expect(await bal(pack.id)).toMatchObject({ reserved: 0, onHand: 10 });
    await ch.ingestChannelEvent({ ...created, eventId: "late" });
    expect((await bal(pack.id)).reserved).toBe(0);
  });

  it("annullamento parziale e annullamento dopo l'uscita fisica", async () => {
    const { pack } = await world();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 10, unitCostCents: 1000 }] });
    await ch.ingestChannelEvent({ channel: "SITE", eventId: "a", type: "ORDER_CREATED", orderRef: "S1", lines: [{ lineRef: "1", listingExternalId: "site-bst", qty: 5 }] });
    await ch.ingestChannelEvent({ channel: "SITE", eventId: "b", type: "ORDER_PARTIAL_CANCEL", orderRef: "S1", lines: [{ lineRef: "1", listingExternalId: "site-bst", qty: 5, cancelQty: 2 }] });
    expect((await bal(pack.id)).reserved).toBe(3);
    const r = await db.invReservation.findFirstOrThrow({ where: { orderRef: "S1" } });
    await svc.fulfillReservation({ key: "f", actor: "t", reservationId: r.id });
    await ch.ingestChannelEvent({ channel: "SITE", eventId: "c", type: "ORDER_CANCELLED", orderRef: "S1", lines: [{ lineRef: "1", listingExternalId: "site-bst", qty: 5 }] });
    expect(await bal(pack.id)).toMatchObject({ onHand: 7, reserved: 0 }); // la merce uscita non rientra da sola
  });

  it("set da 3 bustine: 8 buste → 2 set; due inserzioni sulla stessa SKU non creano quantità indipendenti", async () => {
    const { pack } = await world();
    const set3 = await db.invChannelListing.create({ data: { channel: "TIKTOK", skuId: pack.id, externalId: "tt-set3", multiplier: 3 } });
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 8, unitCostCents: 1000 }] });
    await ch.processOutbox();
    expect(await remote(set3.id)).toBe(2);
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "x", type: "ORDER_CREATED", orderRef: "T9", lines: [{ lineRef: "1", listingExternalId: "tt-set3", qty: 1 }] });
    await ch.processOutbox();
    expect(await bal(pack.id)).toMatchObject({ reserved: 3, available: 5 });
    expect(await remote(set3.id)).toBe(1);
  });

  it("API non disponibile: coda persistente, ritentativi, e dopo il recupero vale il saldo ATTUALE (mai un vecchio valore)", async () => {
    const { pack, tt } = await world();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 10, unitCostCents: 1000 }] });
    await ch.processOutbox();
    await db.invChannelListing.update({ where: { id: tt.id }, data: { simMode: "DOWN" } });
    await svc.reserveStock({ actor: "t", skuId: pack.id, qty: 2, channel: "SITE", orderRef: "A", local: true });
    let r = await ch.processOutbox();
    expect(r.errors).toBeGreaterThan(0);
    expect((await db.invChannelListing.findUniqueOrThrow({ where: { id: tt.id } })).syncStatus).toBe("PENDING");
    await svc.reserveStock({ actor: "t", skuId: pack.id, qty: 1, channel: "SITE", orderRef: "B", local: true }); // cambia di nuovo mentre è giù
    await db.invChannelListing.update({ where: { id: tt.id }, data: { simMode: "OK" } });
    r = await ch.processOutbox(undefined, { now: new Date(Date.now() + 10 * 60_000) }); // oltre il backoff
    expect(await remote(tt.id)).toBe(7);
    expect((await db.invChannelListing.findUniqueOrThrow({ where: { id: tt.id } })).syncStatus).toBe("ALIGNED");
    expect(await db.invOutbox.count({ where: { status: { not: "DONE" } } })).toBe(0);
  });

  it("risposta 'ok' ma quantità non applicata: stato Da verificare, non Allineato; aumenti sospesi finché non chiarito", async () => {
    const { pack, tt } = await world();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 10, unitCostCents: 1000 }] });
    await ch.processOutbox();
    await db.invChannelListing.update({ where: { id: tt.id }, data: { simMode: "PARTIAL" } });
    await svc.reserveStock({ actor: "t", skuId: pack.id, qty: 2, channel: "SITE", orderRef: "A", local: true });
    await ch.processOutbox();
    const l = await db.invChannelListing.findUniqueOrThrow({ where: { id: tt.id } });
    expect(l.syncStatus).toBe("CHECK");
    // aumento di disponibilità mentre in CHECK: sospeso
    await svc.receiveGoods({ key: "r2", actor: "t", lines: [{ skuId: pack.id, qty: 5, unitCostCents: 1000 }] });
    await db.invChannelListing.update({ where: { id: tt.id }, data: { simMode: "OK" } });
    const r = await ch.processOutbox();
    expect(r.suspended).toBeGreaterThan(0);
    expect(await remote(tt.id)).toBe(10); // rimasto al vecchio valore prudente, non aumentato
    // la riconciliazione riporta la discrepanza invece di scegliere un numero
    const diffs = await ch.reconcile();
    expect(diffs.length).toBeGreaterThan(0);
  });

  it("modifica manuale esterna (evento stock) non diventa un carico fisico; l'eco delle nostre scritture è ignorata", async () => {
    const { pack, tt } = await world();
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: pack.id, qty: 10, unitCostCents: 1000 }] });
    await ch.processOutbox();
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "echo", type: "INVENTORY_CHANGED", listingExternalId: "tt-bst", quantity: 10 });
    expect((await db.invChannelListing.findUniqueOrThrow({ where: { id: tt.id } })).syncStatus).toBe("ALIGNED");
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "manual", type: "INVENTORY_CHANGED", listingExternalId: "tt-bst", quantity: 50 });
    expect((await db.invChannelListing.findUniqueOrThrow({ where: { id: tt.id } })).syncStatus).toBe("CHECK");
    expect((await bal(pack.id)).onHand).toBe(10);
  });

  it("riga senza SKU associata: 'Da associare' (eccezione), nessuna riserva", async () => {
    const { pack } = await world();
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "u", type: "ORDER_CREATED", orderRef: "AUC1", lines: [{ lineRef: "1", listingExternalId: "generic-auction", qty: 1 }] });
    expect(await db.invException.count()).toBe(1);
    expect((await bal(pack.id)).reserved).toBe(0);
  });
});
