/**
 * Scenario dimostrativo del magazzino (SOLO sviluppo, dati sintetici prefissati "DEMO-").
 *   npm run inv:demo           carica lo scenario (idempotente: ricarica da zero i soli dati DEMO-)
 *   npm run inv:demo -- reset  rimuove i soli dati DEMO-
 * Rifiuta di girare con NODE_ENV=production o su un database non locale.
 */
import { tblSql } from "../src/lib/db-schema";
import "dotenv/config";

const url = process.env.DATABASE_URL ?? "";
if (process.env.NODE_ENV === "production" || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error("Rifiutato: lo scenario demo gira solo su un database locale e mai in produzione.");
  process.exit(1);
}

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const svc = await import("../src/lib/inventory/service");
  const ids = (await prisma.invSku.findMany({ where: { code: { startsWith: "DEMO-" } }, select: { id: true } })).map((s) => s.id);
  if (ids.length) {
    const lots = (await prisma.invLot.findMany({ where: { skuId: { in: ids } }, select: { id: true } })).map((l) => l.id);
    const lst = (await prisma.invChannelListing.findMany({ where: { skuId: { in: ids } }, select: { id: true } })).map((l) => l.id);
    await prisma.invOutbox.deleteMany({ where: { listingId: { in: lst } } });
    await prisma.invChannelListing.deleteMany({ where: { skuId: { in: ids } } });
    await prisma.invException.deleteMany({ where: { skuId: { in: ids } } });
    // i movimenti sono append-only: solo in sviluppo, e solo per i dati DEMO-, il proprietario sospende il trigger
    await prisma.$executeRawUnsafe(`ALTER TABLE ${tblSql("InvMovement")} DISABLE TRIGGER inv_movement_no_update`);
    await prisma.invMovement.deleteMany({ where: { skuId: { in: ids } } });
    await prisma.$executeRawUnsafe(`ALTER TABLE ${tblSql("InvMovement")} ENABLE TRIGGER inv_movement_no_update`);
    await prisma.invReservation.deleteMany({ where: { skuId: { in: ids } } });
    await prisma.invReceiptLine.deleteMany({ where: { skuId: { in: ids } } });
    await prisma.invLot.updateMany({ where: { id: { in: lots } }, data: { parentLotId: null } });
    await prisma.invLot.deleteMany({ where: { skuId: { in: ids } } });
    await prisma.invStock.deleteMany({ where: { skuId: { in: ids } } });
    await prisma.invComposition.deleteMany({ where: { OR: [{ parentSkuId: { in: ids } }, { childSkuId: { in: ids } }] } });
    await prisma.invBalance.deleteMany({ where: { skuId: { in: ids } } });
    await prisma.invSku.deleteMany({ where: { id: { in: ids } } });
    await prisma.invCommand.deleteMany({ where: { key: { contains: "demo-", mode: "insensitive" } } });
    await prisma.invReceipt.deleteMany({ where: { lines: { none: {} } } });
  }
  if (process.argv.includes("reset")) { console.log("Dati DEMO- rimossi."); return; }

  const box = await svc.createSku({ code: "DEMO-PKM-AL-IT-BOX36", name: "[DEMO] Astri Lucenti · Box 36 bustine IT", kind: "BOX", game: "POKEMON", setName: "Astri Lucenti", language: "IT", format: "BOX36", lowStockAt: 1 });
  const pack = await svc.createSku({ code: "DEMO-PKM-AL-IT-BST", name: "[DEMO] Astri Lucenti · Bustina IT", kind: "PACK", game: "POKEMON", setName: "Astri Lucenti", language: "IT", format: "BST", lowStockAt: 5 });
  await svc.setComposition(box.id, pack.id, 36);
  await svc.receiveGoods({ key: "demo-r1", actor: "demo", supplierName: "Fornitore demo", reference: "DDT-DEMO-1", lines: [{ skuId: box.id, qty: 3, unitCostCents: 38000 }] });
  await svc.openBox({ key: "demo-o1", actor: "demo", boxSkuId: box.id, qty: 1 });
  await svc.reserveStock({ actor: "tiktok-sim", skuId: pack.id, qty: 3, channel: "TIKTOK", orderRef: "DEMO-T1", lineRef: "1" });
  await svc.reserveStock({ actor: "site-sim", skuId: pack.id, qty: 2, channel: "SITE", orderRef: "DEMO-S1", lineRef: "1" });
  for (const ch of ["SITE", "TIKTOK"]) {
    const l = await prisma.invChannelListing.create({ data: { channel: ch, skuId: pack.id, externalId: `demo-${ch.toLowerCase()}-bst`, simulated: true } });
    await prisma.invOutbox.create({ data: { listingId: l.id } }); // primo allineamento simulato
  }
  console.log("Scenario demo caricato: 2 box, 36 buste fisiche, 5 riservate, 31 vendibili.\nQR: /etichette");
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
