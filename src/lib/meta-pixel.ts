import { hasMarketingConsent } from "./consent";

// Pixel di Meta (dataset "FMF Cards - Sito web" nel portfolio business fmf_cards).
// L'ID non è un segreto: è visibile nel sorgente di ogni sito che usa il pixel.
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || "1850944112808891";

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[];
  push?: unknown;
  loaded?: boolean;
  version?: string;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

/** Le pagine admin non vengono mai tracciate. */
function isExcludedPage(): boolean {
  return window.location.pathname.startsWith("/admin");
}

/** Carica lo script del pixel (una volta sola). Va chiamato solo con il consenso marketing. */
export function loadMetaPixel(): void {
  if (window.fbq) return;
  // Equivalente dello snippet ufficiale di Meta: una coda che raccoglie le chiamate
  // finché fbevents.js non è scaricato.
  const fbq: Fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  };
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  window.fbq = fbq;
  window._fbq = fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  fbq("init", META_PIXEL_ID);
}

/**
 * Invia un evento a Meta. Non fa nulla senza consenso marketing o nelle pagine admin.
 * eventId serve a Meta per non contare due volte lo stesso evento (es. lo stesso
 * acquisto inviato anche dal server con l'API Conversioni).
 */
export function trackMeta(event: string, params?: Record<string, unknown>, eventId?: string): void {
  if (typeof window === "undefined" || isExcludedPage() || !hasMarketingConsent()) return;
  loadMetaPixel();
  if (eventId) window.fbq!("track", event, params ?? {}, { eventID: eventId });
  else window.fbq!("track", event, params ?? {});
}

/** Revoca: ferma il pixel in questa pagina e cancella i suoi cookie di primo livello. */
export function revokeMetaPixel(): void {
  if (window.fbq) window.fbq("consent", "revoke");
  const host = window.location.hostname.replace(/^www\./, "");
  for (const name of ["_fbp", "_fbc"]) {
    for (const domain of ["", `; domain=.${host}`]) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
    }
  }
}

export const centsToEuro = (cents: number) => Math.round(cents) / 100;
