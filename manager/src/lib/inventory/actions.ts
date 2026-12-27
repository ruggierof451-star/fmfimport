"use server";

import { requirePerm } from "@/lib/auth";
import { parseEurToCents } from "@/lib/inventory/money";
import { parseStockCsv } from "@/lib/inventory/csv-import";
import type { Perm } from "@/lib/permissions";
import * as svc from "@/lib/inventory/service";
import { InvError } from "@/lib/inventory/service";
import { findSkus, getSkuSummary, resolveSkuId as resolveRaw, type SkuSummary } from "@/lib/inventory/queries";
import { spreadCents } from "@/lib/inventory/money";
import { saveSettings } from "@/lib/inventory/settings";
import { prisma } from "@/lib/prisma";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

async function actor(perm: Perm): Promise<string> {
  const a = await requirePerm(perm);
  if (!a) throw new InvError("INVALID", "Non hai i permessi per questa operazione.");
  return a.email;
}

async function resolveSkuId(text: string) {
  try { return await resolveRaw(text); } catch (e) { throw new InvError("NOT_FOUND", (e as Error).message); }
}

async function wrap<T>(perm: Perm, fn: (who: string) => Promise<T>, message?: (r: T) => string): Promise<ActionResult<T>> {
  try {
    const who = await actor(perm);
    const data = await fn(who);
    const replayed = (data as { replayed?: boolean } | null)?.replayed;
    return { ok: true, data, message: replayed ? "Operazione già registrata: nessuna duplicazione." : message?.(data) };
  } catch (e) {
    if (e instanceof InvError) return { ok: false, error: e.message };
    console.error("[magazzino]", e);
    return { ok: false, error: "Errore imprevisto: l'operazione non è stata registrata." };
  }
}

const int = (n: unknown) => (typeof n === "number" && Number.isInteger(n) ? n : NaN);

export async function lookupAction(text: string): Promise<ActionResult<SkuSummary[]>> {
  return wrap("read", async () => findSkus(text));
}
export async function refreshSkuAction(id: string): Promise<ActionResult<SkuSummary | null>> {
  return wrap("read", async () => getSkuSummary({ id }));
}

export async function receiveAction(input: {
  key: string;
  supplierName?: string;
  reference?: string;
  /** Spese di acquisto totali (centesimi) ripartite sulle righe in proporzione al valore. */
  extraCostsCents?: number;
  lines: { skuId: string; qty: number; unitCostCents: number | null; discountPct?: number }[];
}) {
  return wrap("stock", 
    async (who) => {
      const lines = input.lines.map((l) => ({ ...l, qty: int(l.qty) }));
      const discounted = lines.map((l) => (l.unitCostCents == null ? null : Math.round(l.unitCostCents * (1 - (l.discountPct ?? 0) / 100))));
      const weights = lines.map((l, i) => (discounted[i] ?? 0) * l.qty);
      const extra = input.extraCostsCents ? spreadCents(input.extraCostsCents, weights) : lines.map(() => 0);
      return svc.receiveGoods({
        key: input.key, actor: who, supplierName: input.supplierName?.trim() || undefined, reference: input.reference?.trim() || undefined,
        lines: lines.map((l, i) => {
          const base = discounted[i];
          // il costo di riga è un totale esatto: unitario = (qty·base + spese) / qty, con residuo sull'ultimo pezzo gestito dal lotto
          const total = base == null ? null : base * l.qty + extra[i];
          return { skuId: l.skuId, qty: l.qty, unitCostCents: null, totalCostCents: total };
        }),
      });
    },
    () => "Carico registrato.",
  );
}

