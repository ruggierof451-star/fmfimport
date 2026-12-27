import { NextResponse } from "next/server";
import { apiClient } from "@/lib/api-auth";
import { expireUnpaidSiteOrders } from "@/lib/inventory/service";

export const dynamic = "force-dynamic";

/** Da chiamare una volta al giorno: libera la merce degli ordini del sito non pagati (default 7 giorni, per i bonifici mai arrivati). */
export async function POST(req: Request) {
  const client = await apiClient(req);
  if (!client) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const days = Math.min(60, Math.max(1, Number(process.env.SITE_UNPAID_DAYS ?? 7) || 7));
  return NextResponse.json({ ok: true, days, ...(await expireUnpaidSiteOrders(days, `system:${client.name}`)) });
}
