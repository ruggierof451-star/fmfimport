import { prisma } from "@/lib/prisma";
import * as svc from "@/lib/inventory/service";
import { ingestChannelEvent } from "@/lib/inventory/channels";
(async () => {
  const card = await svc.createSku({ code: "GRAAD-0001", name: "Carta GRAAD 10 Charizard", kind: "SINGLE", game: "POKEMON", gradingCompany: "GRAAD", certNumber: "000123" });
  await svc.receiveGoods({ key: "seed-card", actor: "seed", lines: [{ skuId: card.id, qty: 1, unitCostCents: 6000 }] });
  const ls = await prisma.liveSession.create({ data: { name: "LIVE aste", roomId: "room-9" } });
  await svc.holdForLive({ actor: "seed", skuId: card.id, liveSessionId: ls.id });
  await ingestChannelEvent({ channel: "TIKTOK", eventId: "auc-1", type: "ORDER_PAID", orderRef: "AUC-9", lines: [{ lineRef: "1", listingExternalId: "generic-auction", qty: 1, orderType: "AUCTION", liveRoomId: "room-9", auctionPriceCents: 9700, revenueCents: 9700, feesCents: 873, shippingCostCents: 200, title: "Asta generica" }] });
  console.log("seed ok", card.id);
  await prisma.$disconnect();
})();
