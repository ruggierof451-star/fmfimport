"use server";
import { requirePerm } from "@/lib/auth";
import { confirmPairing, sendScan } from "@/lib/pairing";
import { findSkus } from "@/lib/inventory/queries";

export async function confirmPairingAction(code: string) {
  const u = await requirePerm("stock");
  if (!u) return { ok: false as const, error: "Non hai i permessi." };
  return confirmPairing(code, u.email);
}

/** Il telefono invia alla sola postazione abbinata il prodotto letto (non conferma quantità). */
export async function sendScanAction(pairingId: string, text: string, contextVersion: number) {
  const u = await requirePerm("stock");
  if (!u) return { ok: false as const, error: "Non hai i permessi." };
  const found = await findSkus(text, 1);
  if (!found.length) return { ok: false as const, error: "Codice non riconosciuto." };
  const r = await sendScan(pairingId, u.email, found[0].id, contextVersion);
  return r.ok ? { ok: true as const, name: found[0].name } : r;
}
