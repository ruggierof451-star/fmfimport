import { NextResponse } from "next/server";
import { apiClient } from "@/lib/api-auth";
import { releaseOrder } from "@/lib/inventory/service";

export const dynamic = "force-dynamic";

/** Body: { orderRef, reason } — libera le sole prenotazioni ancora aperte (ordine annullato / scaduto / pagamento fallito). */
export async function POST(req: Request) {
  const client = await apiClient(req);
  if (!client) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { orderRef?: string; reason?: string } | null;
  if (!b?.orderRef) return NextResponse.json({ error: "Richiesta non valida." }, { status: 400 });
  const r = await releaseOrder({ actor: `site:${client.name}`, channel: "SITE", orderRef: b.orderRef, reason: (b.reason ?? "annullato").slice(0, 80) });
  return NextResponse.json({ ok: true, released: r.released });
}
