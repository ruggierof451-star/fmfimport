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
  /** Spedizione fissa per i prodotti su ordinazione (importazione, non in magazzino):
   * viaggiano separati dal resto, come una spedizione a parte. Sopra i 30 000 ct (€300)
   * di soli prodotti import la spedizione import diventa gratuita. */
  importShippingFeeCents: number;
}

export interface CartLineInput {
  unitPriceCents: number;
  quantity: number;
  /** true per i prodotti "su ordinazione" (Product.onOrder): spediscono a parte, a
   * tariffa fissa, indipendentemente dal subtotale dell'ordine. */
  isImport?: boolean;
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
  totalCents: number;
  freeShippingRemainderCents: number;
  qualifiesForFreeShipping: boolean;
  /** true se nel carrello c'è almeno un prodotto su ordinazione (importazione): la
   * spedizione include la quota fissa dedicata, mostrata separatamente se utile. */
  hasImportShipment: boolean;
  importShippingCents: number;
  /** Subtotale dei soli prodotti su ordinazione (per la barra di progresso verso €300). */
  importSubtotalCents: number;
  /** true se la spedizione import è gratuita (subtotale prodotti su ordinazione ≥ €300). */
  importShippingFree: boolean;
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

  const normalLines = lines.filter((l) => !l.isImport);
  const importLines = lines.filter((l) => l.isImport);
  const normalSubtotalCents = normalLines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0);
  const hasNormalShipment = normalLines.length > 0;
  const hasImportShipment = importLines.length > 0;
  const importSubtotalCents = importLines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0);

  const qualifiesForFreeShipping = hasNormalShipment && normalSubtotalCents >= shipping.freeShippingThresholdCents;
  const normalShippingCents = !hasNormalShipment ? 0 : qualifiesForFreeShipping ? 0 : shipping.standardShippingFeeCents;
  // Spedizione import gratuita sopra €300 di soli prodotti su ordinazione.
  const importShippingFree = importSubtotalCents >= 30000;
  const importShippingCents = !hasImportShipment ? 0 : importShippingFree ? 0 : shipping.importShippingFeeCents;
  const shippingCents = normalShippingCents + importShippingCents;

  return {
    lines: lineResults,
    subtotalCents,
    discountCents,
    shippingCents,
    totalCents: subtotalCents - discountCents + shippingCents,
    freeShippingRemainderCents: Math.max(0, shipping.freeShippingThresholdCents - normalSubtotalCents),
    qualifiesForFreeShipping,
    hasImportShipment,
    importShippingCents,
    importSubtotalCents,
    importShippingFree,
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
  }) + " €";
}
