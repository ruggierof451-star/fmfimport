/**
 * Motore prezzi — FMF Cards.
 *
 * Regole:
 *  - Ogni prodotto ha UN prezzo pubblico unico, impostato a mano dall'admin
 *    (Product.priceCents): nessun calcolo automatico da costo o margine, nessuna
 *    fascia quantità. Tutti i clienti vedono lo stesso prezzo.
 *  - I rivenditori approvati (ruolo RESELLER) possono avere un prezzo dedicato
 *    (Product.resellerPriceCents), anche questo impostato a mano dall'admin. Se non
 *    è impostato, il rivenditore vede il prezzo pubblico come chiunque altro.
 *  - Tutti i prezzi esposti sul sito (catalogo, carrello, checkout) sono SEMPRE IVA
 *    INCLUSA: richiedere la fattura con partita IVA non cambia il totale, la fattura
 *    riporta semplicemente l'IVA già inclusa nel prezzo.
 *  - Spedizione gratuita sopra una soglia sul subtotale.
 *
 * Tutti gli importi sono interi in centesimi. Le percentuali (solo per l'IVA di
 * fattura) sono interi in "bps" (basis points: 2200 = 22,00%).
 * Non usare mai Number in virgola mobile per importi: niente arrotondamenti a sorpresa.
 */

export type PackagingChoice = "SEALED" | "NO_WRAP" | "DAMAGED";

export interface ResellerTier {
  minQty: number;
  priceCents: number;
}

export interface PriceableProduct {
  priceCents: number | null;
  resellerPriceCents: number | null;
  noWrapPriceCents?: number | null;
  damagedPriceCents?: number | null;
  resellerTiers?: ResellerTier[];
}

/** Scaglione rivenditore applicabile: quello con la soglia più alta raggiunta da quantity. */
export function resellerTierFor(tiers: ResellerTier[] | undefined, quantity: number): ResellerTier | null {
  if (!tiers?.length) return null;
  let best: ResellerTier | null = null;
  for (const t of tiers) {
    if (t.minQty <= quantity && (!best || t.minQty > best.minQty)) best = t;
  }
  return best;
}

/**
 * Prezzo unitario da esporre per questo cliente. Il listino rivenditore (se approvato e
 * impostato) vale sempre, indipendentemente dalla confezione scelta: prima lo scaglione
 * per quantità raggiunto, poi il prezzo rivenditore base. Altrimenti: prezzo pubblico
 * "con pellicola" di default, oppure il prezzo della confezione scelta se impostato per
 * quel prodotto (solo booster box JP, vedi isJpBoosterBox); se quella confezione non ha un
 * prezzo proprio, si ricade sul prezzo pubblico standard.
 */
export function unitPriceCentsFor(
  product: PriceableProduct,
  isReseller: boolean,
  packaging: PackagingChoice = "SEALED",
  quantity = 1
): number {
  if (isReseller) {
    const tier = resellerTierFor(product.resellerTiers, quantity);
    if (tier) return tier.priceCents;
    if (product.resellerPriceCents != null) return product.resellerPriceCents;
  }
  if (packaging === "NO_WRAP" && product.noWrapPriceCents != null) return product.noWrapPriceCents;
  if (packaging === "DAMAGED" && product.damagedPriceCents != null) return product.damagedPriceCents;
  return product.priceCents ?? 0;
}

/**
 * true se questo prodotto (prodotto principale, non una variante — quelle hanno sempre un
 * prezzo proprio obbligatorio) ha davvero un prezzo impostato per queste condizioni:
 * priceCents null = "non ancora in vendita", da non confondere con un prezzo di 0€. Va
 * controllato lato server prima di accettare una riga in carrello/checkout, altrimenti
 * unitPriceCentsFor ricadrebbe silenziosamente su 0.
 */
export function hasSellablePrice(
  product: PriceableProduct,
  isReseller: boolean,
  packaging: PackagingChoice = "SEALED",
  quantity = 1
): boolean {
  if (isReseller) {
    const tier = resellerTierFor(product.resellerTiers, quantity);
    if (tier) return true;
    if (product.resellerPriceCents != null) return true;
  }
  if (packaging === "NO_WRAP" && product.noWrapPriceCents != null) return true;
  if (packaging === "DAMAGED" && product.damagedPriceCents != null) return true;
  return product.priceCents != null;
}

export interface ShippingRules {
  freeShippingThresholdCents: number;
  standardShippingFeeCents: number;
}

