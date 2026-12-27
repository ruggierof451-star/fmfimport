import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";

const url = process.env.INV_TEST_DATABASE_URL;
const enabled = !!url && /_test(\?|$)/.test(url);
if (enabled) process.env.DATABASE_URL = url;
let svc: typeof import("@/lib/inventory/service"), rep: typeof import("@/lib/inventory/reports"), db: (typeof import("@/lib/prisma"))["prisma"];
const TABLES = ["ManagerSetting", "SaleReturn", "InvCounter", "SaleLine", "LiveSession", "SkuAlias", "InvOutbox", "InvChannelEvent", "InvChannelListing", "InvException", "InvReservation", "InvMovement", "InvCommand", "InvLot", "InvReceiptLine", "InvReceipt", "InvSupplier", "InvStock", "InvBalance", "InvComposition", "InvSku", "InvLocation"];

async function seed() {
  const sku = await svc.createSku({ name: "Busta Astri Lucenti", kind: "PACK", game: "POKEMON" });
  await svc.receiveGoods({ key: "r1", actor: "t", lines: [{ skuId: sku.id, qty: 10, unitCostCents: 200 }] });
  return sku;
}
const bal = async (id: string) => { const b = await db.invBalance.findUniqueOrThrow({ where: { skuId: id } }); return `${b.onHand}/${b.reserved}/${b.blocked}`; };

