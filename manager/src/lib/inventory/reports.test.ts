import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";

const url = process.env.INV_TEST_DATABASE_URL;
const enabled = !!url && /_test(\?|$)/.test(url);
if (enabled) process.env.DATABASE_URL = url;
let svc: typeof import("@/lib/inventory/service"), ch: typeof import("@/lib/inventory/channels"), rep: typeof import("@/lib/inventory/reports"), money: typeof import("@/lib/inventory/money"), db: (typeof import("@/lib/prisma"))["prisma"];

const TABLES = ["InvCounter", "SaleLine", "LiveSession", "SkuAlias", "InvOutbox", "InvChannelEvent", "InvChannelListing", "InvException", "InvReservation", "InvMovement", "InvCommand", "InvLot", "InvReceiptLine", "InvReceipt", "InvSupplier", "InvStock", "InvBalance", "InvComposition", "InvSku", "InvLocation"];

describe.skipIf(!enabled)("report, margini, aste da associare", () => {
  beforeAll(async () => { svc = await import("@/lib/inventory/service"); ch = await import("@/lib/inventory/channels"); rep = await import("@/lib/inventory/reports"); money = await import("@/lib/inventory/money"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`); });
  afterAll(async () => { await db?.$disconnect(); });

  it("box intero da 36 buste: ricavi 594 €, commissioni 53,46 €, spese 20 € → margine 140,54 €", async () => {
    const box = await svc.createSku({ code: "BOX", name: "Box", kind: "BOX", game: "POKEMON" });
    const pack = await svc.createSku({ code: "BST", name: "Busta", kind: "PACK", game: "POKEMON" });
    await svc.setComposition(box.id, pack.id, 36);
    await db.invChannelListing.create({ data: { channel: "TIKTOK", skuId: pack.id, externalId: "tt-bst" } });
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: box.id, qty: 1, unitCostCents: 38000 }] });
    await svc.openBox({ key: "o", actor: "t", boxSkuId: box.id, qty: 1 });
    const fees = money.spreadCents(5346, Array(36).fill(1)), other = money.spreadCents(2000, Array(36).fill(1));
    for (let i = 0; i < 36; i++) {
      await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: `e${i}`, type: "ORDER_CREATED", orderRef: `O${i}`, lines: [{ lineRef: "1", listingExternalId: "tt-bst", qty: 1, revenueCents: 1650, feesCents: fees[i], otherCostsCents: other[i] }] });
      const r = await db.invReservation.findFirstOrThrow({ where: { orderRef: `O${i}` } });
      await svc.fulfillReservation({ key: `f${i}`, actor: "t", reservationId: r.id });
    }
    const [b] = await rep.boxReports();
    expect(b.sold).toBe(36);
    expect(b.remaining).toBe(0);
    expect(b.revenueCents).toBe(59400);
    expect(b.realized.marginCents).toBe(14054);
    expect(b.originFifo).toBe(true); // provenienza attribuita con FIFO, segnalata
    expect(b.avgPriceCents).toBe(1650);
  });

  it("asta generica GRAAD: 'Da associare' → scansione carta → costo 60 €, prezzo 97 €, commissioni 8,73 €, spedizione 2 € = 26,27 €", async () => {
    const card = await svc.createSku({ code: "GRAAD-1", name: "Carta GRAAD", kind: "SINGLE", game: "POKEMON", gradingCompany: "GRAAD", certNumber: "000123" });
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: card.id, qty: 1, unitCostCents: 6000 }] });
    const ls = await db.liveSession.create({ data: { name: "LIVE test", roomId: "room-1" } });
    await svc.holdForLive({ actor: "t", skuId: card.id, liveSessionId: ls.id }); // esemplare unico esposto: riservato per il canale
    expect((await db.invBalance.findUniqueOrThrow({ where: { skuId: card.id } })).reserved).toBe(1);
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "a1", type: "ORDER_PAID", orderRef: "AUC-9", lines: [{ lineRef: "1", listingExternalId: "generic-auction", qty: 1, orderType: "AUCTION", liveRoomId: "room-1", auctionPriceCents: 9700, revenueCents: 9700, feesCents: 873, shippingCostCents: 200, title: "Asta generica" }] });
    expect(await db.invException.count({ where: { status: "OPEN" } })).toBe(1);
    const line = await db.saleLine.findFirstOrThrow({ where: { orderRef: "AUC-9" } });
    expect(line.skuId).toBeNull();
    expect(line.liveSessionId).toBe(ls.id); // stessa LIVE (room_id)
    await svc.associateLine({ actor: "t", channel: "TIKTOK", orderRef: "AUC-9", lineRef: "1", skuId: card.id });
    expect((await db.invBalance.findUniqueOrThrow({ where: { skuId: card.id } })).reserved).toBe(1); // la riserva LIVE è diventata quella della riga
    const r = await db.invReservation.findFirstOrThrow({ where: { orderRef: "AUC-9" } });
    await svc.fulfillReservation({ key: "f", actor: "t", reservationId: r.id });
    const done = await db.saleLine.findFirstOrThrow({ where: { orderRef: "AUC-9" } });
    expect(rep.saleMargin(done).marginCents).toBe(2627);
    expect(done.auctionPriceCents).toBe(9700); // il prezzo d'asta è quello finale, non il listino
    expect(await db.invException.count({ where: { status: "OPEN" } })).toBe(0);
    // una seconda asta "sulla stessa carta" già venduta viene rifiutata
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "a2", type: "ORDER_PAID", orderRef: "AUC-10", lines: [{ lineRef: "1", listingExternalId: "generic-auction", qty: 1, orderType: "AUCTION", revenueCents: 5000 }] });
    await expect(svc.associateLine({ actor: "t", channel: "TIKTOK", orderRef: "AUC-10", lineRef: "1", skuId: card.id })).rejects.toThrow(/non disponibile/);
  });

  it("costo sconosciuto o prezzo mancante → 'incompleto', mai zero inventato", async () => {
    const p = await svc.createSku({ code: "PP1", name: "P", kind: "PACK", game: "X" });
    await db.invChannelListing.create({ data: { channel: "TIKTOK", skuId: p.id, externalId: "l1" } });
    await svc.receiveGoods({ key: "r", actor: "t", lines: [{ skuId: p.id, qty: 2, unitCostCents: null }] }); // costo da completare
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "e1", type: "ORDER_CREATED", orderRef: "A", lines: [{ lineRef: "1", listingExternalId: "l1", qty: 1, revenueCents: 1000 }] });
    await ch.ingestChannelEvent({ channel: "TIKTOK", eventId: "e2", type: "ORDER_CREATED", orderRef: "B", lines: [{ lineRef: "1", listingExternalId: "l1", qty: 1 }] }); // prezzo non disponibile
    for (const o of ["A", "B"]) await svc.fulfillReservation({ key: `f${o}`, actor: "t", reservationId: (await db.invReservation.findFirstOrThrow({ where: { orderRef: o } })).id });
    const sum = rep.summarize(await rep.salesRows({}));
    expect(sum.incomplete).toBe(2);
    expect(sum.marginCents).toBe(0);
    expect(sum.lines).toBe(0);
    expect(money.margin(0, 100).pct).toBeNull();
  });

  it("il costo storico non cambia con acquisti successivi", async () => {
    const p = await svc.createSku({ code: "P2", name: "P2", kind: "PACK", game: "X" });
    await db.invChannelListing.create({ data: { channel: "SITE", skuId: p.id, externalId: "s" } });
    await svc.receiveGoods({ key: "r1", actor: "t", lines: [{ skuId: p.id, qty: 1, unitCostCents: 1000 }] });
    await ch.ingestChannelEvent({ channel: "SITE", eventId: "e", type: "ORDER_CREATED", orderRef: "A", lines: [{ lineRef: "1", listingExternalId: "s", qty: 1, revenueCents: 2000 }] });
    await svc.fulfillReservation({ key: "f", actor: "t", reservationId: (await db.invReservation.findFirstOrThrow({ where: { orderRef: "A" } })).id });
    await svc.receiveGoods({ key: "r2", actor: "t", lines: [{ skuId: p.id, qty: 5, unitCostCents: 1900 }] }); // costo molto più alto dopo
    expect((await db.saleLine.findFirstOrThrow({ where: { orderRef: "A" } })).costCents).toBe(1000);
  });
});

describe.skipIf(!enabled)("codici interni automatici", () => {
  beforeAll(async () => { svc = await import("@/lib/inventory/service"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`); });
  it("progressivi per tipo, senza buchi né duplicati nemmeno in parallelo", async () => {
    const a = await svc.createSku({ name: "Box A", kind: "BOX", game: "X" });
    const b = await svc.createSku({ name: "Bust A", kind: "PACK", game: "X" });
    const c = await svc.createSku({ name: "Bust B", kind: "PACK", game: "X" });
    expect([a.code, b.code, c.code]).toEqual(["BOX-0001", "BST-0001", "BST-0002"]);
    const many = await Promise.all(Array.from({ length: 12 }, (_, i) => svc.createSku({ name: `Carta ${i}`, kind: "SINGLE", game: "X" })));
    const codes = many.map((m) => m.code).sort();
    expect(new Set(codes).size).toBe(12);
    expect(codes[0]).toBe("CAR-0001"); expect(codes[11]).toBe("CAR-0012");
  });
  it("salta un codice già occupato (es. importato a mano)", async () => {
    await svc.createSku({ code: "BST-0001", name: "Manuale", kind: "PACK", game: "X" });
    expect((await svc.createSku({ name: "Auto", kind: "PACK", game: "X" })).code).toBe("BST-0002");
  });
});
