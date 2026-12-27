import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Ponte verso il gestionale magazzino (app separata, repo "manager/"). Tutto è INATTIVO finché non si impostano le variabili:
 *   MANAGER_API_URL, MANAGER_API_KEY   → il checkout prenota/rilascia nel magazzino centrale (vedi manager/docs/INTEGRAZIONE-SITO.md)
 *   SITE_SYNC_SECRET                   → il gestionale aggiorna la disponibilità mostrata (api/manager/stock)
 * Il sito non legge né scrive mai lo schema PostgreSQL "manager".
 */
export const managerEnabled = () => !!process.env.MANAGER_API_URL && !!process.env.MANAGER_API_KEY;

const MAX_SKEW_MS = 5 * 60_000;

export function signPayload(secret: string, ts: string, payload: string): string {
  return createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
}

/** Verifica firma HMAC e freschezza del timestamp (anti-replay). Confronto a tempo costante. */
export function verifySignature(secret: string | undefined, ts: string | null, sig: string | null, payload: string, now = Date.now()): boolean {
  if (!secret || secret.length < 32 || !ts || !sig) return false;
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(now - t) > MAX_SKEW_MS) return false;
  const expected = Buffer.from(signPayload(secret, ts, payload));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export type ReserveResult = { ok: true } | { ok: false; code: "INSUFFICIENT" | "UNMAPPED" | "UNAVAILABLE"; error: string };

async function post(path: string, body: unknown) {
  return fetch(`${process.env.MANAGER_API_URL!.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.MANAGER_API_KEY! },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  });
}

/** Prenota atomicamente tutte le righe di un ordine (idempotente per orderRef+lineRef). Il checkout deve rifiutare se ok=false. */
export async function reserveInManager(orderRef: string, lines: { lineRef: string; externalId: string; qty: number }[]): Promise<ReserveResult> {
  try {
    const r = await post("/api/v1/reservations", { orderRef, lines });
    if (r.ok) return { ok: true };
    const j = (await r.json().catch(() => ({}))) as { code?: string; error?: string };
    if (r.status === 409) return { ok: false, code: "INSUFFICIENT", error: j.error ?? "Non disponibile" };
    if (r.status === 422) return { ok: false, code: "UNMAPPED", error: j.error ?? "Prodotto non associato" };
    return { ok: false, code: "UNAVAILABLE", error: `Magazzino ha risposto ${r.status}` };
  } catch {
    return { ok: false, code: "UNAVAILABLE", error: "Magazzino non raggiungibile" };
  }
}

/** Libera le prenotazioni aperte (annullo, scadenza, pagamento fallito). Idempotente. */
export async function releaseInManager(orderRef: string, reason: string): Promise<boolean> {
  try { return (await post("/api/v1/reservations/release", { orderRef, reason })).ok; } catch { return false; }
}

/** Pagamento riuscito (Stripe o bonifico ricevuto): la merce dell'ordine esce dal magazzino e da tutti i canali. Idempotente. Inattivo finché il collegamento non è abilitato. */
export async function markPaidInManager(orderRef: string): Promise<boolean> {
  try { return (await post("/api/v1/reservations/paid", { orderRef })).ok; } catch { return false; }
}
