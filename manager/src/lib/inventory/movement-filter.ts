import type { Prisma } from "@/generated/prisma";

/** Filtri condivisi fra pagina Movimenti ed esportazione CSV. */
export function movementWhere(sp: Record<string, string | undefined>): Prisma.InvMovementWhereInput {
  const w: Prisma.InvMovementWhereInput = {};
  if (sp.sku) w.skuId = sp.sku;
  if (sp.type) w.type = sp.type as Prisma.InvMovementWhereInput["type"];
  if (sp.channel) w.channel = sp.channel;
  if (sp.actor) w.actor = { contains: sp.actor, mode: "insensitive" };
  if (sp.order) w.orderRef = { contains: sp.order, mode: "insensitive" };
  const from = sp.from ? new Date(sp.from + "T00:00:00+01:00") : null, to = sp.to ? new Date(sp.to + "T23:59:59+01:00") : null;
  if (from && !isNaN(+from)) w.createdAt = { ...(w.createdAt as object), gte: from };
  if (to && !isNaN(+to)) w.createdAt = { ...(w.createdAt as object), lte: to };
  return w;
}