export async function openBoxAction(input: { key: string; boxSkuId: string; qty: number; holdReservationId?: string }) {
  return wrap("stock", (who) => svc.openBox({ ...input, qty: int(input.qty), actor: who }), (r) => `Box aperti: generate ${r.generated} unità.`);
}
export async function holdForOpeningAction(input: { key: string; boxSkuId: string; qty: number }) {
  return wrap("stock", (who) => svc.holdForOpening({ ...input, qty: int(input.qty), actor: who }), () => "Box accantonato: puoi aprirlo.");
}
export async function releaseAction(input: { key: string; reservationId: string; qty?: number }) {
  return wrap("stock", (who) => svc.releaseReservation({ ...input, actor: who }), (r) => `Liberati ${r.released} pezzi.`);
}
export async function reserveAction(input: { key: string; skuId: string; qty: number; channel: string; orderRef: string; lineRef?: string; price?: string }) {
  return wrap("stock", (who) => {
    const orderRef = input.orderRef.trim();
    if (!orderRef && input.channel !== "MANUAL") throw new InvError("INVALID", "Inserisci il numero d'ordine del sito o di TikTok: serve per collegare la vendita.");
    const revenueCents = input.price?.trim() ? parseEurToCents(input.price) : null;
    if (input.price?.trim() && revenueCents == null) throw new InvError("INVALID", "Prezzo non valido (es. 7,00).");
    return svc.reserveStock({ key: input.key, skuId: input.skuId, qty: int(input.qty), channel: input.channel, orderRef, lineRef: input.lineRef, revenueCents, actor: who, local: true });
  }, (r) => `Ordine ${(r as { orderRef?: string }).orderRef ?? ""} registrato.`.replace("  ", " "));
}
export async function fulfillAction(input: { key: string; reservationId: string; qty?: number }) {
  return wrap("stock", (who) => svc.fulfillReservation({ ...input, actor: who }), (r) => `Uscita registrata: ${r.fulfilled} pezzi.`);
}
export async function sellDirectAction(input: { key: string; skuId: string; qty: number; revenueCents: number }) {
  return wrap("stock", (who) => svc.sellDirect({ ...input, qty: int(input.qty), actor: who }), () => "Vendita diretta registrata.");
}
export async function transferAction(input: { key: string; skuId: string; qty: number; fromLocationId: string; toLocationId: string }) {
  return wrap("stock", (who) => svc.transferStock({ ...input, qty: int(input.qty), actor: who }), () => "Trasferimento registrato.");
}
export async function adjustAction(input: { key: string; skuId: string; delta: number; reason: string; locationId?: string }) {
  return wrap("adjust", (who) => svc.adjustStock({ ...input, delta: int(input.delta), actor: who }), () => "Rettifica registrata.");
}
export async function blockAction(input: { key: string; skuId: string; qty: number; block: boolean; reason: string }) {
  return wrap("stock", (who) => svc.setBlocked({ ...input, qty: int(input.qty), actor: who }), () => "Blocco aggiornato.");
}
export async function returnAction(input: { key: string; skuId: string; qty: number; disposition: "RESTOCK" | "QUARANTINE" | "DISCARD"; reason?: string }) {
  return wrap("stock", (who) => svc.registerReturn({ ...input, qty: int(input.qty), actor: who }), () => "Reso registrato.");
}

export async function createSkuAction(input: Omit<svc.SkuInput, "code"> & { code?: string; unitsPerBox?: number; childSkuId?: string }) {
  return wrap("stock", 
    async () => {
      const { unitsPerBox, childSkuId, ...sku } = input;
      const created = await svc.createSku(sku);
      if (sku.kind === "BOX" && unitsPerBox && childSkuId) await svc.setComposition(created.id, childSkuId, unitsPerBox);
      return { id: created.id };
    },
    () => "Scheda creata.",
  );
}
export async function setCompositionAction(input: { boxSkuId: string; childSkuId: string; units: number }) {
  return wrap("adjust", () => svc.setComposition(input.boxSkuId, input.childSkuId, int(input.units)).then((c) => ({ version: c.version })), (r) => `Composizione aggiornata (versione ${r.version}).`);
}
export async function createLocationAction(input: { code: string; name: string }) {
  return wrap("stock", async () => {
    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,20}$/.test(code) || !input.name.trim()) throw new InvError("INVALID", "Codice o nome non validi.");
    const l = await prisma.invLocation.upsert({ where: { code }, create: { code, name: input.name.trim() }, update: { name: input.name.trim() } });
    return { id: l.id };
  }, () => "Ubicazione salvata.");
}
export async function resolveExceptionAction(id: string) {
  return wrap("stock", async () => {
    await prisma.invException.update({ where: { id }, data: { status: "RESOLVED", resolvedAt: new Date() } });
    return {};
  }, () => "Eccezione chiusa.");
}

export async function aliasAction(input: { text: string; skuId: string }) {
  return wrap("stock", async () => {
    const text = input.text.trim().slice(0, 500);
    if (!text) throw new InvError("INVALID", "Testo vuoto.");
    await prisma.skuAlias.upsert({ where: { text }, create: { text, skuId: input.skuId }, update: { skuId: input.skuId } });
    return {};
  }, () => "QR associato: la prossima scansione lo riconoscerà.");
}

export async function associateLineAction(input: { channel: string; orderRef: string; lineRef: string; skuId: string }) {
  return wrap("stock", async (who) => svc.associateLine({ ...input, skuId: (await resolveSkuId(input.skuId)).id, actor: who }), () => "Riga associata e riservata.");
}

