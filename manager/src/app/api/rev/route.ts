import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, verifyToken } from "@/lib/auth";
import { currentRevision } from "@/lib/inventory/queries";

export const dynamic = "force-dynamic";

/** Solo un numero di revisione (nessun dato): basta il cookie di sessione valido, senza rileggere l'utente dal database a ogni controllo. */
export async function GET() {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t || !(await verifyToken(t))) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  return NextResponse.json({ rev: await currentRevision() }, { headers: { "Cache-Control": "no-store" } });
}