describe.skipIf(!enabled)("vendite collegate al numero d'ordine e resi", () => {
  beforeAll(async () => { svc = await import("@/lib/inventory/service"); rep = await import("@/lib/inventory/reports"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`); });
  afterAll(async () => { await db?.$disconnect(); });

  it("ordine del sito: la vendita porta il numero d'ordine; reso parziale a distanza di giorni storna ricavo e costo; secondo reso chiude; terzo rifiutato", async () => {
    const sku = await seed();
    await svc.reserveOrder({ actor: "site", channel: "SITE", orderRef: "FMF-1042", lines: [{ skuId: sku.id, qty: 2, lineRef: "1", title: "Busta AL", revenueCents: 700 }] });
    let sale = await db.saleLine.findFirstOrThrow({ where: { orderRef: "FMF-1042" } });
    expect([sale.channel, sale.status, sale.revenueCents]).toEqual(["SITE", "OPEN", 700]);
    const res = await db.invReservation.findFirstOrThrow({ where: { orderRef: "FMF-1042" } });
    await svc.fulfillReservation({ key: "f1", actor: "t", reservationId: res.id });
    sale = await db.saleLine.findFirstOrThrow({ where: { orderRef: "FMF-1042" } });
    expect([sale.status, sale.costCents]).toEqual(["FULFILLED", 400]);
    expect(await bal(sku.id)).toBe("8/0/0");
    // una settimana dopo: reso di 1 pezzo che rientra
    await db.saleLine.update({ where: { id: sale.id }, data: { fulfilledAt: new Date(Date.now() - 7 * 86400_000) } });
    const r1 = await svc.returnSale({ key: "ret1", actor: "t", saleLineId: sale.id, qty: 1, disposition: "RESTOCK", reason: "Cliente ha cambiato idea" });
    expect(r1.refundCents).toBe(350);
    expect(await bal(sku.id)).toBe("9/0/0");
    sale = await db.saleLine.findFirstOrThrow({ where: { id: sale.id } });
    expect([sale.status, sale.returnedQty, sale.refundCents, sale.returnedCostCents]).toEqual(["PARTIAL_RETURN", 1, 350, 200]);
    expect(rep.saleMargin({ ...sale, feesCents: 63 } as never).marginCents).toBe(350 - 200 - 63); // ricavo 350, costo 200, commissioni 63
    // ripetizione dello stesso comando: nessun doppio reso
    const again = await svc.returnSale({ key: "ret1", actor: "t", saleLineId: sale.id, qty: 1, disposition: "RESTOCK" });
    expect(again.replayed).toBe(true);
    expect(await bal(sku.id)).toBe("9/0/0");
    await svc.returnSale({ key: "ret2", actor: "t", saleLineId: sale.id, qty: 1, disposition: "QUARANTINE" });
    sale = await db.saleLine.findFirstOrThrow({ where: { id: sale.id } });
    expect([sale.status, sale.returnedQty, sale.refundCents]).toEqual(["RETURNED", 2, 700]); // quote cumulative: 350+350 = 700 esatto
    expect(await bal(sku.id)).toBe("10/0/1");
    await expect(svc.returnSale({ key: "ret3", actor: "t", saleLineId: sale.id, qty: 1, disposition: "RESTOCK" })).rejects.toThrow(/al massimo 0/);
    // storico: la vendita originale e i due resi restano
    expect(await db.saleReturn.count({ where: { saleLineId: sale.id } })).toBe(2);
    expect(await db.invMovement.count({ where: { orderRef: "FMF-1042", type: "RETURN" } })).toBe(2);
  });

  it("resto di una quota con arrotondamento: 3 pezzi a 10,00 € resi uno alla volta = 10,00 € esatti", async () => {
    const sku = await seed();
    await svc.reserveOrder({ actor: "site", channel: "SITE", orderRef: "FMF-1", lines: [{ skuId: sku.id, qty: 3, lineRef: "1", revenueCents: 1000 }] });
    await svc.fulfillReservation({ key: "f", actor: "t", reservationId: (await db.invReservation.findFirstOrThrow({ where: { orderRef: "FMF-1" } })).id });
    const id = (await db.saleLine.findFirstOrThrow({ where: { orderRef: "FMF-1" } })).id;
    for (const k of ["a", "b", "c"]) await svc.returnSale({ key: k, actor: "t", saleLineId: id, qty: 1, disposition: "RESTOCK" });
    const s = await db.saleLine.findUniqueOrThrow({ where: { id } });
    expect([s.refundCents, s.returnedCostCents, s.status]).toEqual([1000, 600, "RETURNED"]);
  });

  it("annullamento prima dell'uscita: riga ANNULLATA, nessun margine; il reso di una riga non uscita è rifiutato", async () => {
    const sku = await seed();
    await svc.reserveOrder({ actor: "tt", channel: "TIKTOK", orderRef: "5764300123", lines: [{ skuId: sku.id, qty: 1, lineRef: "1", revenueCents: 700 }] });
    expect(await bal(sku.id)).toBe("10/1/0");
    const id = (await db.saleLine.findFirstOrThrow({ where: { orderRef: "5764300123" } })).id;
    await expect(svc.returnSale({ key: "x", actor: "t", saleLineId: id, qty: 1, disposition: "RESTOCK" })).rejects.toThrow(/non è ancora uscita/);
    await svc.releaseOrder({ actor: "t", channel: "TIKTOK", orderRef: "5764300123", reason: "Ordine annullato" });
    expect(await bal(sku.id)).toBe("10/0/0");
    const sale = await db.saleLine.findUniqueOrThrow({ where: { id } });
    expect(sale.status).toBe("CANCELLED");
    expect(rep.summarize([{ ...sale, feesCents: 0 } as never])).toMatchObject({ lines: 0, incomplete: 0, pending: 0 });
  });

  it("reso scartato: nessun rientro in magazzino, il costo resta come perdita; rimborso oltre l'incasso rifiutato", async () => {
    const sku = await seed();
    await svc.reserveOrder({ actor: "site", channel: "SITE", orderRef: "FMF-2", lines: [{ skuId: sku.id, qty: 1, lineRef: "1", revenueCents: 500 }] });
    await svc.fulfillReservation({ key: "f", actor: "t", reservationId: (await db.invReservation.findFirstOrThrow({ where: { orderRef: "FMF-2" } })).id });
    const id = (await db.saleLine.findFirstOrThrow({ where: { orderRef: "FMF-2" } })).id;
    await expect(svc.returnSale({ key: "big", actor: "t", saleLineId: id, qty: 1, disposition: "DISCARD", refundCents: 900 })).rejects.toThrow(/supera/);
    await svc.returnSale({ key: "d", actor: "t", saleLineId: id, qty: 1, disposition: "DISCARD" });
    expect(await bal(sku.id)).toBe("9/0/0");
    const s = await db.saleLine.findUniqueOrThrow({ where: { id } });
    expect(rep.saleMargin({ ...s, feesCents: 0 } as never).marginCents).toBe(0 - 200); // rimborsato tutto, costo perso
  });

  it("vendita diretta e ordine manuale ricevono un numero d'ordine progressivo", async () => {
    const sku = await seed();
    await svc.sellDirect({ key: "d1", actor: "t", skuId: sku.id, qty: 1, revenueCents: 350 });
    await svc.sellDirect({ key: "d2", actor: "t", skuId: sku.id, qty: 1, revenueCents: 350 });
    const m = await svc.reserveStock({ key: "m1", actor: "t", skuId: sku.id, qty: 1, channel: "MANUAL", orderRef: "", local: true });
    expect((await db.saleLine.findMany({ where: { channel: "DIRECT" }, orderBy: { orderRef: "asc" } })).map((x) => x.orderRef)).toEqual(["DIR-000001", "DIR-000002"]);
    expect((m as { orderRef: string }).orderRef).toBe("MAN-000001");
    expect(await db.saleLine.count({ where: { orderRef: "MAN-000001" } })).toBe(1);
  });
});

describe.skipIf(!enabled)("modifica scheda, archiviazione e collegamenti", () => {
  beforeAll(async () => { svc = await import("@/lib/inventory/service"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`); });
  it("modifica nome/soglie senza toccare codice e QR; archivia solo a magazzino vuoto; collegamento canale con coda", async () => {
    const sku = await seed();
    const before = await db.invSku.findUniqueOrThrow({ where: { id: sku.id } });
    await svc.updateSku(sku.id, { name: "  Busta AL (IT) ", lowStockAt: 3 });
    const after = await db.invSku.findUniqueOrThrow({ where: { id: sku.id } });
    expect([after.name, after.lowStockAt, after.code, after.qrToken]).toEqual(["Busta AL (IT)", 3, before.code, before.qrToken]);
    await expect(svc.updateSku(sku.id, { name: "x" })).rejects.toThrow(/troppo corto/);
    await expect(svc.setSkuActive(sku.id, false)).rejects.toThrow(/ha ancora merce/);
    const l = await svc.createListing({ channel: "TIKTOK", externalId: "999", skuId: sku.id, multiplier: 1, simulated: true });
    await expect(svc.createListing({ channel: "TIKTOK", externalId: "999", skuId: sku.id, multiplier: 1, simulated: true })).rejects.toThrow(/già collegata/);
    expect(await db.invOutbox.count({ where: { listingId: l.id } })).toBe(1);
    // collezione personale: 10 → 9 con rettifica, resta nello storico
    await svc.adjustStock({ key: "adj", actor: "t", skuId: sku.id, delta: -1, reason: "Tenuto per collezione personale" });
    expect(await bal(sku.id)).toBe("9/0/0");
    await svc.deleteListing(l.id);
    await svc.adjustStock({ key: "adj2", actor: "t", skuId: sku.id, delta: -9, reason: "Danneggiato o perso" });
    await svc.setSkuActive(sku.id, false);
    expect((await db.invSku.findUniqueOrThrow({ where: { id: sku.id } })).active).toBe(false);
  });
});

