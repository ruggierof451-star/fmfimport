import { NextResponse } from "next/server";
import { dbHealth } from "@/lib/db-health";

export const dynamic = "force-dynamic";

/** Controllo di stato pubblico e minimale (nessun dettaglio): serve a verificare un deploy. */
export async function GET() {
  const h = await dbHealth();
  return NextResponse.json({ ok: h.ok }, { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
