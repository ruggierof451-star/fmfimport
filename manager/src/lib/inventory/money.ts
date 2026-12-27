/**
 * Ripartizione deterministica dei costi: la quota cumulativa dopo n unità è floor(T·n/Q),
 * quindi la quota della singola operazione è la differenza fra due cumulate e la somma di
 * tutte le quote è esattamente T (nessun residuo perso o inventato).
 */
export function cumulativeCost(totalCents: number, totalQty: number, n: number): number {
  if (totalQty <= 0) return 0;
  return Number((BigInt(totalCents) * BigInt(n)) / BigInt(totalQty));
}

export function lotShareCost(totalCents: number, totalQty: number, consumedBefore: number, k: number): number {
  return cumulativeCost(totalCents, totalQty, consumedBefore + k) - cumulativeCost(totalCents, totalQty, consumedBefore);
}

/** Valore residuo di un lotto = totale − quota già consumata. */
export function lotRemainingCost(totalCents: number, totalQty: number, consumed: number): number {
  return totalCents - cumulativeCost(totalCents, totalQty, consumed);
}

export const eur = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
export function formatEur(cents: number | null | undefined): string {
  return cents == null ? "da completare" : eur.format(cents / 100);
}

/** "12,50" / "12.5" / "1.234,56" → centesimi; null se non valido. */
export function parseEurToCents(input: string): number | null {
  const t = input.trim().replace(/[€\s]/g, "");
  if (!t) return null;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  if (!/^-?\d+(\.\d{1,2})?$/.test(norm)) return null;
  return Math.round(parseFloat(norm) * 100);
}

/** Margine in euro e percentuale sul ricavo; la percentuale non è calcolabile con ricavo nullo o assente. */
export function margin(revenueCents: number | null, costsCents: number | null): { marginCents: number | null; pct: number | null } {
  if (revenueCents == null || costsCents == null) return { marginCents: null, pct: null };
  const m = revenueCents - costsCents;
  return { marginCents: m, pct: revenueCents > 0 ? (m / revenueCents) * 100 : null };
}

/** Ripartisce `total` centesimi in proporzione ai pesi, con residui assegnati in modo deterministico (somma esatta). */
export function spreadCents(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length) return [];
  if (sum <= 0) return weights.map((_, i) => (i === 0 ? total : 0));
  const base = weights.map((w) => Math.floor((total * w) / sum));
  let rest = total - base.reduce((a, b) => a + b, 0);
  for (let i = 0; rest > 0; i = (i + 1) % base.length, rest--) base[i] += 1;
  return base;
}
