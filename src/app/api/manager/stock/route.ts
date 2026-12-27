import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifySignature } from "@/lib/manager-bridge";

export const dynamic = "force-dynamic";

/**
 * Il gestionale magazzino comunica qui la disponibilità da mostrare (richiesta firmata HMAC). Inattivo (404) se
 * SITE_SYNC_SECRET non è impostato. externalId = id del Prodotto. Imposta una quantità assoluta: nessun delta, quindi
 * un messaggio ripetuto o in ritardo non può decurtare due volte (il gestionale rimanda sempre il valore corrente).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.SITE_SYNC_SECRET;
  if (!secret) return new NextResponse("Not found", { status: 404 });
  const raw = await req.text();
  if (!verifySignature(secret, req.headers.get("x-timestamp"), req.headers.get("x-signature"), raw)) return NextResponse.json({ error: "Firma non valida." }, { status: 401 });
  let b: { externalId?: unknown; quantity?: unknown };
  try { b = JSON.parse(raw); } catch { return NextResponse.json({ error: "JSON non valido." }, { status: 400 }); }
  if (typeof b.externalId !== "string" || !Number.isInteger(b.quantity) || (b.quantity as number) < 0) return NextResponse.json({ error: "Dati non validi." }, { status: 400 });
  const r = await prisma.product.updateMany({ where: { id: b.externalId }, data: { stockQty: b.quantity as number, stockLastCheckedAt: new Date() } });
  if (r.count === 0) return NextResponse.json({ error: "Prodotto inesistente." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function GET(req: NextRequest) {
  const secret = process.env.SITE_SYNC_SECRET;
  if (!secret) return new NextResponse("Not found", { status: 404 });
  const externalId = req.nextUrl.searchParams.get("externalId") ?? "";
  if (!verifySignature(secret, req.headers.get("x-timestamp"), req.headers.get("x-signature"), externalId)) return NextResponse.json({ error: "Firma non valida." }, { status: 401 });
  const p = await prisma.product.findUnique({ where: { id: externalId }, select: { stockQty: true } });
  if (!p) return NextResponse.json({ error: "Prodotto inesistente." }, { status: 404 });
  return NextResponse.json({ quantity: p.stockQty ?? 0 });
}
