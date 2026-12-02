"use server";

import { requireAdmin } from "@/lib/auth";
import { isAdminPinSet, verifyAdminPin, setAdminPin, grantAdminUnlock } from "@/lib/admin-pin";

type Result = { ok: true } | { ok: false; error: string; lockedForSeconds?: number };

/** Sblocca l'area admin inserendo il PIN. Richiede comunque di essere un admin loggato. */
export async function unlockAdminAction(pin: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Non autorizzato." };

  const res = await verifyAdminPin(String(pin ?? ""));
  if (!res.ok) return { ok: false, error: res.error ?? "PIN errato.", lockedForSeconds: res.lockedForSeconds };

  await grantAdminUnlock(admin.id);
  return { ok: true };
}

/** Primo accesso: crea il PIN quando non ne esiste ancora uno, poi sblocca. */
export async function setupAdminPinAction(pin: string, confirm: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Non autorizzato." };
  if (await isAdminPinSet()) return { ok: false, error: "Un PIN è già impostato." };
  if (String(pin) !== String(confirm)) return { ok: false, error: "I due PIN non coincidono." };

  const set = await setAdminPin(String(pin ?? ""), admin.email);
  if (!set.ok) return { ok: false, error: set.error ?? "PIN non valido." };

  await grantAdminUnlock(admin.id);
  return { ok: true };
}

/** Cambia il PIN dall'interno del pannello: serve il PIN attuale per confermare l'identità. */
export async function changeAdminPinAction(currentPin: string, newPin: string, confirm: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Non autorizzato." };

  const check = await verifyAdminPin(String(currentPin ?? ""));
  if (!check.ok) return { ok: false, error: check.error ?? "PIN attuale errato.", lockedForSeconds: check.lockedForSeconds };
  if (String(newPin) !== String(confirm)) return { ok: false, error: "I due nuovi PIN non coincidono." };

  const set = await setAdminPin(String(newPin ?? ""), admin.email);
  if (!set.ok) return { ok: false, error: set.error ?? "Nuovo PIN non valido." };

  await grantAdminUnlock(admin.id);
  return { ok: true };
}
