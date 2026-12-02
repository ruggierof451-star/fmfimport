import { prisma } from "@/lib/prisma";
import type { Order, OrderItem } from "@/generated/prisma";
import { provinceAbbreviation } from "@/lib/italian-provinces";

/**
 * Integrazione con le API REST BRT (corriere) per la generazione delle etichette di
 * spedizione. Documentazione BRT: Shipment CREATE/CONFIRM/DELETE, account in modalità
 * "Conferma Esplicita" — ogni spedizione va quindi creata (CREATE) e poi, non prima di 5
 * minuti, confermata (CONFIRM) perché arrivi davvero alla filiale; finché non è confermata
 * può ancora essere cancellata (DELETE) e rigenerata (per correggere un errore).
 *
 * Copre solo la consegna standard a domicilio (nessun PUDO/locker per ora).
 */

const BRT_ENDPOINT = process.env.BRT_ENDPOINT || "https://api.brt.it";
const CONFIRM_DELAY_MS = 5 * 60 * 1000; // la CONFIRM è accettata solo 5 minuti dopo la CREATE

/** Peso stimato (grammi) per un articolo senza peso impostato: approssimazione finché
 * l'admin non compila il peso reale sulla scheda prodotto. */
const DEFAULT_ITEM_WEIGHT_GRAMS = 300;
/** Peso stimato per una variante (es. "busta singola"): le varianti non hanno un campo
 * peso proprio, quindi si usa una stima più leggera del prodotto principale. */
const DEFAULT_VARIANT_WEIGHT_GRAMS = 60;

function brtConfig() {
  const userId = process.env.BRT_USER_ID?.trim();
  const password = process.env.BRT_PASSWORD?.trim();
  const departureDepot = Number(process.env.BRT_DEPARTURE_DEPOT?.trim());
  const senderCustomerCode = Number((process.env.BRT_SENDER_CUSTOMER_CODE || userId)?.trim());
  if (!userId || !password || !Number.isFinite(departureDepot) || !Number.isFinite(senderCustomerCode)) return null;
  return {
    userId,
    password,
    departureDepot,
    senderCustomerCode,
    network: process.env.BRT_NETWORK ?? " ",
    pricingConditionCode: process.env.BRT_PRICING_CONDITION_CODE || undefined,
  };
}

export function isBrtConfigured(): boolean {
  return brtConfig() !== null;
}

export class BrtError extends Error {
  constructor(message: string, public code?: number) {
    super(message);
    this.name = "BrtError";
  }
}

interface BrtExecutionMessage {
  code: number;
  severity: "INFO" | "WARNING" | "ERROR" | string;
  codeDesc?: string;
  message?: string;
}

