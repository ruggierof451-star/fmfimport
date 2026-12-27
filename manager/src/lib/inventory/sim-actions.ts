"use server";

import { requirePerm } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ingestChannelEvent, processOutbox, reconcile } from "@/lib/inventory/channels";

import { simEnabled } from "@/lib/inventory/sim-flag";

async function guard() {
  if (!simEnabled()) throw new Error("Simulatore disattivato in produzione.");
  if (!(await requirePerm("integrations"))) throw new Error("Non autorizzato.");
}

export async function simOrderAction(channel: "SITE" | "TIKTOK", qty: number) {
  await guard();
  const l = await prisma.invChannelListing.findFirst({ where: { channel, simulated: true, sku: { code: { startsWith: "DEMO-" } } } });
  if (!l) return { ok: false as const, error: "Carica prima lo scenario demo (npm run inv:demo)." };
  const orderRef = `SIM-${channel}-${Date.now().toString(36)}`;
  await ingestChannelEvent({ channel, eventId: `ev-${orderRef}`, type: "ORDER_CREATED", orderRef, lines: [{ lineRef: "1", listingExternalId: l.externalId, qty }] });
  return { ok: true as const, orderRef };
}

export async function simCancelLastAction(channel: "SITE" | "TIKTOK") {
  await guard();
  const r = await prisma.invReservation.findFirst({ where: { channel, orderRef: { startsWith: "SIM-" }, status: "OPEN" }, orderBy: { createdAt: "desc" }, include: { sku: true } });
  if (!r) return { ok: false as const, error: "Nessun ordine simulato aperto da annullare." };
  const l = await prisma.invChannelListing.findFirstOrThrow({ where: { channel, skuId: r.skuId } });
  await ingestChannelEvent({ channel, eventId: `cx-${r.orderRef}`, type: "ORDER_CANCELLED", orderRef: r.orderRef, lines: [{ lineRef: r.lineRef, listingExternalId: l.externalId, qty: r.qty / l.multiplier }] });
  return { ok: true as const };
}

export async function simNetworkAction(mode: "OK" | "DOWN" | "RATE_LIMIT" | "PARTIAL") {
  await guard();
  await prisma.invChannelListing.updateMany({ where: { simulated: true, channel: "TIKTOK" }, data: { simMode: mode } });
  return { ok: true as const };
}

export async function simWorkerAction() {
  await guard();
  // nella simulazione i ritentativi sono "subito": avanziamo l'orologio oltre il backoff
  const r = await processOutbox(undefined, { now: new Date(Date.now() + 10 * 60_000) });
  return { ok: true as const, ...r };
}

export async function simReconcileAction() {
  await guard();
  return { ok: true as const, diffs: (await reconcile()).length };
}
