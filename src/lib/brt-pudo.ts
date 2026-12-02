"use server";

/**
 * Ricerca punti di ritiro BRT (PUDO: locker e punti convenzionati) vicino a un indirizzo,
 * per la consegna al checkout come alternativa alla consegna a domicilio.
 *
 * API "Pudo" di BRT (Swagger separato da quello di Shipment): GET
 * /pudo/v1/open/pickup/get-pudo-by-address, autenticata con un token fisso nell'header
 * X-API-Auth (non le credenziali utente/password di Shipment). Verificata con una chiamata
 * reale prima di usarla in produzione.
 */
const PUDO_ENDPOINT = process.env.BRT_PUDO_ENDPOINT || "https://api.brt.it";

export interface PudoPoint {
  pudoId: string;
  name: string;
  type: string;
  street: string;
  streetNumber: string;
  zipCode: string;
  city: string;
  province: string;
  distanceMeters: number | null;
  hours: { dayOfWeek: number; dayTime: "MORNING" | "AFTERNOON"; openTime: string; closeTime: string }[];
}

interface RawPudoPoint {
  pudoId?: string;
  pointName?: string;
  type?: string;
  street?: string;
  streetNumber?: string;
  zipCode?: string;
  town?: string;
  state?: string;
  distanceFromPoint?: number;
  enabled?: boolean;
  available?: boolean;
  hours?: { dayOfWeek: number; dayTime: "MORNING" | "AFTERNOON"; openTime: string; closeTime: string }[];
}

export interface PudoSearchResult {
  ok: boolean;
  error?: string;
  points: PudoPoint[];
}

/** Cerca punti di ritiro BRT vicino a città/CAP (Italia). Non solleva mai: in caso di
 * problemi restituisce ok:false con un messaggio, così il checkout resta usabile. */
export async function searchPudoPointsAction(input: { city: string; zipCode: string }): Promise<PudoSearchResult> {
  const token = process.env.BRT_PUDO_TOKEN;
  if (!token) return { ok: false, error: "Ricerca punti di ritiro non configurata.", points: [] };

  const city = input.city?.trim();
  const zipCode = input.zipCode?.trim();
  if (!city || !/^\d{5}$/.test(zipCode || "")) {
    return { ok: false, error: "Inserisci città e CAP validi per cercare i punti di ritiro.", points: [] };
  }

  const params = new URLSearchParams({
    city,
    zipCode,
    countryCode: "ITA",
    max_pudo_number: "15",
    pudotype: "ALL",
  });

  let res: Response;
  try {
    res = await fetch(`${PUDO_ENDPOINT}/pudo/v1/open/pickup/get-pudo-by-address?${params}`, {
      headers: { "X-API-Auth": token, accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.error("[brt-pudo] ricerca fallita (rete):", err);
    return { ok: false, error: "Impossibile contattare il servizio punti di ritiro. Riprova.", points: [] };
  }
  if (!res.ok) {
    console.error("[brt-pudo] ricerca fallita:", res.status, await res.text().catch(() => ""));
    return { ok: false, error: "Nessun punto di ritiro trovato per questo indirizzo.", points: [] };
  }

  const json = (await res.json().catch(() => null)) as { pudo?: RawPudoPoint[] } | null;
  const points: PudoPoint[] = (json?.pudo ?? [])
    .filter((p) => p.enabled !== false && p.available !== false && p.pudoId)
    .map((p) => ({
      pudoId: p.pudoId!,
      name: p.pointName || "Punto di ritiro",
      // Il codice numerico del tipo (standard/partner/locker/...) non è documentato nelle
      // carte ricevute da BRT: si mostra solo il nome del punto, niente etichetta indovinata.
      type: p.type || "",
      street: p.street?.trim() || "",
      streetNumber: p.streetNumber?.trim() || "",
      zipCode: p.zipCode?.trim() || "",
      city: p.town?.trim() || "",
      province: p.state?.trim() || "",
      distanceMeters: p.distanceFromPoint ?? null,
      hours: p.hours ?? [],
    }));

  if (!points.length) return { ok: false, error: "Nessun punto di ritiro trovato per questo indirizzo.", points: [] };
  return { ok: true, points };
}