export async function createLiveAction(input: { name: string; roomId?: string }) {
  return wrap("stock", async () => { const l = await prisma.liveSession.create({ data: { name: input.name.trim() || "LIVE", roomId: input.roomId?.trim() || null } }); return { id: l.id }; }, () => "Sessione LIVE avviata.");
}
export async function endLiveAction(id: string) {
  return wrap("stock", async (who) => {
    // a fine LIVE gli esemplari esposti e non venduti tornano disponibili
    const holds = await prisma.invReservation.findMany({ where: { channel: "LIVE", orderRef: id, status: "OPEN" } });
    for (const h of holds) await svc.releaseReservation({ key: `live-end:${h.id}`, actor: who, reservationId: h.id, reason: "Fine LIVE" });
    await prisma.liveSession.update({ where: { id }, data: { endedAt: new Date() } });
    return {};
  }, () => "LIVE chiusa: esemplari non venduti liberati.");
}
export async function holdLiveAction(input: { liveSessionId: string; skuId: string }) {
  return wrap("stock", async (who) => svc.holdForLive({ ...input, skuId: (await resolveSkuId(input.skuId)).id, actor: who }), () => "Esemplare riservato per la LIVE.");
}

/** Anteprima: non scrive nulla. */
export async function csvPreviewAction(text: string) {
  return wrap("adjust", async () => parseStockCsv(text.slice(0, 2_000_000)));
}
/** Conferma: crea gli articoli mancanti e carica le quantità; il comando è idempotente sul contenuto del file. */
export async function csvCommitAction(input: { key: string; text: string }) {
  return wrap("adjust", async (who) => {
    const { rows, errors } = parseStockCsv(input.text.slice(0, 2_000_000));
    if (errors.length) throw new InvError("INVALID", `Il file ha ${errors.length} errori: correggili e riprova.`);
    for (const r of rows) {
      const exists = await prisma.invSku.findUnique({ where: { code: r.code } });
      const skuId = exists?.id ?? (await svc.createSku({ code: r.code, name: r.name, kind: r.kind as never, game: r.game })).id;
      if (r.qty > 0) await svc.receiveGoods({ key: `${input.key}:${r.code}`, actor: who, reference: "Import iniziale CSV", lines: [{ skuId, qty: r.qty, unitCostCents: r.unitCostCents }] });
    }
    return { imported: rows.length };
  }, (r) => `Importati ${r.imported} articoli.`);
}

/** Reso (anche parziale/tardivo) di una riga venduta: storna la vendita e riporta la merce in magazzino secondo l'esito. */
export async function returnSaleAction(input: { key: string; saleLineId: string; qty: number; disposition: "RESTOCK" | "QUARANTINE" | "DISCARD"; refund?: string; feesRefunded?: string; reason?: string }) {
  return wrap("stock", (who) => {
    const refundCents = input.refund?.trim() ? parseEurToCents(input.refund) : null;
    const feesRefundedCents = input.feesRefunded?.trim() ? parseEurToCents(input.feesRefunded) : 0;
    if ((input.refund?.trim() && refundCents == null) || feesRefundedCents == null) throw new InvError("INVALID", "Importo non valido (es. 12,50).");
    return svc.returnSale({ key: input.key, actor: who, saleLineId: input.saleLineId, qty: int(input.qty), disposition: input.disposition, refundCents, feesRefundedCents, reason: input.reason?.trim() || undefined });
  }, (r) => `Reso registrato: ${r.returned} pz, rimborso ${(r.refundCents / 100).toFixed(2).replace(".", ",")} €. Vendita stornata.`);
}

/** Annulla un ordine NON ancora evaso: libera le prenotazioni (sito e TikTok si riallineano da soli). */
export async function cancelOrderAction(input: { channel: string; orderRef: string }) {
  return wrap("stock", (who) => svc.releaseOrder({ actor: who, channel: input.channel, orderRef: input.orderRef, reason: "Ordine annullato" }), (r) => (r.released ? `Ordine annullato: liberati ${r.released} pezzi.` : "Nulla da annullare: l'ordine è già evaso o annullato."));
}

export async function updateSkuAction(input: { skuId: string; name: string; setName: string; language: string; format: string; edition: string; condition: string; grade: string; lowStockAt: string; safetyThreshold: string }) {
  return wrap("stock", async () => svc.updateSku(input.skuId, { name: input.name, setName: input.setName, language: input.language, format: input.format, edition: input.edition, condition: input.condition, grade: input.grade, lowStockAt: parseInt(input.lowStockAt || "0", 10), safetyThreshold: parseInt(input.safetyThreshold || "0", 10) }), () => "Scheda aggiornata.");
}
export async function setSkuActiveAction(input: { skuId: string; active: boolean }) {
  return wrap("adjust", async () => svc.setSkuActive(input.skuId, input.active), (r) => (r.active ? "Prodotto riattivato." : "Prodotto archiviato: non compare più negli elenchi."));
}
export async function createListingAction(input: { channel: "SITE" | "TIKTOK"; externalId: string; skuId: string; multiplier: string; simulated: boolean }) {
  return wrap("integrations", async () => {
    const sku = await resolveSkuId(input.skuId);
    return svc.createListing({ channel: input.channel, externalId: input.externalId, skuId: sku.id, multiplier: parseInt(input.multiplier || "1", 10), simulated: input.simulated });
  }, () => "Collegamento creato: la disponibilità verrà inviata al canale.");
}
export async function deleteListingAction(id: string) {
  return wrap("integrations", async () => svc.deleteListing(id), () => "Collegamento rimosso.");
}