describe.skipIf(!enabled)("modifica e annullamento dei carichi", () => {
  beforeAll(async () => { svc = await import("@/lib/inventory/service"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`); });
  it("carico intatto: costo modificabile e annullabile (storno in storico); carico usato: né costo né annullo", async () => {
    const sku = await svc.createSku({ name: "Box", kind: "BOX", game: "POKEMON" });
    const { receiptId } = (await svc.receiveGoods({ key: "a", actor: "t", supplierName: "Forn", lines: [{ skuId: sku.id, qty: 4, unitCostCents: 100 }] })) as { receiptId: string };
    const line = await db.invReceiptLine.findFirstOrThrow({ where: { receiptId } });
    await svc.editReceipt({ receiptId, supplierName: "Altro", reference: "DDT-9", lineCosts: [{ lineId: line.id, totalCostCents: 600 }] });
    expect((await db.invLot.findFirstOrThrow({ where: { skuId: sku.id } })).totalCostCents).toBe(600);
    expect((await db.invReceipt.findUniqueOrThrow({ where: { id: receiptId } })).reference).toBe("DDT-9");
    await svc.voidReceipt({ key: "v", actor: "t", receiptId, reason: "errore" });
    expect(await bal(sku.id)).toBe("0/0/0");
    expect((await db.invReceipt.findUniqueOrThrow({ where: { id: receiptId } })).voidedAt).not.toBeNull();
    await expect(svc.voidReceipt({ key: "v2", actor: "t", receiptId, reason: "bis" })).rejects.toThrow(/già stato annullato/);
    await expect(svc.editReceipt({ receiptId, note: "x" })).rejects.toThrow(/annullato/);
    expect(await db.invMovement.count({ where: { skuId: sku.id } })).toBe(2); // carico + storno, storico intatto
    // carico usato
    const r2 = (await svc.receiveGoods({ key: "b", actor: "t", lines: [{ skuId: sku.id, qty: 2, unitCostCents: 100 }] })) as { receiptId: string };
    await svc.adjustStock({ key: "x", actor: "t", skuId: sku.id, delta: -1, reason: "collezione" });
    await expect(svc.voidReceipt({ key: "v3", actor: "t", receiptId: r2.receiptId, reason: "e" })).rejects.toThrow(/già stata usata/);
    const l2 = await db.invReceiptLine.findFirstOrThrow({ where: { receiptId: r2.receiptId } });
    await expect(svc.editReceipt({ receiptId: r2.receiptId, lineCosts: [{ lineId: l2.id, totalCostCents: 999 }] })).rejects.toThrow(/già stata usata/);
  });
});

describe.skipIf(!enabled)("vendita in un solo passaggio (scansione)", () => {
  beforeAll(async () => { svc = await import("@/lib/inventory/service"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`); });
  it("senza ordine: crea la vendita sul canale scelto e scala subito il fisico; ripetizione = una sola vendita", async () => {
    const sku = await seed();
    const a = await svc.quickSale({ key: "q1", actor: "t", skuId: sku.id, qty: 1, channel: "TIKTOK", kind: "LIVE", revenueCents: 500 });
    await svc.quickSale({ key: "q1", actor: "t", skuId: sku.id, qty: 1, channel: "TIKTOK", kind: "LIVE", revenueCents: 500 });
    expect(await bal(sku.id)).toBe("9/0/0");
    const sl = await db.saleLine.findFirstOrThrow({ where: { orderRef: a.orderRef } });
    expect([sl.channel, sl.orderType, sl.status, sl.revenueCents, sl.costCents]).toEqual(["TIKTOK", "LIVE", "FULFILLED", 500, 200]);
    await svc.updateSale(sl.id, { revenueCents: 550, feesCents: 50, shippingCostCents: 200 });
    const m = rep.saleMargin(await db.saleLine.findUniqueOrThrow({ where: { id: sl.id } }) as never);
    expect(m.marginCents).toBe(550 - 200 - 50 - 200);
  });
  it("asta 'da associare': la scansione sceglie l'ordine, lo associa al prodotto e lo chiude; ordine già chiuso rifiutato", async () => {
    const sku = await seed();
    await db.saleLine.create({ data: { channel: "TIKTOK", orderRef: "5764300777", lineRef: "1", qty: 1, orderType: "AUCTION", title: "Asta busta", revenueCents: 500 } });
    const c = await svc.saleCandidates(sku.id);
    expect(c).toHaveLength(1);
    expect(c[0].assigned).toBe(false);
    const r = await svc.quickSale({ key: "q2", actor: "t", skuId: sku.id, qty: 1, saleLineId: c[0].id });
    expect(r.orderRef).toBe("5764300777");
    expect(await bal(sku.id)).toBe("9/0/0");
    expect((await db.saleLine.findUniqueOrThrow({ where: { id: c[0].id } })).status).toBe("FULFILLED");
    await expect(svc.quickSale({ key: "q3", actor: "t", skuId: sku.id, qty: 1, saleLineId: c[0].id })).rejects.toThrow(/già stato chiuso/);
    expect(await svc.saleCandidates(sku.id)).toHaveLength(0);
  });
});

