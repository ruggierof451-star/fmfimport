import { NextResponse } from "next/server";
import { requirePerm } from "@/lib/auth";
import { pullScans, revokePairing, setContext } from "@/lib/pairing";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** GET: stato + scansioni in arrivo (postazione) · POST {contextRef}: cambia ordine sul PC · DELETE: revoca (da PC o telefono). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requirePerm("read");
  if (!u) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const { id } = await params;
  const s = await prisma.pairingSession.findUnique({ where: { id } });
  if (!s) return NextResponse.json({ error: "Non trovato." }, { status: 404 });
  if (s.stationUser === u.email) return NextResponse.json(await pullScans(id, u.email), { headers: { "Cache-Control": "no-store" } });
  if (s.phoneUser === u.email) return NextResponse.json({ status: s.status, contextVersion: s.contextVersion, contextRef: s.contextRef }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ error: "Non trovato." }, { status: 404 });
}
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requirePerm("stock");
  if (!u) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { contextRef?: string | null };
  const s = await setContext(id, u.email, b.contextRef ?? null);
  return s ? NextResponse.json({ contextVersion: s.contextVersion }) : NextResponse.json({ error: "Abbinamento non attivo." }, { status: 409 });
}
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requirePerm("read");
  if (!u) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const { id } = await params;
  const s = await prisma.pairingSession.findUnique({ where: { id } });
  if (!s || (s.stationUser !== u.email && s.phoneUser !== u.email)) return NextResponse.json({ error: "Non trovato." }, { status: 404 });
  await revokePairing(id);
  return NextResponse.json({ ok: true });
}
