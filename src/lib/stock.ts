/** stockQty null = disponibilità non tracciata (si assume disponibile); 0 = esaurito; >0 = quantità nota. */
export function isOutOfStock(stockQty: number | null): boolean {
  return stockQty === 0;
}

export function maxOrderableQty(stockQty: number | null): number {
  if (stockQty == null) return 99;
  return stockQty;
}

export function stockLabel(stockQty: number | null, isPreorder: boolean): string {
  if (isPreorder) return "Preordine";
  if (stockQty == null) return "Disponibile";
  if (stockQty === 0) return "Esaurito";
  if (stockQty <= 5) return `Solo ${stockQty} disponibili`;
  return `Disponibile · ${stockQty} pz`;
}

export function stockTone(stockQty: number | null, isPreorder: boolean): "ok" | "warn" | "err" {
  if (isPreorder) return "warn";
  if (stockQty === 0) return "err";
  if (stockQty != null && stockQty <= 5) return "warn";
  return "ok";
}

/** Soglia delle "scorte basse": sotto i 5 pezzi la scheda e la card mostrano "Solo N rimasti". */
export const LOW_STOCK_THRESHOLD = 5;

/**
 * Pezzi rimasti da evidenziare (1-4), oppure null se non c'è nulla da mostrare: quantità non
 * tracciata (es. prodotti su ordinazione), esaurito, preordine o scorte non basse.
 */
export function lowStockQty(stockQty: number | null, isPreorder = false): number | null {
  if (isPreorder || stockQty == null) return null;
  return stockQty > 0 && stockQty < LOW_STOCK_THRESHOLD ? stockQty : null;
}

export function lowStockText(qty: number): string {
  return qty === 1 ? "Solo 1 rimasto" : `Solo ${qty} rimasti`;
}
