/**
 * Link pubblico di tracking per corriere. Non è documentato ufficialmente da BRT (solo
 * verificato empiricamente: risponde con l'esito reale della spedizione, non un errore
 * generico), ma è lo stesso formato usato da diversi plugin di tracking di terze parti.
 */
export function trackingUrlFor(carrier: string | null | undefined, trackingNumber: string | null | undefined): string | null {
  if (!carrier || !trackingNumber) return null;
  if (carrier.toUpperCase() === "BRT") {
    return `https://vas.brt.it/vas/sped_det_show.hsm?chisono=${encodeURIComponent(trackingNumber)}`;
  }
  return null;
}
