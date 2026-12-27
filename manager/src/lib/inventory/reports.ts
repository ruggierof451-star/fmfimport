import { prisma } from "@/lib/prisma";
import { lotRemainingCost, margin } from "@/lib/inventory/money";

/**
 * Margine di contribuzione stimato di una riga: ricavo FMF − costo del venduto − commissioni − affiliazione − spedizione a carico −
 * imballo − altri costi. NON è l'utile netto della società. Se manca il ricavo o il costo il risultato è "incompleto" (null),
 * mai uno zero inventato. Il prezzo di listino non sostituisce mai il prezzo finale (es. asta).
 */
export interface SaleLike {
  revenueCents: number | null;
  costCents: number | null;
  /** Resi: il rimborso riduce il ricavo, il costo delle unità rientrate in magazzino si storna, le commissioni restituite si sottraggono. */
  refundCents?: number;
  returnedCostCents?: number;
  feesRefundedCents?: number;
  status?: string;
  feesCents: number;
  affiliateCents: number;
  shippingCostCents: number;
  packagingCents: number;
  otherCostsCents: number;
}

export function saleCosts(s: SaleLike): number | null {
  return s.costCents == null ? null : s.costCents - (s.returnedCostCents ?? 0) + s.feesCents - (s.feesRefundedCents ?? 0) + s.affiliateCents + s.shippingCostCents + s.packagingCents + s.otherCostsCents;
}
export const saleRevenue = (s: SaleLike): number | null => (s.revenueCents == null ? null : s.revenueCents - (s.refundCents ?? 0));
export function saleMargin(s: SaleLike) {
  const m = margin(saleRevenue(s), saleCosts(s));
  return { ...m, incomplete: m.marginCents == null };
}

export interface Summary { pending: number; lines: number; revenueCents: number; costsCents: number; marginCents: number; pct: number | null; incomplete: number }

/** Somma solo le righe complete; quelle incomplete sono contate a parte (mai nascoste né azzerate). */
export function summarize(rows: SaleLike[]): Summary {
  let revenue = 0, costs = 0, incomplete = 0, n = 0, pending = 0;
  for (const r of rows) {
    if (r.status === "CANCELLED") continue; // annullata prima dell'uscita: non è una vendita
    if (r.status === "OPEN") { pending++; continue; } // ordine non ancora evaso: nessun margine realizzato
    const c = saleCosts(r), rev = saleRevenue(r);
    if (rev == null || c == null) { incomplete++; continue; }
    revenue += rev; costs += c; n++;
  }
  return { pending, lines: n, revenueCents: revenue, costsCents: costs, marginCents: revenue - costs, pct: revenue > 0 ? ((revenue - costs) / revenue) * 100 : null, incomplete };
}

export interface ReportFilter { from?: Date; to?: Date; channel?: string; liveSessionId?: string; skuId?: string }

export async function salesRows(f: ReportFilter) {
  return prisma.saleLine.findMany({
    where: { ...(f.channel ? { channel: f.channel } : {}), ...(f.liveSessionId ? { liveSessionId: f.liveSessionId } : {}), ...(f.skuId ? { skuId: f.skuId } : {}), ...((f.from || f.to) ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}) },
    orderBy: { createdAt: "desc" }, take: 5000,
  });
}

/** Report per box aperto: unità vendute e rimaste, prezzo medio, ricavi, costo del venduto, valore residuo, margine realizzato e proiezione sul resto. */
export async function boxReports() {
  const lots = await prisma.invLot.findMany({ where: { parentLotId: { not: null } }, include: { parentLot: true, sku: true }, orderBy: { createdAt: "desc" }, take: 200 });
  const out = [];
  for (const lot of lots) {
    const sales = await prisma.saleLine.findMany({ where: { lotId: lot.id } });
    const sold = sales.reduce((a, s) => a + (s.status === "CANCELLED" || s.status === "OPEN" ? 0 : s.qty - s.returnedQty), 0);
    const rem = lot.receivedQty - lot.consumedQty;
    const sum = summarize(sales);
    const revenue = sales.reduce((a, s) => a + (saleRevenue(s) ?? 0), 0);
    const avg = sold > 0 && sales.every((s) => s.revenueCents != null) ? revenue / sold : null;
    const residual = lot.totalCostCents == null ? null : lotRemainingCost(lot.totalCostCents, lot.receivedQty, lot.consumedQty);
    out.push({
      lotId: lot.id, box: lot.parentLot?.code ?? lot.parentLotId, product: lot.sku.name, openedAt: lot.createdAt, units: lot.receivedQty, sold, remaining: rem,
      avgPriceCents: avg, revenueCents: sum.revenueCents, costOfSoldCents: sales.every((s) => s.costCents != null) ? sales.reduce((a, s) => a + (s.costCents ?? 0), 0) : null,
      residualValueCents: residual, realized: sum, originFifo: lot.originFifo,
      /** Proiezione (NON realizzata): resto venduto al prezzo medio finora osservato. */
      projectedMarginCents: avg != null && residual != null ? Math.round(avg * rem) - residual : null,
    });
  }
  return out;
}

export async function topSellers(from?: Date) {
  const rows = await prisma.saleLine.groupBy({ by: ["skuId"], where: { skuId: { not: null }, ...(from ? { createdAt: { gte: from } } : {}) }, _sum: { qty: true }, orderBy: { _sum: { qty: "desc" } }, take: 10 });
  return rows;
}

/** Articoli fermi: con giacenza ma nessuna uscita da `days` giorni. */
export async function slowMovers(days = 30) {
  const since = new Date(Date.now() - days * 86400_000);
  const skus = await prisma.invSku.findMany({ where: { active: true, balance: { onHand: { gt: 0 } } }, include: { balance: true } });
  const recent = await prisma.invMovement.groupBy({ by: ["skuId"], where: { type: { in: ["FULFILL", "SELL_DIRECT"] }, createdAt: { gte: since } } });
  const moving = new Set(recent.map((r) => r.skuId));
  return skus.filter((s) => !moving.has(s.id));
}
export const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000);