/** Spese di importazione a scaglioni di peso (solo prodotti su ordinazione): si sommano
 * alla spedizione standard. Oltre l'ultimo scaglione vale l'ultimo importo. */
export const IMPORT_FEE_TIERS = [
  { maxGrams: 2000, cents: 1200 },
  { maxGrams: 5000, cents: 1600 },
  { maxGrams: 10000, cents: 2100 },
];
/** Peso usato per un prodotto di cui non è stato inserito il peso. */
export const DEFAULT_WEIGHT_GRAMS = 500;

export function importFeeForWeight(grams: number): number {
  return (IMPORT_FEE_TIERS.find((t) => grams <= t.maxGrams) ?? IMPORT_FEE_TIERS[IMPORT_FEE_TIERS.length - 1]).cents;
}

export interface CartLineInput {
  unitPriceCents: number;
  quantity: number;
  /** true per i prodotti "su ordinazione" (Product.onOrder). */
  isImport?: boolean;
  /** Peso unitario in grammi (se mancante: DEFAULT_WEIGHT_GRAMS). */
  weightGrams?: number | null;
}

export interface CartLineResult {
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface CartTotals {
  lines: CartLineResult[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  /** Spese di importazione (0 se nessun prodotto su ordinazione o se sopra soglia). */
  importFeeCents: number;
  /** true se nel carrello c'è almeno un prodotto su ordinazione. */
  hasImportShipment: boolean;
  totalCents: number;
  freeShippingRemainderCents: number;
  qualifiesForFreeShipping: boolean;
  /** true se nel carrello c'è almeno un prodotto "normale" (in magazzino): solo questa
   * parte avanza verso la soglia di spedizione gratuita, quindi la UI mostra la barra di
   * progresso solo quando questo è vero (un carrello di soli prodotti in importazione non
   * la raggiungerà mai, qualunque sia il totale speso).
   */
  hasNormalShipment: boolean;
}

/**
 * Calcola i totali di un carrello. Questa funzione è l'UNICA fonte di verità per i prezzi:
 * va eseguita lato server a partire dai dati del database (prezzo + ruolo utente + codice
 * sconto validato), non dai valori inviati dal client.
 *
 * discountPercentOffBps: sconto percentuale sul subtotale (es. 500 = 5,00%), 0 se nessun
 * codice sconto valido è applicato. La soglia di spedizione gratuita si valuta sul
 * subtotale PRIMA dello sconto, e SOLO sulla parte di carrello non in importazione: i
 * prodotti su ordinazione viaggiano in una spedizione a parte, a tariffa fissa, che non
 * sparisce mai sopra soglia.
 */
export function computeCartTotals(lines: CartLineInput[], shipping: ShippingRules, discountPercentOffBps = 0): CartTotals {
  const lineResults: CartLineResult[] = lines.map(({ unitPriceCents, quantity }) => ({
    unitPriceCents,
    lineTotalCents: unitPriceCents * quantity,
  }));

  const subtotalCents = lineResults.reduce((sum, l) => sum + l.lineTotalCents, 0);
  const discountCents = Math.round((subtotalCents * discountPercentOffBps) / 10000);

  const hasNormalShipment = lines.length > 0;
  const qualifiesForFreeShipping = hasNormalShipment && subtotalCents >= shipping.freeShippingThresholdCents;
  const shippingCents = !hasNormalShipment ? 0 : qualifiesForFreeShipping ? 0 : shipping.standardShippingFeeCents;
  // Unica spedizione al cliente per tutto l'ordine; le spese di importazione si aggiungono una volta sola.
  const hasImportShipment = lines.some((l) => l.isImport);
  const importWeightGrams = lines
    .filter((l) => l.isImport)
    .reduce((sum, l) => sum + (l.weightGrams && l.weightGrams > 0 ? l.weightGrams : DEFAULT_WEIGHT_GRAMS) * l.quantity, 0);
  const importFeeCents = hasImportShipment && !qualifiesForFreeShipping ? importFeeForWeight(importWeightGrams) : 0;

  return {
    lines: lineResults,
    subtotalCents,
    discountCents,
    shippingCents,
    importFeeCents,
    hasImportShipment,
    totalCents: subtotalCents - discountCents + shippingCents + importFeeCents,
    freeShippingRemainderCents: Math.max(0, shipping.freeShippingThresholdCents - subtotalCents),
    qualifiesForFreeShipping,
    hasNormalShipment,
  };
}

/** Scorpora la quota IVA già inclusa in un importo, per mostrarla in fattura (non cambia il totale). */
export function extractVatCents(grossCents: number, publicVatRateBps: number): number {
  const net = Math.round((grossCents * 10000) / (10000 + publicVatRateBps));
  return grossCents - net;
}

export function formatEuro(cents: number): string {
  return (cents / 100).toLocaleString("it-IT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + "\u00A0€";
}

// ---------------------------------------------------------------------------
// Prezzo automatico dal costo (deciso con l'admin, dicembre 2026)
// ---------------------------------------------------------------------------

export type VatRegimeValue = "ORDINARY" | "MARGIN";

/** Margine netto sul costo, commissione Stripe (percentuale + fissa per pagamento). */
export const AUTO_PRICE_MARGIN_BPS = 2000; // +20% sul costo
export const STRIPE_FEE_BPS = 150; // 1,5%
export const STRIPE_FEE_FIXED_CENTS = 25; // 0,25 €

export interface AutoPriceBreakdown {
  /** Prezzo al cliente, IVA inclusa (quello mostrato sul sito). */
  priceCents: number;
  /** Costo usato nel calcolo (per il regime ordinario: al netto dell'IVA detraibile). */
  costCents: number;
  /** Margine netto che resta dopo IVA e Stripe (≥ 20% del costo). */
  marginCents: number;
  /** IVA compresa nel prezzo: 22% del prezzo netto (ordinario) o 22% del margine (regime del margine). */
  vatCents: number;
  /** Commissione Stripe stimata sul prezzo (1,5% + 0,25 €). */
  stripeFeeCents: number;
}

function ceilDiv(a: bigint, b: bigint): bigint {
  return a % b === BigInt(0) ? a / b : a / b + BigInt(1);
}

/**
 * Prezzo al cliente IVA inclusa, calcolato dal costo in modo che, tolte l'IVA e la
 * commissione Stripe, resti il costo + 20%:
 *
 *   prezzo − IVA − (1,5% × prezzo + 0,25 €) = costo × 1,20
 *
 * - Regime ORDINARIO: IVA = 22% del prezzo netto (cioè 22/122 del prezzo). Se il costo è
 *   registrato IVA compresa (costVatTreatment GROSS_WITH_VAT) si usa il costo al netto,
 *   perché l'IVA d'acquisto è detraibile.
 * - Regime del MARGINE (beni usati comprati senza IVA): IVA = 22/122 della differenza tra
 *   prezzo e costo; il costo resta quello pagato.
 *
 * Calcolo a interi esatti (BigInt), arrotondato per eccesso al centesimo: il margine netto
 * non scende mai sotto il 20%.
 */
export function autoPriceCents(
  supplierCostCents: number,
  regime: VatRegimeValue,
  opts: { vatRateBps?: number; costIncludesVat?: boolean } = {}
): AutoPriceBreakdown {
  const vatBps = BigInt(opts.vatRateBps ?? 2200);
  const A = BigInt(10000) + vatBps; // (1 + IVA) × 10 000
  const m = BigInt(10000 + AUTO_PRICE_MARGIN_BPS);
  const s = BigInt(STRIPE_FEE_BPS);
  const f = BigInt(STRIPE_FEE_FIXED_CENTS);
  const gross = BigInt(Math.max(0, Math.round(supplierCostCents)));
  // Costo effettivo: nel regime ordinario l'IVA d'acquisto si detrae.
  const C = regime === "ORDINARY" && opts.costIncludesVat ? ceilDiv(gross * BigInt(10000), A) : gross;
  const denom = BigInt(100000000) - s * A; // (1/(1+IVA) − 1,5%) × A × 10 000
  const numer =
    regime === "ORDINARY"
      ? (C * m + f * BigInt(10000)) * A
      : C * m * A - C * vatBps * BigInt(10000) + f * BigInt(10000) * A;
  const P = ceilDiv(numer, denom);

  const vat = regime === "ORDINARY" ? (P * vatBps) / A : P > C ? ((P - C) * vatBps) / A : BigInt(0);
  const stripe = (P * s + BigInt(5000)) / BigInt(10000) + f;
  const price = Number(P);
  const vatCents = Number(vat);
  const stripeFeeCents = Number(stripe);
  return {
    priceCents: price,
    costCents: Number(C),
    vatCents,
    stripeFeeCents,
    marginCents: price - vatCents - stripeFeeCents - Number(C),
  };
}
