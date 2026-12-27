import { NextResponse, type NextRequest } from "next/server";
import { processOutbox, reconcile } from "@/lib/inventory/channels";

export const dynamic = "force-dynamic";

/**
 * Worker della coda canali + riconciliazione. Protetto da CRON_SECRET (come il cron del marketing).
 * NON è schedulato in vercel.json: attivarlo è una decisione da prendere insieme all'attivazione dei canali.
 * Oggi usa solo l'adattatore simulato: nessuna scrittura verso canali reali.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const outbox = await processOutbox();
  const diffs = req.nextUrl.searchParams.get("reconcile") ? (await reconcile()).length : undefined;
  return NextResponse.json({ outbox, diffs });
}