export async function voidReceiptAction(input: { key: string; receiptId: string; reason: string }) {
  return wrap("adjust", (who) => svc.voidReceipt({ key: input.key, actor: who, receiptId: input.receiptId, reason: input.reason }), () => "Carico annullato: la merce è stata tolta dal magazzino e lo storico resta.");
}
export async function editReceiptAction(input: { receiptId: string; supplier: string; reference: string; note: string; costs: { lineId: string; total: string }[] }) {
  return wrap("stock", async () => {
    const lineCosts = input.costs.filter((c) => c.total !== "__skip").map((c) => { const v = c.total.trim() ? parseEurToCents(c.total) : null; if (c.total.trim() && v == null) throw new InvError("INVALID", "Costo non valido (es. 380,00)."); return { lineId: c.lineId, totalCostCents: v }; });
    return svc.editReceipt({ receiptId: input.receiptId, supplierName: input.supplier, reference: input.reference, note: input.note, lineCosts });
  }, () => "Carico aggiornato.");
}

export async function saleCandidatesAction(skuId: string) {
  await requirePerm("read");
  return (await svc.saleCandidates(skuId)).map((c) => ({ ...c, createdAt: c.createdAt.toISOString() }));
}
/** Un solo tocco: la vendita è registrata e la merce scala ovunque. */
export async function quickSaleAction(input: { key: string; skuId: string; qty: number; saleLineId?: string; channel?: "TIKTOK" | "SITE"; kind?: "LIVE" | "AUCTION" | "SHOP" | "WEB"; price?: string }) {
  return wrap("stock", (who) => {
    const revenueCents = input.price?.trim() ? parseEurToCents(input.price) : null;
    if (input.price?.trim() && revenueCents == null) throw new InvError("INVALID", "Prezzo non valido (es. 5,00).");
    return svc.quickSale({ key: input.key, actor: who, skuId: input.skuId, qty: int(input.qty), saleLineId: input.saleLineId, channel: input.channel, kind: input.kind, revenueCents });
  }, (r) => `Venduto: ordine ${r.orderRef}. Magazzino e canali aggiornati.`);
}
export async function updateSaleAction(input: { saleLineId: string; revenue: string; fees: string; shipping: string; affiliate: string; packaging: string; other: string }) {
  return wrap("costs", async () => {
    const c = (v: string, nullable = false) => { if (!v.trim()) return nullable ? null : 0; const n = parseEurToCents(v); if (n == null) throw new InvError("INVALID", "Importo non valido (es. 3,50)."); return n; };
    return svc.updateSale(input.saleLineId, { revenueCents: c(input.revenue, true), feesCents: c(input.fees) ?? 0, shippingCostCents: c(input.shipping) ?? 0, affiliateCents: c(input.affiliate) ?? 0, packagingCents: c(input.packaging) ?? 0, otherCostsCents: c(input.other) ?? 0 });
  }, () => "Vendita aggiornata.");
}

/** Vendita già registrata ma pagamento non riuscito: la merce rientra subito e la vendita non conta. */
export async function cancelSoldAction(input: { key: string; saleLineId: string }) {
  return wrap("stock", (who) => svc.cancelFulfilledSale({ key: input.key, actor: who, saleLineId: input.saleLineId, reason: "Pagamento non riuscito" }), () => "Vendita annullata: la merce è tornata disponibile su magazzino e canali.");
}

/** Costi standard: % con virgola o punto, importi in € → centesimi. */
export async function saveSettingsAction(input: Record<string, string>) {
  return wrap("costs", async () => {
    const out: Record<string, string> = {};
    for (const [k, raw] of Object.entries(input)) {
      const v = (raw ?? "").trim().replace(",", ".");
      if (v === "") { out[k] = ""; continue; }
      if (k.startsWith("feePct")) { out[k] = v; continue; }
      const c = parseEurToCents(raw);
      if (c == null) throw new InvError("INVALID", "Importo non valido (es. 2,00).");
      out[k] = String(c);
    }
    await saveSettings(out);
    return {};
  }, () => "Impostazioni salvate: valgono per le prossime vendite.");
}
