import * as svc from "@/lib/inventory/service";
import { prisma } from "@/lib/prisma";
(async () => {
  const sku = await prisma.invSku.findFirstOrThrow({ where: { code: { startsWith: "BST-" } } });
  await svc.reserveOrder({ actor: "site:test", channel: "SITE", orderRef: "FMF-7001", lines: [{ skuId: sku.id, qty: 2, lineRef: "1", title: "Busta Astri Lucenti", revenueCents: 700 }] });
  await svc.reserveOrder({ actor: "tiktok:test", channel: "TIKTOK", orderRef: "5764300999", lines: [{ skuId: sku.id, qty: 1, lineRef: "1", title: "Busta (asta)", revenueCents: 700 }] });
  const r = await prisma.invReservation.findFirstOrThrow({ where: { orderRef: "FMF-7001" } });
  await svc.fulfillReservation({ key: "e2e-f", actor: "seed", reservationId: r.id });
  await prisma.$disconnect();
})();
