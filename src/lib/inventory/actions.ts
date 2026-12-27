"use server";

import { requireAdmin } from "@/lib/auth";
import * as svc from "@/lib/inventory/service";
import { InvError } from "@/lib/inventory/service";
import { findSkus, getSkuSummary, type SkuSummary } from "@/lib/inventory/queries";
import { spreadCents } from "@/lib/inventory/money";
import { prisma } from "@/lib/prisma";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

/** Ruoli: oggi il gestionale è riservato agli admin del sito (stesso accesso + PIN del pannello). */
async function actor(): Promise<string> {
  const a = await requireAdmin();
  if (!a) throw new InvError("INVALID", "Non autorizzato.");
  return a.email;
}

async function wrap<T>(fn: (who: string) => Promise<T>, message?: (r: T) => string): Promise<ActionResult<T>> {
  try {
    const who = await actor();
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
  return wrap(async () => findSkus(text));
}
export async function refreshSkuAction(id: string): Promise<ActionResult<SkuSummary | null>> {
  return wrap(async () => getSkuSummary({ id }));
}

export async function receiveAction(input: {
  key: string;
  supplierName?: string;
  reference?: string;
  /** Spese di acquisto totali (centesimi) ripartite sulle righe in proporzione al valore. */
  extraCostsCents?: number;
  lines: { skuId: string; qty: number; unitCostCents: number | null; discountPct?: number }[];
}) {
  return wrap(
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
          return { skuId: l.skuId, qty: l.qty, unitCostCents: total == null ? null : total / l.qty };
        }),
      });
    },
    () => "Carico registrato.",
  );
}

export async function openBoxAction(input: { key: string; boxSkuId: string; qty: number; holdReservationId?: string }) {
  return wrap((who) => svc.openBox({ ...input, qty: int(input.qty), actor: who }), (r) => `Box aperti: generate ${r.generated} unità.`);
}
export async function holdForOpeningAction(input: { key: string; boxSkuId: string; qty: number }) {
  return wrap((who) => svc.holdForOpening({ ...input, qty: int(input.qty), actor: who }), () => "Box accantonato: puoi aprirlo.");
}
export async function releaseAction(input: { key: string; reservationId: string; qty?: number }) {
  return wrap((who) => svc.releaseReservation({ ...input, actor: who }), (r) => `Liberati ${r.released} pezzi.`);
}
export async function reserveAction(input: { key: string; skuId: string; qty: number; channel: string; orderRef: string; lineRef?: string }) {
  return wrap((who) => svc.reserveStock({ ...input, qty: int(input.qty), actor: who, local: true }), () => "Prenotazione registrata.");
}
export async function fulfillAction(input: { key: string; reservationId: string; qty?: number }) {
  return wrap((who) => svc.fulfillReservation({ ...input, actor: who }), (r) => `Uscita registrata: ${r.fulfilled} pezzi.`);
}
export async function sellDirectAction(input: { key: string; skuId: string; qty: number; revenueCents: number }) {
  return wrap((who) => svc.sellDirect({ ...input, qty: int(input.qty), actor: who }), () => "Vendita diretta registrata.");
}
export async function transferAction(input: { key: string; skuId: string; qty: number; fromLocationId: string; toLocationId: string }) {
  return wrap((who) => svc.transferStock({ ...input, qty: int(input.qty), actor: who }), () => "Trasferimento registrato.");
}
export async function adjustAction(input: { key: string; skuId: string; delta: number; reason: string; locationId?: string }) {
  return wrap((who) => svc.adjustStock({ ...input, delta: int(input.delta), actor: who }), () => "Rettifica registrata.");
}
export async function blockAction(input: { key: string; skuId: string; qty: number; block: boolean; reason: string }) {
  return wrap((who) => svc.setBlocked({ ...input, qty: int(input.qty), actor: who }), () => "Blocco aggiornato.");
}
export async function returnAction(input: { key: string; skuId: string; qty: number; disposition: "RESTOCK" | "QUARANTINE" | "DISCARD"; reason?: string }) {
  return wrap((who) => svc.registerReturn({ ...input, qty: int(input.qty), actor: who }), () => "Reso registrato.");
}

export async function createSkuAction(input: svc.SkuInput & { unitsPerBox?: number; childSkuId?: string }) {
  return wrap(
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
  return wrap(() => svc.setComposition(input.boxSkuId, input.childSkuId, int(input.units)).then((c) => ({ version: c.version })), (r) => `Composizione aggiornata (versione ${r.version}).`);
}
export async function createLocationAction(input: { code: string; name: string }) {
  return wrap(async () => {
    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,20}$/.test(code) || !input.name.trim()) throw new InvError("INVALID", "Codice o nome non validi.");
    const l = await prisma.invLocation.upsert({ where: { code }, create: { code, name: input.name.trim() }, update: { name: input.name.trim() } });
    return { id: l.id };
  }, () => "Ubicazione salvata.");
}
export async function resolveExceptionAction(id: string) {
  return wrap(async () => {
    await prisma.invException.update({ where: { id }, data: { status: "RESOLVED", resolvedAt: new Date() } });
    return {};
  }, () => "Eccezione chiusa.");
}
