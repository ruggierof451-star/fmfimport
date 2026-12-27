import { NextResponse } from "next/server";
import { apiClient } from "@/lib/api-auth";
import { fulfillOrder } from "@/lib/inventory/service";

export const dynamic = "force-dynamic";

/** Body: { orderRef } — pagamento riuscito (Stripe o bonifico ricevuto): la merce dell'ordine esce dal magazzino e da tutti i canali. Idempotente. */
export async function POST(req: Request) {
  const client = await apiClient(req);
  if (!client) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { orderRef?: string } | null;
  if (!b?.orderRef) return NextResponse.json({ error: "Richiesta non valida." }, { status: 400 });
  const r = await fulfillOrder({ actor: `site:${client.name}`, channel: "SITE", orderRef: b.orderRef });
  return NextResponse.json({ ok: true, fulfilled: r.fulfilled });
}
