import { SignJWT, jwtVerify } from "jose";

/**
 * Token di "sblocco" dell'area admin (dopo il PIN). Modulo volutamente puro — nessun import
 * di next/headers o del database — così può essere usato sia dalle azioni server sia dal
 * proxy, che gira in un contesto separato.
 */
export const ADMIN_UNLOCK_COOKIE = "fmf_admin_unlock";
// Breve e "scorrevole": il PIN va rifatto ogni volta che si entra nella dashboard. Lo
// sblocco resta valido solo mentre si usa attivamente il pannello (il proxy lo rinnova a
// ogni pagina); dopo qualche minuto di inattività, chiudendo il browser o tornando dal
// sito pubblico, scade e il PIN viene richiesto di nuovo.
export const ADMIN_UNLOCK_DURATION_SECONDS = 60 * 10; // 10 minuti di inattività

function secretKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET non configurata.");
  return new TextEncoder().encode(secret);
}

export async function signAdminUnlock(userId: string): Promise<string> {
  return new SignJWT({ k: "admin-unlock", userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_UNLOCK_DURATION_SECONDS}s`)
    .sign(secretKey());
}

/** Ritorna l'userId sbloccato se il token è valido e non scaduto, altrimenti null. */
export async function verifyAdminUnlockToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (payload.k === "admin-unlock" && typeof payload.userId === "string") return payload.userId;
    return null;
  } catch {
    return null;
  }
}
