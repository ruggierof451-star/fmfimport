// Consenso cookie salvato nel browser. "all" = tecnici + marketing (pixel di Meta),
// "necessary" = solo tecnici. Il vecchio valore "accepted" (banner con il solo pulsante
// "Accetta", che copriva solo i cookie tecnici) non vale come consenso al marketing:
// readConsent lo tratta come assente, così il banner ricompare e la persona sceglie.

export const CONSENT_KEY = "fmf_cookie_consent";
export const CONSENT_EVENT = "fmf-consent-change";
export const OPEN_CONSENT_EVENT = "fmf-consent-open";

export type Consent = "all" | "necessary";

export function readConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "all" || v === "necessary" ? v : null;
  } catch {
    return null;
  }
}

export function saveConsent(consent: Consent): void {
  try {
    localStorage.setItem(CONSENT_KEY, consent);
  } catch {
    // storage non disponibile: la scelta vale solo per questa pagina
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: consent }));
}

export function hasMarketingConsent(): boolean {
  return readConsent() === "all";
}

/** Riapre il banner (link "Preferenze cookie" nel footer). */
export function openConsentBanner(): void {
  window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
}
