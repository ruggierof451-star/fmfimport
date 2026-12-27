import { NextResponse } from "next/server";
import { apiClient } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { InvError, reserveOrder } from "@/lib/inventory/service";

export const dynamic = "force-dynamic";

/**
 * Checkout del sito → prenotazione nel magazzino centrale.
 * Body: { orderRef, lines: [{ lineRef, externalId, qty, title?, revenueCents? }] }   (orderRef = numero ordine del sito: collega la vendita)
 *   (externalId = ID dell'inserzione SITE, sempre stringa)
 * 200 prenotato (o già prenotato: idempotente) · 409 non disponibile (nulla riservato) · 422 riga non associata a una SKU.
 */
export async function POST(req: Request) {
  const client = await apiClient(req);
  if (!client) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { orderRef?: string; lines?: { lineRef?: string; externalId?: string; qty?: number; title?: string; revenueCents?: number }[] } | null;
  if (!body?.orderRef || !Array.isArray(body.lines) || !body.lines.length) return NextResponse.json({ error: "Richiesta non valida." }, { status: 400 });
  const lines = [];
  for (const l of body.lines) {
    if (typeof l.externalId !== "string" || typeof l.lineRef !== "string" || !Number.isInteger(l.qty) || l.qty! <= 0) return NextResponse.json({ error: "Riga non valida." }, { status: 400 });
    const listing = await prisma.invChannelListing.findUnique({ where: { channel_externalId: { channel: "SITE", externalId: l.externalId } } });
    if (!listing) return NextResponse.json({ error: `Prodotto ${l.externalId} non associato al magazzino.`, code: "UNMAPPED" }, { status: 422 });
    lines.push({ skuId: listing.skuId, qty: l.qty! * listing.multiplier, lineRef: l.lineRef, title: typeof l.title === "string" ? l.title.slice(0, 200) : undefined, revenueCents: Number.isInteger(l.revenueCents) && l.revenueCents! >= 0 ? l.revenueCents : undefined });
  }
  try {
    const r = await reserveOrder({ actor: `site:${client.name}`, channel: "SITE", orderRef: body.orderRef, lines });
    return NextResponse.json({ ok: true, reservations: r.reservations, replayed: r.replayed ?? false });
  } catch (e) {
    if (e instanceof InvError && e.code === "INSUFFICIENT") return NextResponse.json({ ok: false, code: "INSUFFICIENT", error: e.message }, { status: 409 });
    console.error("[api/v1/reservations]", e);
    return NextResponse.json({ error: "Errore interno." }, { status: 500 });
  }
}
