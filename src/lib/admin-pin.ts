import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { ADMIN_UNLOCK_COOKIE, ADMIN_UNLOCK_DURATION_SECONDS, signAdminUnlock } from "@/lib/admin-unlock-token";

/**
 * PIN di accesso all'area admin: secondo fattore oltre al login. Pensato per non essere
 * aggirabile: la verifica è server-side, lo "sblocco" è un cookie firmato (non falsificabile)
 * controllato dal proxy PRIMA che qualunque pagina/route admin venga eseguita, e il PIN è
 * salvato solo come hash bcrypt (mai in chiaro).
 */

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MINUTES = 15;

async function getRow() {
  return prisma.adminAccessPin.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

/** true se un PIN è già stato impostato (altrimenti al primo accesso va creato). */
export async function isAdminPinSet(): Promise<boolean> {
  const row = await prisma.adminAccessPin.findUnique({ where: { id: 1 }, select: { pinHash: true } });
  return !!row?.pinHash;
}

/** Imposta (o cambia) il PIN. Solo cifre, da 4 a 10. */
export async function setAdminPin(newPin: string, byEmail: string): Promise<{ ok: boolean; error?: string }> {
  if (!/^\d{4,10}$/.test(newPin)) return { ok: false, error: "Il PIN deve essere composto da 4 a 10 cifre." };
  const pinHash = await bcrypt.hash(newPin, 12);
  await prisma.adminAccessPin.upsert({
    where: { id: 1 },
    create: { id: 1, pinHash, updatedBy: byEmail },
    update: { pinHash, updatedBy: byEmail, failedAttempts: 0, lockedUntil: null },
  });
  return { ok: true };
}

export interface PinVerifyResult {
  ok: boolean;
  error?: string;
  /** Secondi di attesa residui quando l'inserimento è temporaneamente bloccato. */
  lockedForSeconds?: number;
}

/**
 * Verifica il PIN. Protezione anti forza bruta: dopo troppi tentativi falliti consecutivi
 * l'inserimento viene bloccato per qualche minuto. A verifica riuscita i contatori si azzerano.
 */
export async function verifyAdminPin(plainPin: string): Promise<PinVerifyResult> {
  const row = await getRow();
  if (!row.pinHash) return { ok: false, error: "Nessun PIN impostato." };

  if (row.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
    return { ok: false, lockedForSeconds: Math.ceil((row.lockedUntil.getTime() - Date.now()) / 1000), error: "Troppi tentativi." };
  }

  const matches = /^\d+$/.test(plainPin) && (await bcrypt.compare(plainPin, row.pinHash));
  if (matches) {
    if (row.failedAttempts || row.lockedUntil) {
      await prisma.adminAccessPin.update({ where: { id: 1 }, data: { failedAttempts: 0, lockedUntil: null } });
    }
    return { ok: true };
  }

  const attempts = row.failedAttempts + 1;
  if (attempts >= MAX_PIN_ATTEMPTS) {
    const lockedUntil = new Date(Date.now() + PIN_LOCK_MINUTES * 60_000);
    await prisma.adminAccessPin.update({ where: { id: 1 }, data: { failedAttempts: 0, lockedUntil } });
    return { ok: false, lockedForSeconds: PIN_LOCK_MINUTES * 60, error: "Troppi tentativi: inserimento bloccato." };
  }
  await prisma.adminAccessPin.update({ where: { id: 1 }, data: { failedAttempts: attempts } });
  return { ok: false, error: `PIN errato. Tentativi rimasti: ${MAX_PIN_ATTEMPTS - attempts}.` };
}

async function isSecureRequestCookie(): Promise<boolean> {
  // Lo sblocco segue la stessa regola del cookie di sessione: secure solo dietro HTTPS.
  const { headers } = await import("next/headers");
  const h = await headers();
  return h.get("x-forwarded-proto") === "https";
}

/**
 * Dopo un PIN corretto: emette il cookie di sblocco (firmato, legato a questo admin).
 * È un cookie di SESSIONE (nessun maxAge): sparisce chiudendo il browser. Insieme alla
 * breve scadenza del token (e al rinnovo "scorrevole" fatto dal proxy mentre si usa il
 * pannello), fa sì che il PIN venga richiesto ogni volta che si entra nella dashboard.
 */
export async function grantAdminUnlock(userId: string): Promise<void> {
  const token = await signAdminUnlock(userId);
  const store = await cookies();
  store.set(ADMIN_UNLOCK_COOKIE, token, {
    httpOnly: true,
    secure: await isSecureRequestCookie(),
    sameSite: "strict",
    path: "/",
  });
}

export { ADMIN_UNLOCK_COOKIE, ADMIN_UNLOCK_DURATION_SECONDS };