async function callBrt<T>(path: string, method: "POST" | "PUT", body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BRT_ENDPOINT}${path}`, {
      method,
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(body),
      // Senza un limite esplicito, una chiamata che BRT non risponde mai lascerebbe la
      // richiesta admin appesa fino al timeout della piattaforma (messaggio poco chiaro).
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    // Errore di rete/DNS/timeout: non è una risposta di BRT, ma va comunque mostrato
    // all'admin invece di sparire dietro un messaggio generico.
    const detail = err instanceof Error ? err.message : String(err);
    throw new BrtError(`Impossibile raggiungere BRT (${detail}).`);
  }
  const rawText = await res.text();
  let json: T | null = null;
  try {
    json = JSON.parse(rawText) as T;
  } catch {
    json = null;
  }
  if (!res.ok || !json) {
    const snippet = rawText.slice(0, 200);
    throw new BrtError(`BRT ha risposto con errore HTTP ${res.status}${snippet ? `: ${snippet}` : "."}`);
  }
  return json;
}

function checkExecutionMessage(msg: BrtExecutionMessage | undefined, fallback: string) {
  if (!msg) throw new BrtError(fallback);
  if (msg.code < 0) throw new BrtError(msg.message || msg.codeDesc || fallback, msg.code);
}

/** Riferimento alfanumerico BRT per un ordine: deriva dal numero ordine (tolti i trattini),
 * entro il limite di 15 caratteri richiesto da BRT. */
export function brtAlphanumericRefFor(orderNumber: string): string {
  return orderNumber.replace(/[^A-Za-z0-9]/g, "").slice(-15);
}

type OrderWithItems = Order & { items: OrderItem[] };

/** Peso totale del collo (kg), calcolato dagli articoli dell'ordine; usa una stima quando il
 * prodotto non ha ancora un peso impostato. Minimo 0,1 kg richiesto da BRT. */
async function computeWeightKg(items: OrderItem[]): Promise<number> {
  const productIds = [...new Set(items.filter((i) => !i.variantId).map((i) => i.productId).filter((x): x is string => !!x))];
  const products = productIds.length
    ? await prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, weightGrams: true } })
    : [];
  const weightById = new Map(products.map((p) => [p.id, p.weightGrams]));

  let grams = 0;
  for (const item of items) {
    const unitGrams = item.variantId
      ? DEFAULT_VARIANT_WEIGHT_GRAMS
      : (item.productId && weightById.get(item.productId)) || DEFAULT_ITEM_WEIGHT_GRAMS;
    grams += unitGrams * item.quantity;
  }
  return Math.max(0.1, Math.round(grams) / 1000);
}

/** Taglia una stringa alla lunghezza massima che BRT accetta per quel campo: ultima rete di
 * sicurezza per ordini creati prima dei controlli lato checkout, non la validazione primaria
 * (quella vive nel modulo di checkout/account, che blocca PRIMA di arrivare a pagare). */
function truncate(value: string, maxLength: number): string {
  return value.slice(0, maxLength);
}

/** Peso massimo ragionevole per UN collo fisico: oltre non ha senso dichiararlo come un
 * unico pacco (il corriere consegna davvero un solo collo per spedizione, non supportiamo
 * ancora lo spacchettamento in più colli). Va gestito a mano in questi casi rari. */
const MAX_SINGLE_PARCEL_KG = 30;

export interface BrtLabelResult {
  parcelId: string;
  trackingByParcelId: string;
  labelPdf: Buffer;
  numericRef: number;
  alphanumericRef: string;
  weightKg: number;
  parcelNumberFrom: string | null;
  parcelNumberTo: string | null;
  serviceTypeCode: string | null;
  pricingConditionCode: string | null;
}

/**
 * Crea la spedizione su BRT (Shipment CREATE) e richiede subito l'etichetta in PDF.
 * In modalità "Conferma Esplicita" la spedizione non è ancora visibile alla filiale: va
 * confermata con confirmBrtShipment non prima di 5 minuti.
 */
export async function createBrtShipment(order: OrderWithItems): Promise<BrtLabelResult> {
  const cfg = brtConfig();
  if (!cfg) throw new BrtError("Credenziali BRT non configurate (variabili d'ambiente mancanti).");

  const weightKG = await computeWeightKg(order.items);
  if (weightKG > MAX_SINGLE_PARCEL_KG) {
    throw new BrtError(
      `Il collo pesa ${weightKG} kg, oltre il limite di ${MAX_SINGLE_PARCEL_KG} kg per una singola spedizione: va gestito a mano con BRT (più colli), non è ancora supportato qui.`
    );
  }
  // In secondi, non millisecondi: il campo nel database è un intero a 32 bit (max
  // ~2,1 miliardi) e Date.now() in millisecondi lo supera già oggi.
  const numericRef = Math.floor(Date.now() / 1000);
  const alphanumericRef = brtAlphanumericRefFor(order.orderNumber);
  // Gli ordini di clienti loggati non salvano guestEmail (solo quelli da ospite): senza
  // questo recupero, BRT non manderebbe l'alert di consegna alla maggioranza dei clienti.
  const customerEmail =
    order.guestEmail ?? (order.userId ? (await prisma.user.findUnique({ where: { id: order.userId }, select: { email: true } }))?.email : null) ?? undefined;

  // Consegna a un punto di ritiro BRT (PUDO/locker) invece che a domicilio: richiede il
  // codice servizio "Direct to Shop" e, sempre secondo BRT, almeno email o cellulare del
  // destinatario per gli alert (qui sempre l'email: la si raccoglie sempre al checkout).
  if (order.pudoId && !customerEmail) {
    throw new BrtError("Spedizione a un punto di ritiro ma senza email del cliente: impossibile attivare gli alert richiesti da BRT.");
  }
  // Il codice tariffa PUDO (per voi "311", solo sull'account di produzione: sul test dà
  // errore perché non assegnato lì) va impostato con BRT_PUDO_PRICING_CODE, mai dato per
  // scontato — altrimenti ogni spedizione a un punto di ritiro fallirebbe sui test.
  const pricingConditionCode = order.pudoId ? process.env.BRT_PUDO_PRICING_CODE || null : cfg.pricingConditionCode || null;

  const body = {
    account: { userID: cfg.userId, password: cfg.password },
    createData: {
      network: cfg.network,
      departureDepot: cfg.departureDepot,
      senderCustomerCode: cfg.senderCustomerCode,
      deliveryFreightTypeCode: "DAP",
      consigneeCompanyName: truncate(order.shipName, 70),
      consigneeAddress: truncate(order.shipStreet, 35),
      consigneeZIPCode: truncate(order.shipPostal, 9),
      consigneeCity: truncate(order.shipCity, 35),
      consigneeProvinceAbbreviation: provinceAbbreviation(order.shipProvince),
      consigneeCountryAbbreviationISOAlpha2: order.shipCountry || "IT",
      consigneeContactName: truncate(order.shipName, 35),
      consigneeTelephone: truncate(order.shipPhone || "", 16),
      consigneeEMail: truncate(customerEmail || "", 70),
      consigneeMobilePhoneNumber: "",
      isAlertRequired: order.pudoId ? "1" : customerEmail ? "1" : "0",
      ...(order.pudoId ? { pudoId: order.pudoId, brtServiceCode: "B11" } : {}),
      ...(pricingConditionCode ? { pricingConditionCode } : {}),
      serviceType: "",
      numericSenderReference: numericRef,
      alphanumericSenderReference: alphanumericRef,
      numberOfParcels: 1,
      weightKG,
      isCODMandatory: "0",
    },
    isLabelRequired: 1,
    labelParameters: {
      outputType: "PDF",
      offsetX: 0,
      offsetY: 0,
      isBorderRequired: "1",
      isLogoRequired: "1",
      isBarcodeControlRowRequired: "0",
    },
  };

  const json = await callBrt<{
    createResponse?: {
      executionMessage?: BrtExecutionMessage;
      labels?: { label?: BrtLabel[] } | BrtLabel[];
      parcelNumberFrom?: string;
      parcelNumberTo?: string;
      serviceType?: string;
    };
  }>("/rest/v1/shipments/shipment", "POST", body);

  const createResponse = json.createResponse;
  checkExecutionMessage(createResponse?.executionMessage, "BRT non ha restituito un esito per la spedizione.");

  const labelsRaw = createResponse?.labels;
  const labels: BrtLabel[] = Array.isArray(labelsRaw) ? labelsRaw : labelsRaw?.label ?? [];
  const label = labels[0];
  if (!label?.stream) throw new BrtError("BRT non ha restituito l'etichetta nella risposta.");

  return {
    parcelId: label.parcelID,
    trackingByParcelId: label.trackingByParcelID,
    labelPdf: Buffer.from(label.stream, "base64"),
    numericRef,
    alphanumericRef,
    weightKg: weightKG,
    parcelNumberFrom: createResponse?.parcelNumberFrom || null,
    parcelNumberTo: createResponse?.parcelNumberTo || null,
    serviceTypeCode: createResponse?.serviceType || null,
    pricingConditionCode,
  };
}

interface BrtLabel {
  parcelID: string;
  trackingByParcelID: string;
  stream: string;
}

/** Conferma una spedizione creata in precedenza, rendendola visibile alla filiale BRT. */
export async function confirmBrtShipment(order: Pick<Order, "brtNumericRef" | "brtAlphanumericRef">): Promise<void> {
  const cfg = brtConfig();
  if (!cfg) throw new BrtError("Credenziali BRT non configurate.");
  if (!order.brtNumericRef || !order.brtAlphanumericRef) throw new BrtError("Spedizione BRT non ancora creata per questo ordine.");

  const json = await callBrt<{ confirmResponse?: { executionMessage?: BrtExecutionMessage } }>("/rest/v1/shipments/shipment", "PUT", {
    account: { userID: cfg.userId, password: cfg.password },
    confirmData: {
      senderCustomerCode: cfg.senderCustomerCode,
      numericSenderReference: order.brtNumericRef,
      alphanumericSenderReference: order.brtAlphanumericRef,
    },
  });
  checkExecutionMessage(json.confirmResponse?.executionMessage, "BRT non ha restituito un esito per la conferma.");
}

/** Cancella una spedizione creata ma non ancora confermata (per correggerla e rigenerarla). */
export async function deleteBrtShipment(order: Pick<Order, "brtNumericRef" | "brtAlphanumericRef">): Promise<void> {
  const cfg = brtConfig();
  if (!cfg) throw new BrtError("Credenziali BRT non configurate.");
  if (!order.brtNumericRef || !order.brtAlphanumericRef) throw new BrtError("Spedizione BRT non ancora creata per questo ordine.");

  const json = await callBrt<{ deleteResponse?: { executionMessage?: BrtExecutionMessage } }>("/rest/v1/shipments/delete", "PUT", {
    account: { userID: cfg.userId, password: cfg.password },
    deleteData: {
      senderCustomerCode: cfg.senderCustomerCode,
      numericSenderReference: order.brtNumericRef,
      alphanumericSenderReference: order.brtAlphanumericRef,
    },
  });
  checkExecutionMessage(json.deleteResponse?.executionMessage, "BRT non ha restituito un esito per la cancellazione.");
}

/** true se sono passati almeno 5 minuti dalla creazione: solo allora BRT accetta sia la
 * CONFIRM sia la DELETE (prima risponde "in elaborazione, riprova"). */
export function canActOnBrtShipment(brtCreatedAt: Date | null): boolean {
  return !!brtCreatedAt && Date.now() - brtCreatedAt.getTime() >= CONFIRM_DELAY_MS;
}
