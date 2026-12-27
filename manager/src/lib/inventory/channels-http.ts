import { createHmac } from "node:crypto";
import { ChannelError, type ChannelAdapter, type ListingRef } from "@/lib/inventory/channels";

/**
 * Adattatore del SITO (fmfcards.com): il gestionale non scrive mai nel database del sito, chiama un endpoint firmato
 * (HMAC-SHA256 su `${timestamp}.${corpo}`, tolleranza 5 minuti) che il sito espone e che aggiorna la disponibilità mostrata.
 * Si usa solo per inserzioni NON simulate e solo se SITE_SYNC_URL / SITE_SYNC_SECRET sono impostati.
 */
const sign = (secret: string, ts: string, payload: string) => createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");

function cfg() {
  const url = process.env.SITE_SYNC_URL, secret = process.env.SITE_SYNC_SECRET;
  if (!url || !secret || secret.length < 32) throw new ChannelError("UNAVAILABLE", "Collegamento al sito non configurato (SITE_SYNC_URL / SITE_SYNC_SECRET).");
  return { url, secret };
}

async function call(res: Response) {
  if (res.status === 429) throw new ChannelError("RATE_LIMIT", "Il sito ha risposto 429");
  if (res.status === 401 || res.status === 403) throw new ChannelError("TOKEN_EXPIRED", "Firma rifiutata dal sito");
  if (!res.ok) throw new ChannelError("UNAVAILABLE", `Il sito ha risposto ${res.status}`);
  return res.json() as Promise<{ quantity?: number }>;
}

export const siteHttpAdapter: ChannelAdapter = {
  simulated: false,
  async setQuantity(l: ListingRef, qty: number) {
    const { url, secret } = cfg();
    const ts = String(Date.now());
    const body = JSON.stringify({ externalId: l.externalId, quantity: qty });
    try {
      await call(await fetch(url, { method: "POST", body, headers: { "content-type": "application/json", "x-timestamp": ts, "x-signature": sign(secret, ts, body) }, signal: AbortSignal.timeout(8000) }));
    } catch (e) { if (e instanceof ChannelError) throw e; throw new ChannelError("UNAVAILABLE", "Sito non raggiungibile"); }
  },
  async readQuantity(l: ListingRef) {
    const { url, secret } = cfg();
    const ts = String(Date.now());
    try {
      const j = await call(await fetch(`${url}?externalId=${encodeURIComponent(l.externalId)}`, { headers: { "x-timestamp": ts, "x-signature": sign(secret, ts, l.externalId) }, signal: AbortSignal.timeout(8000) }));
      if (typeof j.quantity !== "number") throw new ChannelError("UNAVAILABLE", "Risposta del sito non valida");
      return j.quantity;
    } catch (e) { if (e instanceof ChannelError) throw e; throw new ChannelError("UNAVAILABLE", "Sito non raggiungibile"); }
  },
};

/** TikTok Shop reale: NON ancora implementato (servono app Partner Center e autorizzazione del negozio). Fallisce in modo esplicito. */
export const tiktokNotConfigured: ChannelAdapter = {
  simulated: false,
  async setQuantity() { throw new ChannelError("TOKEN_EXPIRED", "TikTok Shop non collegato: credenziali non configurate"); },
  async readQuantity() { throw new ChannelError("TOKEN_EXPIRED", "TikTok Shop non collegato: credenziali non configurate"); },
};

export { sign as signPayload };