describe.skipIf(!enabled)("costi standard stimati", () => {
  beforeAll(async () => { svc = await import("@/lib/inventory/service"); rep = await import("@/lib/inventory/reports"); db = (await import("@/lib/prisma")).prisma; });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(",")} RESTART IDENTITY CASCADE`); });
  it("commissione 9% + spedizione + imballo stimati alla vendita; mai sovrascritti se già noti; la stima segue il prezzo corretto; confermando i costi non è più stima", async () => {
    const st = await import("@/lib/inventory/settings");
    await st.saveSettings({ feePct_TIKTOK: "9", shipping_TIKTOK: "200", packaging: "30" });
    const sku = await seed();
    const a = await svc.quickSale({ key: "c1", actor: "t", skuId: sku.id, qty: 1, channel: "TIKTOK", kind: "LIVE", revenueCents: 1000 });
    let sl = await db.saleLine.findFirstOrThrow({ where: { orderRef: a.orderRef } });
    expect([sl.feesCents, sl.shippingCostCents, sl.packagingCents, sl.costsEstimated]).toEqual([90, 200, 30, true]);
    expect(rep.saleMargin(sl as never).marginCents).toBe(1000 - 200 - 90 - 200 - 30);
    await svc.updateSale(sl.id, { revenueCents: 2000 });
    sl = await db.saleLine.findUniqueOrThrow({ where: { id: sl.id } });
    expect([sl.feesCents, sl.costsEstimated]).toEqual([180, true]);
    await svc.updateSale(sl.id, { feesCents: 150 });
    sl = await db.saleLine.findUniqueOrThrow({ where: { id: sl.id } });
    expect([sl.feesCents, sl.costsEstimated]).toEqual([150, false]);
    // dati reali del canale già presenti: restano
    await db.saleLine.create({ data: { channel: "TIKTOK", orderRef: "T77", lineRef: "1", qty: 1, revenueCents: 1000, feesCents: 77 } });
    expect((await db.saleLine.findFirstOrThrow({ where: { orderRef: "T77" } })).feesCents).toBe(77);
    await expect(st.saveSettings({ feePct_TIKTOK: "150" })).rejects.toThrow(/non valido/);
  });
});
