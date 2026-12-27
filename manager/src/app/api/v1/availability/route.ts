import { NextResponse, type NextRequest } from "next/server";
import { apiClient } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { expectedQty } from "@/lib/inventory/channels";

export const dynamic = "force-dynamic";

/** GET ?externalIds=a,b → quantità vendibile corrente per le inserzioni SITE (sempre ricalcolata dal saldo, mai da cache). */
export async function GET(req: NextRequest) {
  if (!(await apiClient(req))) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const ids = (req.nextUrl.searchParams.get("externalIds") ?? "").split(",").filter(Boolean).slice(0, 200);
  const listings = await prisma.invChannelListing.findMany({ where: { channel: "SITE", externalId: { in: ids } } });
  const out: Record<string, number> = {};
  for (const l of listings) out[l.externalId] = await expectedQty(l.id);
  return NextResponse.json({ availability: out }, { headers: { "Cache-Control": "no-store" } });
}
