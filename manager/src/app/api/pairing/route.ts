import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { requirePerm } from "@/lib/auth";
import { openStation } from "@/lib/pairing";
import { qrOrigin } from "@/lib/inventory/queries";

export const dynamic = "force-dynamic";

/** Apre una postazione PC: restituisce l'id, la scadenza e il QR temporaneo (solo codice monouso, nessun dato sensibile). */
export async function POST() {
  const u = await requirePerm("stock");
  if (!u) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const s = await openStation(u.email);
  const qr = await QRCode.toDataURL(`${qrOrigin()}/abbina?c=${s.code}`, { errorCorrectionLevel: "M", margin: 3, width: 360 });
  return NextResponse.json({ id: s.id, expiresAt: s.expiresAt, qr }, { headers: { "Cache-Control": "no-store" } });
}
