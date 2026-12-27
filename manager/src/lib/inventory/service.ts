import { tbl } from "@/lib/db-schema";
import { Prisma } from "@/generated/prisma";
import type { InvMovementType } from "@/generated/prisma";
import { estimateCosts, loadSettings } from "@/lib/inventory/settings";
import { prisma } from "@/lib/prisma";
import { lotShareCost } from "@/lib/inventory/money";

/**
 * ═══ Servizio di magazzino: UNICO componente autorizzato a registrare movimenti ═══
 *
 * Ogni comando: transazione Postgres + riga di saldo bloccata (FOR UPDATE) + chiave di
 * idempotenza (stesso comando ripetuto = stesso esito, una sola variazione). Le rettifiche
 * sono nuovi movimenti, mai riscritture. Nessuna chiamata esterna dentro la transazione:
 * gli aggiornamenti ai canali vanno nella coda `InvOutbox` e partono dopo il commit.
 */

export type Tx = Prisma.TransactionClient;

/** Duck-typing: con i bundler `instanceof` sulle classi di errore Prisma può fallire (copie diverse del modulo). */
export function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

export class InvError extends Error {
  constructor(public code: "INSUFFICIENT" | "INVALID" | "NOT_FOUND" | "CONFLICT", message: string) {
    super(message);
    this.name = "InvError";
  }
}

export const DEFAULT_LOCATION_CODE = "BANCO";

function assertQty(n: number, what = "Quantità") {
  if (!Number.isInteger(n) || n <= 0) throw new InvError("INVALID", `${what} non valida: serve un intero maggiore di zero.`);
}

export function availableOf(b: { onHand: number; reserved: number; blocked: number }): number {
  return b.onHand - b.reserved - b.blocked;
}

// ── Infrastruttura ──────────────────────────────────────────────────────────

/** Esegue un comando una sola volta per chiave. Una ripetizione restituisce l'esito salvato. */
export async function runCommand<T extends object>(key: string, type: string, fn: (tx: Tx, touched: Set<string>) => Promise<T>): Promise<T & { replayed?: boolean }> {
  try {
    return (await prisma.$transaction(
      async (tx) => {
        await tx.invCommand.create({ data: { key, type } });
        const touched = new Set<string>();
        const result = await fn(tx, touched);
        await tx.invCommand.update({ where: { key }, data: { result: result as unknown as Prisma.InputJsonValue } });
        await afterCommit(tx, touched);
        return result;
      },
      { timeout: 20000, maxWait: 10000 },
    )) as T & { replayed?: boolean };
  } catch (e) {
    if (isUniqueViolation(e)) {
      const existing = await prisma.invCommand.findUnique({ where: { key } });
      if (existing) return { ...((existing.result as object) ?? {}), replayed: true } as T & { replayed?: boolean };
    }
    throw e;
  }
}

async function lockBalances(tx: Tx, skuIds: string[]): Promise<Map<string, { onHand: number; reserved: number; blocked: number }>> {
  const ids = [...new Set(skuIds)].sort();
  if (!ids.length) return new Map();
  for (const skuId of ids) {
    const sku = await tx.invSku.findUnique({ where: { id: skuId }, select: { id: true } });
    if (!sku) throw new InvError("NOT_FOUND", "Prodotto di magazzino inesistente.");
  }
  await tx.invBalance.createMany({ data: ids.map((skuId) => ({ skuId })), skipDuplicates: true });
  const rows = await tx.$queryRaw<{ skuId: string; onHand: number; reserved: number; blocked: number }[]>(
    Prisma.sql`SELECT "skuId","onHand","reserved","blocked" FROM ${tbl("InvBalance")} WHERE "skuId" IN (${Prisma.join(ids)}) ORDER BY "skuId" FOR UPDATE`,
  );
  return new Map(rows.map((r) => [r.skuId, { onHand: r.onHand, reserved: r.reserved, blocked: r.blocked }]));
}

interface MoveInput {
  type: InvMovementType;
  skuId: string;
  actor: string;
  dOnHand?: number;
  dReserved?: number;
  dBlocked?: number;
  quantity: number;
  locationId?: string | null;
  lotId?: string | null;
  channel?: string | null;
  reason?: string | null;
  costCents?: number | null;
  revenueCents?: number | null;
  orderRef?: string | null;
  lineRef?: string | null;
  reservationId?: string | null;
  groupId?: string | null;
  reversesId?: string | null;
  key?: string | null;
}

/** Applica un movimento al saldo già bloccato e lo scrive nel registro. */
async function move(tx: Tx, balances: Map<string, { onHand: number; reserved: number; blocked: number }>, touched: Set<string>, m: MoveInput) {
  const b = balances.get(m.skuId)!;
  const next = { onHand: b.onHand + (m.dOnHand ?? 0), reserved: b.reserved + (m.dReserved ?? 0), blocked: b.blocked + (m.dBlocked ?? 0) };
  if (next.onHand < 0 || next.reserved < 0 || next.blocked < 0 || next.reserved + next.blocked > next.onHand) {
    throw new InvError("INSUFFICIENT", "Quantità non disponibile: l'operazione renderebbe incoerenti i saldi.");
  }
  await tx.invBalance.update({ where: { skuId: m.skuId }, data: { ...next, version: { increment: 1 } } });
  balances.set(m.skuId, next);
  touched.add(m.skuId);
  return tx.invMovement.create({
    data: {
      type: m.type,
      skuId: m.skuId,
      actor: m.actor,
      deltaOnHand: m.dOnHand ?? 0,
      deltaReserved: m.dReserved ?? 0,
      deltaBlocked: m.dBlocked ?? 0,
      onHandAfter: next.onHand,
      reservedAfter: next.reserved,
      blockedAfter: next.blocked,
      quantity: m.quantity,
      locationId: m.locationId ?? null,
      lotId: m.lotId ?? null,
      channel: m.channel ?? null,
      reason: m.reason ?? null,
      costCents: m.costCents ?? null,
      revenueCents: m.revenueCents ?? null,
      orderRef: m.orderRef ?? null,
      lineRef: m.lineRef ?? null,
      reservationId: m.reservationId ?? null,
      groupId: m.groupId ?? null,
      reversesId: m.reversesId ?? null,
      idempotencyKey: m.key ?? null,
    },
  });
}

export async function ensureLocation(tx: Tx | typeof prisma, code = DEFAULT_LOCATION_CODE, name = "Banco") {
  return tx.invLocation.upsert({ where: { code }, create: { code, name }, update: {} });
}

async function addLocationQty(tx: Tx, skuId: string, locationId: string, delta: number) {
  await tx.invStock.upsert({
    where: { skuId_locationId: { skuId, locationId } },
    create: { skuId, locationId, qty: Math.max(delta, 0) },
    update: { qty: { increment: delta } },
  });
  // il vincolo CHECK qty >= 0 respinge un prelievo da un'ubicazione che non ha abbastanza pezzi
}

/** Preleva dal fisico: dall'ubicazione indicata, altrimenti dalle ubicazioni con più pezzi. */
async function takeFromLocations(tx: Tx, skuId: string, qty: number, preferred?: string | null): Promise<string> {
  const stocks = await tx.invStock.findMany({ where: { skuId, qty: { gt: 0 } }, orderBy: { qty: "desc" } });
  const pick = preferred ? stocks.find((s) => s.locationId === preferred) : stocks[0];
  if (pick && pick.qty >= qty) {
    await addLocationQty(tx, skuId, pick.locationId, -qty);
    return pick.locationId;
  }
  // distribuisce su più ubicazioni
  let left = qty;
  const first = stocks[0]?.locationId ?? "";
  for (const s of stocks) {
    if (left === 0) break;
    const take = Math.min(left, s.qty);
    await addLocationQty(tx, skuId, s.locationId, -take);
    left -= take;
  }
  if (left > 0) throw new InvError("INSUFFICIENT", "Le ubicazioni non contengono abbastanza pezzi.");
  return first;
}

interface LotPart {
  lotId: string;
  qty: number;
  costCents: number | null; // null = ignoto
  lotCode: string | null;
}

/** Consuma lotti in ordine FIFO (o dal lotto indicato) e restituisce il costo storico attribuito. */
async function consumeLots(tx: Tx, skuId: string, qty: number, preferredLotId?: string | null): Promise<{ parts: LotPart[]; costCents: number | null }> {
  const lots = await tx.$queryRaw<{ id: string; code: string | null; receivedQty: number; consumedQty: number; totalCostCents: number | null }[]>(
    Prisma.sql`SELECT "id","code","receivedQty","consumedQty","totalCostCents" FROM ${tbl("InvLot")}
      WHERE "skuId" = ${skuId} AND "consumedQty" < "receivedQty"
      ORDER BY ${preferredLotId ? Prisma.sql`("id" = ${preferredLotId}) DESC,` : Prisma.empty} "createdAt" ASC, "id" ASC FOR UPDATE`,
  );
  const parts: LotPart[] = [];
  let left = qty;
  for (const lot of lots) {
    if (left === 0) break;
    const k = Math.min(left, lot.receivedQty - lot.consumedQty);
    const cost = lot.totalCostCents == null ? null : lotShareCost(lot.totalCostCents, lot.receivedQty, lot.consumedQty, k);
    await tx.invLot.update({ where: { id: lot.id }, data: { consumedQty: { increment: k } } });
    parts.push({ lotId: lot.id, qty: k, costCents: cost, lotCode: lot.code });
    left -= k;
  }
  if (left > 0) {
    // Fisico senza lotto (es. carico storico non tracciato): costo ignoto, nessun lotto da consumare.
    parts.push({ lotId: "", qty: left, costCents: null, lotCode: null });
  }
  const known = parts.every((p) => p.costCents != null);
  return { parts, costCents: known ? parts.reduce((s, p) => s + (p.costCents ?? 0), 0) : null };
}

// ── Anagrafica ──────────────────────────────────────────────────────────────

function newQrToken(): string {
  // 16 byte casuali in base64url: opaco, non indovinabile, nessun dato dentro.
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");
}

export interface SkuInput {
  code: string;
  name: string;
  kind: "BOX" | "PACK" | "SINGLE" | "OTHER";
  game: string;
  setName?: string;
  language?: string;
  format?: string;
  edition?: string;
  condition?: string;
  productId?: string | null;
  lowStockAt?: number;
  safetyThreshold?: number;
  gradingCompany?: string;
  certNumber?: string;
  grade?: string;
  cardNumber?: string;
}

const CODE_PREFIX: Record<string, string> = { BOX: "BOX", PACK: "BST", SINGLE: "CAR", OTHER: "ALT" };

/** Codice interno progressivo per tipo (BOX-0001, BST-0001, CAR-0001…). Il contatore è atomico: due creazioni simultanee non ottengono lo stesso numero; salta i codici già occupati (es. importati a mano). */
export async function nextSkuCode(kind: string): Promise<string> {
  const prefix = CODE_PREFIX[kind] ?? "ALT";
  for (let i = 0; i < 50; i++) {
    const c = await prisma.invCounter.upsert({ where: { key: prefix }, create: { key: prefix, value: 1 }, update: { value: { increment: 1 } } });
    const code = `${prefix}-${String(c.value).padStart(4, "0")}`;
    if (!(await prisma.invSku.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw new InvError("CONFLICT", "Impossibile generare un codice libero.");
}

export async function createSku(raw: Omit<SkuInput, "code"> & { code?: string }) {
  const input = { ...raw, code: raw.code?.trim() ? raw.code : await nextSkuCode(raw.kind) } as SkuInput;
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{1,40}$/.test(code)) throw new InvError("INVALID", "Codice interno non valido (lettere, numeri e trattini).");
  const existing = await prisma.invSku.findUnique({ where: { code } });
  if (existing) throw new InvError("CONFLICT", `Esiste già una scheda con codice ${code}.`);
  if (input.gradingCompany && input.certNumber) {
    const dup = await prisma.invSku.findFirst({ where: { gradingCompany: input.gradingCompany.toUpperCase(), certNumber: input.certNumber } });
    if (dup) throw new InvError("CONFLICT", "Certificato già registrato: una carta gradata non può essere duplicata.");
  }
  return prisma.invSku.create({
    data: {
      ...input,
      code,
      gradingCompany: input.gradingCompany?.toUpperCase(),
      qrToken: newQrToken(),
      balance: { create: {} },
    },
  });
}

/** Composizione modificabile e versionata: la nuova versione sostituisce l'attiva, lo storico resta. */
export async function setComposition(parentSkuId: string, childSkuId: string, unitsPerParent: number) {
  assertQty(unitsPerParent, "Unità per box");
  return prisma.$transaction(async (tx) => {
    const last = await tx.invComposition.findFirst({ where: { parentSkuId }, orderBy: { version: "desc" } });
    await tx.invComposition.updateMany({ where: { parentSkuId, active: true }, data: { active: false } });
    return tx.invComposition.create({ data: { parentSkuId, childSkuId, unitsPerParent, version: (last?.version ?? 0) + 1 } });
  });
}

// ── Comandi sulle quantità ─────────────────────────────────────────────────

export interface ReceiveLine {
  skuId: string;
  qty: number;
  /** Costo effettivo unitario (sconti e spese già ripartiti). Null = da completare. */
  unitCostCents: number | null;
  /** Costo totale esatto della riga (ha la precedenza su unitCostCents·qty: evita arrotondamenti con spese ripartite). */
  totalCostCents?: number | null;
  lotCode?: string;
}

/** Carico da fornitore. Chiave di idempotenza obbligatoria: lo stesso documento non si carica due volte. */
export function receiveGoods(p: { key: string; actor: string; supplierName?: string; reference?: string; note?: string; locationId?: string; lines: ReceiveLine[] }) {
  return runCommand(`receive:${p.key}`, "RECEIVE", async (tx, touched) => {
    if (!p.lines.length) throw new InvError("INVALID", "Nessuna riga da caricare.");
    p.lines.forEach((l) => assertQty(l.qty));
    const location = p.locationId ? await tx.invLocation.findUniqueOrThrow({ where: { id: p.locationId } }) : await ensureLocation(tx);
    const supplier = p.supplierName ? await tx.invSupplier.upsert({ where: { name: p.supplierName }, create: { name: p.supplierName }, update: {} }) : null;
    const balances = await lockBalances(tx, p.lines.map((l) => l.skuId));
    const receipt = await tx.invReceipt.create({ data: { supplierId: supplier?.id, reference: p.reference, note: p.note, createdBy: p.actor } });
    const groupId = receipt.id;
    let n = 0;
    for (const l of p.lines) {
      n += 1;
      await tx.invReceiptLine.create({ data: { receiptId: receipt.id, lineNo: n, skuId: l.skuId, qty: l.qty, unitCostCents: l.totalCostCents != null ? Math.round(l.totalCostCents / l.qty) : l.unitCostCents, lotCode: l.lotCode } });
      const total = l.totalCostCents !== undefined ? l.totalCostCents : l.unitCostCents == null ? null : l.unitCostCents * l.qty;
      const lot = await tx.invLot.create({ data: { skuId: l.skuId, code: l.lotCode ?? `${receipt.id.slice(-6)}-${n}`, receivedQty: l.qty, totalCostCents: total } });
      await addLocationQty(tx, l.skuId, location.id, l.qty);
      await move(tx, balances, touched, { type: "RECEIVE", skuId: l.skuId, actor: p.actor, dOnHand: l.qty, quantity: l.qty, locationId: location.id, lotId: lot.id, costCents: total, groupId, reason: p.reference ? `Documento ${p.reference}` : "Carico", key: p.key });
    }
    return { receiptId: receipt.id };
  });
}

export interface OpenBoxParams {
  key: string;
  actor: string;
  boxSkuId: string;
  qty: number;
  locationId?: string;
  /** Prenotazione "OPENING" già creata con holdForOpening: viene consumata invece di richiedere box liberi. */
  holdReservationId?: string;
  lotId?: string; // lotto box reale, se noto (altrimenti FIFO)
  /** Solo test: permette di simulare un guasto a metà. */
  _failAfterBoxOut?: boolean;
}

/** Scorporo: consuma box liberi e genera le unità nel lotto derivato, tutto in una sola transazione. */
export function openBox(p: OpenBoxParams) {
  return runCommand(`open:${p.key}`, "OPEN_BOX", async (tx, touched) => {
    assertQty(p.qty);
    const comp = await tx.invComposition.findFirst({ where: { parentSkuId: p.boxSkuId, active: true } });
    if (!comp) throw new InvError("INVALID", "Manca la composizione del box (quante bustine contiene).");
    const location = p.locationId ? await tx.invLocation.findUniqueOrThrow({ where: { id: p.locationId } }) : await ensureLocation(tx);
    const balances = await lockBalances(tx, [p.boxSkuId, comp.childSkuId]);
    const b = balances.get(p.boxSkuId)!;

    let holdQty = 0;
    if (p.holdReservationId) {
      const hold = await tx.invReservation.findUnique({ where: { id: p.holdReservationId } });
      if (!hold || hold.skuId !== p.boxSkuId || hold.channel !== "OPENING" || hold.status !== "OPEN") throw new InvError("CONFLICT", "L'accantonamento per l'apertura non è più valido.");
      holdQty = hold.qty - hold.qtyFulfilled - hold.qtyReleased;
      if (holdQty < p.qty) throw new InvError("INSUFFICIENT", "L'accantonamento copre meno box di quelli richiesti.");
    } else if (availableOf(b) < p.qty) {
      throw new InvError("INSUFFICIENT", `Box liberi insufficienti: disponibili ${availableOf(b)}, richiesti ${p.qty}.`);
    }

    const groupId = `open:${p.key}`;
    const { parts } = await consumeLots(tx, p.boxSkuId, p.qty, p.lotId);
    await takeFromLocations(tx, p.boxSkuId, p.qty, location.id).catch(() => takeFromLocations(tx, p.boxSkuId, p.qty));
    await move(tx, balances, touched, {
      type: "OPEN_OUT", skuId: p.boxSkuId, actor: p.actor, dOnHand: -p.qty, dReserved: p.holdReservationId ? -p.qty : 0, quantity: p.qty,
      locationId: location.id, lotId: parts[0]?.lotId || null, costCents: parts.every((x) => x.costCents != null) ? parts.reduce((s, x) => s + (x.costCents ?? 0), 0) : null,
      reason: "Scorporo box", groupId, reservationId: p.holdReservationId, key: p.key,
    });
    if (p.holdReservationId) {
      await tx.invReservation.update({ where: { id: p.holdReservationId }, data: { qtyFulfilled: { increment: p.qty }, status: holdQty === p.qty ? "FULFILLED" : "OPEN" } });
    }
    if (p._failAfterBoxOut) throw new Error("Guasto simulato a metà dell'apertura");

    let generated = 0;
    for (const part of parts) {
      const units = part.qty * comp.unitsPerParent;
      const sourceLot = part.lotId ? await tx.invLot.findUnique({ where: { id: part.lotId } }) : null;
      const lot = await tx.invLot.create({
        data: { skuId: comp.childSkuId, code: sourceLot?.code ? `${sourceLot.code}/aperto` : null, receivedQty: units, totalCostCents: part.costCents, parentLotId: part.lotId || null, originFifo: !p.lotId },
      });
      await addLocationQty(tx, comp.childSkuId, location.id, units);
      await move(tx, balances, touched, { type: "OPEN_IN", skuId: comp.childSkuId, actor: p.actor, dOnHand: units, quantity: units, locationId: location.id, lotId: lot.id, costCents: part.costCents, reason: "Unità da scorporo", groupId, key: p.key });
      generated += units;
    }
    return { generated, boxes: p.qty, groupId };
  });
}

/** Accantona un box per lo scorporo (riduce la disponibilità prima di aprirlo). */
export function holdForOpening(p: { key: string; actor: string; boxSkuId: string; qty: number }) {
  return reserveStock({ key: p.key, actor: p.actor, skuId: p.boxSkuId, qty: p.qty, channel: "OPENING", orderRef: `hold-${p.key}`, lineRef: "", local: true });
}

export interface ReserveParams {
  key?: string;
  actor: string;
  skuId: string;
  qty: number;
  channel: string;
  orderRef: string;
  lineRef?: string;
  /** true = operazione locale (rifiuta se insufficiente); false = ordine esterno già accettato (crea eccezione). */
  local?: boolean;
  note?: string;
  title?: string;
  /** Incasso della riga (centesimi), se noto. Mai dedotto dal listino. */
  revenueCents?: number | null;
}

/** Riserva quantità per una riga d'ordine: una sola volta per (canale, ordine, riga). */

// ───────────────────────── Vendite collegate al numero d'ordine ─────────────────────────
const INTERNAL_CHANNELS = new Set(["OPENING", "LIVE"]); // riserve interne: non sono vendite

/** Numero d'ordine progressivo per vendite senza canale esterno (DIR-000001, MAN-000001). Atomico dentro la transazione. */
async function nextOrderNumber(tx: Tx, prefix: string): Promise<string> {
  const c = await tx.invCounter.upsert({ where: { key: `ORD-${prefix}` }, create: { key: `ORD-${prefix}`, value: 1 }, update: { value: { increment: 1 } } });
  return `${prefix}-${String(c.value).padStart(6, "0")}`;
}

/** Ogni prenotazione esterna/manuale ha la sua riga di vendita, agganciata al numero d'ordine. Non sovrascrive mai un dato già noto. */
async function ensureSaleLine(tx: Tx, p: { channel: string; orderRef: string; lineRef: string; qty: number; skuId: string; title?: string | null; revenueCents?: number | null }) {
  if (INTERNAL_CHANNELS.has(p.channel)) return;
  const where = { channel_orderRef_lineRef: { channel: p.channel, orderRef: p.orderRef, lineRef: p.lineRef } };
  const cur = await tx.saleLine.findUnique({ where });
  if (!cur) { await tx.saleLine.create({ data: { channel: p.channel, orderRef: p.orderRef, lineRef: p.lineRef, qty: p.qty, skuId: p.skuId, title: p.title ?? undefined, revenueCents: p.revenueCents ?? undefined } }); return; }
  await tx.saleLine.update({ where: { id: cur.id }, data: { skuId: cur.skuId ?? p.skuId, ...(cur.revenueCents == null && p.revenueCents != null ? { revenueCents: p.revenueCents } : {}), ...(!cur.title && p.title ? { title: p.title } : {}) } });
}

/** Compila (come stima) commissioni, spedizione e imballo standard dove il canale non ha ancora dato i dati reali. Non sovrascrive mai un dato inserito. */
async function applyDefaultCosts(tx: Tx, channel: string, orderRef: string, lineRef: string) {
  const sale = await tx.saleLine.findUnique({ where: { channel_orderRef_lineRef: { channel, orderRef, lineRef } } });
  if (!sale) return;
  const est = estimateCosts(await loadSettings(tx as never), sale.channel, sale.revenueCents);
  if (!est) return;
  const data: Record<string, number | boolean> = {};
  if (sale.feesCents === 0 && est.fees != null && est.fees > 0) data.feesCents = est.fees;
  if (sale.shippingCostCents === 0 && est.shipping) data.shippingCostCents = est.shipping;
  if (sale.packagingCents === 0 && est.packaging) data.packagingCents = est.packaging;
  if (Object.keys(data).length) await tx.saleLine.update({ where: { id: sale.id }, data: { ...data, costsEstimated: true } });
}

/** Stato della riga dedotto da prenotazione e resi (unica regola): OPEN · FULFILLED · CANCELLED · PARTIAL_RETURN · RETURNED. */
async function recalcSale(tx: Tx, channel: string, orderRef: string, lineRef: string) {
  const sale = await tx.saleLine.findUnique({ where: { channel_orderRef_lineRef: { channel, orderRef, lineRef } } });
  if (!sale) return;
  if (sale.status === "CANCELLED" && sale.returnedQty > 0) return; // venduta e poi annullata (pagamento non riuscito): resta «Annullata»
  const r = await tx.invReservation.findUnique({ where: { channel_orderRef_lineRef: { channel, orderRef, lineRef } } });
  const fulfilled = r ? r.qtyFulfilled : sale.fulfilledAt ? sale.qty : 0;
  let status: string;
  if (fulfilled === 0) status = r && r.qtyReleased >= r.qty ? "CANCELLED" : "OPEN";
  else if (sale.returnedQty >= fulfilled) status = "RETURNED";
  else if (sale.returnedQty > 0) status = "PARTIAL_RETURN";
  else status = "FULFILLED";
  if (status !== sale.status) await tx.saleLine.update({ where: { id: sale.id }, data: { status } });
}

/**
 * Reso (anche parziale, anche dopo giorni) di una riga venduta: storna ricavo e costo, rimette in magazzino secondo l'esito
 * (rientra / quarantena / scarto), aggiorna la disponibilità sui canali. La vendita originale resta nello storico.
 */
export function returnSale(p: { key: string; actor: string; saleLineId: string; qty: number; disposition: "RESTOCK" | "QUARANTINE" | "DISCARD"; refundCents?: number | null; feesRefundedCents?: number; reason?: string }) {
  return runCommand(`return-sale:${p.key}`, "RETURN_SALE", async (tx, touched) => {
    assertQty(p.qty);
    const s0 = await tx.saleLine.findUnique({ where: { id: p.saleLineId } });
    if (!s0) throw new InvError("NOT_FOUND", "Vendita inesistente.");
    if (!s0.skuId) throw new InvError("INVALID", "La riga non è ancora associata a un articolo: associala prima.");
    const balances = await lockBalances(tx, [s0.skuId]);
    const s = await tx.saleLine.findUniqueOrThrow({ where: { id: p.saleLineId } });
    const r = await tx.invReservation.findUnique({ where: { channel_orderRef_lineRef: { channel: s.channel, orderRef: s.orderRef, lineRef: s.lineRef } } });
    const fulfilled = r ? r.qtyFulfilled : s.fulfilledAt ? s.qty : 0;
    if (fulfilled === 0) throw new InvError("INVALID", "La merce di questa riga non è ancora uscita: usa «Annulla ordine» invece del reso.");
    const returnable = fulfilled - s.returnedQty;
    if (p.qty > returnable) throw new InvError("INVALID", `Si possono rendere al massimo ${returnable} pezzi (venduti ${fulfilled}, già resi ${s.returnedQty}).`);
    // quote cumulative: la somma dei resi parziali coincide sempre con il totale, senza errori di arrotondamento
    const share = (total: number) => Math.round((total * (s.returnedQty + p.qty)) / fulfilled) - Math.round((total * s.returnedQty) / fulfilled);
    const costReturned = s.costCents != null ? share(s.costCents) : null;
    const refund = p.refundCents ?? (s.revenueCents != null ? share(s.revenueCents) : 0);
    const feesBack = p.feesRefundedCents ?? 0;
    if (refund < 0 || feesBack < 0) throw new InvError("INVALID", "Importi non validi.");
    if (s.revenueCents != null && s.refundCents + refund > s.revenueCents) throw new InvError("INVALID", "Il rimborso supera l'importo incassato per questa riga.");
    const base = { type: "RETURN" as const, skuId: s.skuId!, actor: p.actor, quantity: p.qty, channel: s.channel, orderRef: s.orderRef, lineRef: s.lineRef, reservationId: r?.id, key: p.key };
    if (p.disposition === "DISCARD") {
      await move(tx, balances, touched, { ...base, costCents: costReturned, reason: p.reason ? `Reso scartato: ${p.reason}` : "Reso scartato (non rientra)" });
    } else {
      const location = await ensureLocation(tx);
      const lot = await tx.invLot.create({ data: { skuId: s.skuId!, code: "reso", receivedQty: p.qty, totalCostCents: costReturned } });
      await addLocationQty(tx, s.skuId!, location.id, p.qty);
      await move(tx, balances, touched, { ...base, dOnHand: p.qty, dBlocked: p.disposition === "QUARANTINE" ? p.qty : 0, locationId: location.id, lotId: lot.id, costCents: costReturned, reason: p.reason ? `Reso ordine ${s.orderRef}: ${p.reason}` : `Reso ordine ${s.orderRef}` });
    }
    await tx.saleLine.update({ where: { id: s.id }, data: { returnedQty: { increment: p.qty }, refundCents: { increment: refund }, feesRefundedCents: { increment: feesBack }, returnedCostCents: { increment: p.disposition === "DISCARD" ? 0 : costReturned ?? 0 }, returnedAt: new Date() } });
    await tx.saleReturn.create({ data: { saleLineId: s.id, qty: p.qty, disposition: p.disposition, refundCents: refund, feesRefundedCents: feesBack, costReturnedCents: p.disposition === "DISCARD" ? 0 : costReturned ?? 0, reason: p.reason, actor: p.actor } });
    await recalcSale(tx, s.channel, s.orderRef, s.lineRef);
    return { returned: p.qty, refundCents: refund };
  });
}

export function reserveStock(p0: ReserveParams) {
  const p = { ...p0 };
  const lineRef = p.lineRef ?? "";
  const key = p.key ?? `reserve:${p.channel}:${p.orderRef}:${lineRef}`;
  return runCommand(`reserve:${key}`, "RESERVE", async (tx, touched) => {
    assertQty(p.qty);
    if (!p.orderRef.trim()) p.orderRef = await nextOrderNumber(tx, "MAN"); // vendita al banco senza numero: ne riceve uno progressivo
    const balances = await lockBalances(tx, [p.skuId]);
    const existing = await tx.invReservation.findUnique({ where: { channel_orderRef_lineRef: { channel: p.channel, orderRef: p.orderRef, lineRef } } });
    if (existing) return { status: existing.status === "RELEASED" ? "RELEASED" : "ALREADY_RESERVED", reservationId: existing.id };
    const b = balances.get(p.skuId)!;
    if (availableOf(b) < p.qty) {
      if (p.local) throw new InvError("INSUFFICIENT", `Disponibili ${availableOf(b)}, richiesti ${p.qty}.`);
      const ex = await tx.invException.upsert({
        where: { channel_orderRef_lineRef_reason: { channel: p.channel, orderRef: p.orderRef, lineRef, reason: "Quantità non coperta" } },
        create: { channel: p.channel, orderRef: p.orderRef, lineRef, skuId: p.skuId, qty: p.qty, reason: "Quantità non coperta" },
        update: {},
      });
      return { status: "EXCEPTION", exceptionId: ex.id, available: availableOf(b) };
    }
    const res = await tx.invReservation.create({ data: { skuId: p.skuId, channel: p.channel, orderRef: p.orderRef, lineRef, qty: p.qty, note: p.note } });
    await move(tx, balances, touched, { type: "RESERVE", skuId: p.skuId, actor: p.actor, dReserved: p.qty, quantity: p.qty, channel: p.channel, orderRef: p.orderRef, lineRef, reservationId: res.id, key });
    await ensureSaleLine(tx, { channel: p.channel, orderRef: p.orderRef, lineRef, qty: p.qty, skuId: p.skuId, title: p.title, revenueCents: p.revenueCents });
    return { status: "RESERVED", reservationId: res.id, orderRef: p.orderRef };
  });
}

/** Libera (in tutto o in parte) la parte ancora aperta di una prenotazione. Idempotente sul totale. */
export function releaseReservation(p: { key: string; actor: string; reservationId: string; qty?: number; reason?: string }) {
  return runCommand(`release:${p.key}`, "RELEASE", async (tx, touched) => {
    const r0 = await tx.invReservation.findUnique({ where: { id: p.reservationId } });
    if (!r0) throw new InvError("NOT_FOUND", "Prenotazione inesistente.");
    const balances = await lockBalances(tx, [r0.skuId]);
    const r = await tx.invReservation.findUniqueOrThrow({ where: { id: p.reservationId } });
    const open = r.qty - r.qtyFulfilled - r.qtyReleased;
    const q = Math.min(p.qty ?? open, open);
    if (q <= 0) return { released: 0 };
    await move(tx, balances, touched, { type: "RELEASE", skuId: r.skuId, actor: p.actor, dReserved: -q, quantity: q, channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef, reservationId: r.id, reason: p.reason ?? "Prenotazione liberata", key: p.key });
    const releasedTotal = r.qtyReleased + q;
    await tx.invReservation.update({ where: { id: r.id }, data: { qtyReleased: releasedTotal, status: releasedTotal + r.qtyFulfilled >= r.qty ? (r.qtyFulfilled > 0 ? "FULFILLED" : "RELEASED") : "OPEN" } });
    await recalcSale(tx, r.channel, r.orderRef, r.lineRef);
    return { released: q };
  });
}

/** Uscita fisica per una prenotazione: scala insieme fisico e riservato, con il costo di lotto. Una sola volta per chiave. */
export function fulfillReservation(p: { key: string; actor: string; reservationId: string; qty?: number; lotId?: string; locationId?: string; revenueCents?: number | null }) {
  return runCommand(`fulfill:${p.key}`, "FULFILL", async (tx, touched) => {
    const r0 = await tx.invReservation.findUnique({ where: { id: p.reservationId } });
    if (!r0) throw new InvError("NOT_FOUND", "Prenotazione inesistente.");
    const balances = await lockBalances(tx, [r0.skuId]);
    const r = await tx.invReservation.findUniqueOrThrow({ where: { id: p.reservationId } });
    const open = r.qty - r.qtyFulfilled - r.qtyReleased;
    const q = p.qty ?? open;
    assertQty(q);
    if (q > open) throw new InvError("INVALID", `Quantità eccedente: ancora da evadere ${open}.`);
    const { parts, costCents } = await consumeLots(tx, r.skuId, q, p.lotId);
    const loc = await takeFromLocations(tx, r.skuId, q, p.locationId);
    await move(tx, balances, touched, { type: "FULFILL", skuId: r.skuId, actor: p.actor, dOnHand: -q, dReserved: -q, quantity: q, locationId: loc, lotId: parts[0]?.lotId || null, costCents, revenueCents: p.revenueCents, channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef, reservationId: r.id, reason: "Uscita ordine", key: p.key });
    const done = r.qtyFulfilled + q;
    await tx.invReservation.update({ where: { id: r.id }, data: { qtyFulfilled: done, status: done + r.qtyReleased >= r.qty ? "FULFILLED" : "OPEN" } });
    // il costo storico resta attaccato alla riga venduta: un acquisto successivo non cambia mai il margine di una vendita passata
    const sale = await tx.saleLine.findUnique({ where: { channel_orderRef_lineRef: { channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef } } });
    if (!sale && !INTERNAL_CHANNELS.has(r.channel)) await ensureSaleLine(tx, { channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef, qty: r.qty, skuId: r.skuId });
    const sale2 = sale ?? (await tx.saleLine.findUnique({ where: { channel_orderRef_lineRef: { channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef } } }));
    if (sale2) await tx.saleLine.update({ where: { id: sale2.id }, data: { reservationId: r.id, skuId: r.skuId, lotId: parts[0]?.lotId || sale2.lotId, fulfilledAt: new Date(), costCents: costCents == null ? sale2.costCents : (sale2.costCents ?? 0) + costCents, ...(sale2.revenueCents == null && p.revenueCents != null ? { revenueCents: p.revenueCents } : {}) } });
    await applyDefaultCosts(tx, r.channel, r.orderRef, r.lineRef);
    await recalcSale(tx, r.channel, r.orderRef, r.lineRef);
    return { fulfilled: q, costCents };
  });
}

/** Vendita diretta al banco: richiede disponibile libero, prezzo confermato dall'operatore. */
export function sellDirect(p: { key: string; actor: string; skuId: string; qty: number; revenueCents: number; lotId?: string; locationId?: string }) {
  return runCommand(`sell:${p.key}`, "SELL_DIRECT", async (tx, touched) => {
    assertQty(p.qty);
    if (!Number.isInteger(p.revenueCents) || p.revenueCents < 0) throw new InvError("INVALID", "Prezzo non valido.");
    const balances = await lockBalances(tx, [p.skuId]);
    if (availableOf(balances.get(p.skuId)!) < p.qty) throw new InvError("INSUFFICIENT", "Disponibile insufficiente per la vendita diretta.");
    const { parts, costCents } = await consumeLots(tx, p.skuId, p.qty, p.lotId);
    const loc = await takeFromLocations(tx, p.skuId, p.qty, p.locationId);
    await move(tx, balances, touched, { type: "SELL_DIRECT", skuId: p.skuId, actor: p.actor, dOnHand: -p.qty, quantity: p.qty, locationId: loc, lotId: parts[0]?.lotId || null, costCents, revenueCents: p.revenueCents, channel: "DIRECT", reason: "Vendita diretta", key: p.key });
    const orderRef = await nextOrderNumber(tx, "DIR");
    await tx.saleLine.create({ data: { channel: "DIRECT", orderRef, lineRef: "1", qty: p.qty, skuId: p.skuId, lotId: parts[0]?.lotId || null, revenueCents: p.revenueCents, costCents, fulfilledAt: new Date(), status: "FULFILLED" } });
    return { sold: p.qty, costCents };
  });
}

/** Trasferimento fra ubicazioni: i totali non cambiano. */
export function transferStock(p: { key: string; actor: string; skuId: string; qty: number; fromLocationId: string; toLocationId: string }) {
  return runCommand(`transfer:${p.key}`, "TRANSFER", async (tx, touched) => {
    assertQty(p.qty);
    if (p.fromLocationId === p.toLocationId) throw new InvError("INVALID", "Origine e destinazione coincidono.");
    const balances = await lockBalances(tx, [p.skuId]);
    await addLocationQty(tx, p.skuId, p.fromLocationId, -p.qty).catch(() => {
      throw new InvError("INSUFFICIENT", "Nell'ubicazione di origine non ci sono abbastanza pezzi.");
    });
    await addLocationQty(tx, p.skuId, p.toLocationId, p.qty);
    const groupId = `transfer:${p.key}`;
    await move(tx, balances, touched, { type: "TRANSFER_OUT", skuId: p.skuId, actor: p.actor, quantity: p.qty, locationId: p.fromLocationId, groupId, reason: "Trasferimento", key: p.key });
    await move(tx, balances, touched, { type: "TRANSFER_IN", skuId: p.skuId, actor: p.actor, quantity: p.qty, locationId: p.toLocationId, groupId, reason: "Trasferimento", key: p.key });
    return { moved: p.qty };
  });
}

/** Rettifica motivata (positiva o negativa) di una singola ubicazione. Il motivo è obbligatorio. */
export function adjustStock(p: { key: string; actor: string; skuId: string; delta: number; reason: string; locationId?: string; unitCostCents?: number | null }) {
  return runCommand(`adjust:${p.key}`, "ADJUST", async (tx, touched) => {
    if (!Number.isInteger(p.delta) || p.delta === 0) throw new InvError("INVALID", "La variazione deve essere un intero diverso da zero.");
    if (!p.reason.trim()) throw new InvError("INVALID", "Indica il motivo della rettifica.");
    const location = p.locationId ? await tx.invLocation.findUniqueOrThrow({ where: { id: p.locationId } }) : await ensureLocation(tx);
    const balances = await lockBalances(tx, [p.skuId]);
    let lotId: string | null = null;
    let cost: number | null = null;
    if (p.delta > 0) {
      const total = p.unitCostCents == null ? null : p.unitCostCents * p.delta;
      const lot = await tx.invLot.create({ data: { skuId: p.skuId, code: "rettifica", receivedQty: p.delta, totalCostCents: total } });
      lotId = lot.id;
      cost = total;
      await addLocationQty(tx, p.skuId, location.id, p.delta);
    } else {
      const c = await consumeLots(tx, p.skuId, -p.delta);
      cost = c.costCents;
      lotId = c.parts[0]?.lotId || null;
      await takeFromLocations(tx, p.skuId, -p.delta, location.id).catch(() => takeFromLocations(tx, p.skuId, -p.delta));
    }
    await move(tx, balances, touched, { type: "ADJUST", skuId: p.skuId, actor: p.actor, dOnHand: p.delta, quantity: Math.abs(p.delta), locationId: location.id, lotId, costCents: cost, reason: p.reason, key: p.key });
    return { delta: p.delta };
  });
}

/** Blocco (danno/quarantena) e sblocco: categorie disgiunte dal riservato. */
export function setBlocked(p: { key: string; actor: string; skuId: string; qty: number; block: boolean; reason: string }) {
  return runCommand(`block:${p.key}`, p.block ? "BLOCK" : "UNBLOCK", async (tx, touched) => {
    assertQty(p.qty);
    const balances = await lockBalances(tx, [p.skuId]);
    await move(tx, balances, touched, { type: p.block ? "BLOCK" : "UNBLOCK", skuId: p.skuId, actor: p.actor, dBlocked: p.block ? p.qty : -p.qty, quantity: p.qty, reason: p.reason, key: p.key });
    return { blocked: p.block ? p.qty : -p.qty };
  });
}

/** Reso: reintegra solo dopo controllo (RESTOCK) oppure in quarantena; DISCARD non rientra a magazzino. */
export function registerReturn(p: { key: string; actor: string; skuId: string; qty: number; disposition: "RESTOCK" | "QUARANTINE" | "DISCARD"; unitCostCents?: number | null; originMovementId?: string; reason?: string }) {
  return runCommand(`return:${p.key}`, "RETURN", async (tx, touched) => {
    assertQty(p.qty);
    if (p.disposition === "DISCARD") return { restocked: 0 };
    const location = await ensureLocation(tx);
    const balances = await lockBalances(tx, [p.skuId]);
    let cost: number | null = p.unitCostCents == null ? null : p.unitCostCents * p.qty;
    if (p.originMovementId && p.unitCostCents == null) {
      const origin = await tx.invMovement.findUnique({ where: { id: p.originMovementId } });
      if (origin?.costCents != null && origin.quantity > 0) cost = Math.round((origin.costCents * p.qty) / origin.quantity);
    }
    const lot = await tx.invLot.create({ data: { skuId: p.skuId, code: "reso", receivedQty: p.qty, totalCostCents: cost } });
    await addLocationQty(tx, p.skuId, location.id, p.qty);
    await move(tx, balances, touched, { type: "RETURN", skuId: p.skuId, actor: p.actor, dOnHand: p.qty, dBlocked: p.disposition === "QUARANTINE" ? p.qty : 0, quantity: p.qty, locationId: location.id, lotId: lot.id, costCents: cost, reason: p.reason ?? (p.disposition === "QUARANTINE" ? "Reso in quarantena" : "Reso reintegrato"), reversesId: p.originMovementId, key: p.key });
    return { restocked: p.qty };
  });
}

// ── Pubblicazione e coda canali ─────────────────────────────────────────────

/** Quantità pubblicabile per un'inserzione: disponibile − soglia, diviso per il moltiplicatore, con eventuale quota. */
export function publishableQty(
  bal: { onHand: number; reserved: number; blocked: number },
  listing: { multiplier: number; mode: string; quota: number | null },
  safetyThreshold = 0,
): number {
  const base = Math.max(0, availableOf(bal) - safetyThreshold);
  const sets = Math.floor(base / Math.max(1, listing.multiplier));
  return listing.mode === "QUOTA" && listing.quota != null ? Math.min(sets, listing.quota) : sets;
}

/** Dentro la stessa transazione del movimento: accoda l'aggiornamento per ogni inserzione. Sito e TikTok sono canali identici: il gestionale non scrive mai nel database del sito. */
async function afterCommit(tx: Tx, touched: Set<string>) {
  if (!touched.size) return;
  const ids = [...touched];
  // Le composizioni (set da N bustine) dipendono dalla SKU componente: stessa SKU, nessuna quantità duplicata.
  const listings = await tx.invChannelListing.findMany({ where: { skuId: { in: ids } }, select: { id: true } });
  for (const l of listings) {
    await tx.invOutbox.create({ data: { listingId: l.id } });
    // "Da verificare" e "Errore" non si cancellano con un semplice nuovo movimento: solo l'esito verificato li chiude.
    await tx.invChannelListing.updateMany({ where: { id: l.id, syncStatus: "ALIGNED" }, data: { syncStatus: "PENDING" } });
  }
}

export interface ReserveLine { skuId: string; qty: number; lineRef: string; title?: string; revenueCents?: number | null }

/**
 * Prenotazione atomica di un intero ordine (checkout del sito): tutte le righe o nessuna. Se anche una sola non è coperta
 * l'ordine viene RIFIUTATO (InvError INSUFFICIENT) e non viene riservato nulla. Idempotente per (canale, ordine, riga):
 * un tentativo ripetuto dopo un timeout restituisce le stesse prenotazioni senza riservare di nuovo.
 */
export function reserveOrder(p: { actor: string; channel: string; orderRef: string; lines: ReserveLine[] }) {
  return runCommand(`reserve-order:${p.channel}:${p.orderRef}`, "RESERVE_ORDER", async (tx, touched) => {
    if (!p.lines.length) throw new InvError("INVALID", "Ordine senza righe.");
    p.lines.forEach((l) => assertQty(l.qty));
    // più righe sulla stessa SKU si sommano per il controllo di disponibilità
    const needBySku = new Map<string, number>();
    for (const l of p.lines) needBySku.set(l.skuId, (needBySku.get(l.skuId) ?? 0) + l.qty);
    const balances = await lockBalances(tx, [...needBySku.keys()]);
    const out: { lineRef: string; reservationId: string; status: string }[] = [];
    const fresh: ReserveLine[] = [];
    for (const l of p.lines) {
      const ex = await tx.invReservation.findUnique({ where: { channel_orderRef_lineRef: { channel: p.channel, orderRef: p.orderRef, lineRef: l.lineRef } } });
      if (ex) out.push({ lineRef: l.lineRef, reservationId: ex.id, status: "ALREADY_RESERVED" }); else fresh.push(l);
    }
    const freshNeed = new Map<string, number>();
    for (const l of fresh) freshNeed.set(l.skuId, (freshNeed.get(l.skuId) ?? 0) + l.qty);
    for (const [skuId, need] of freshNeed) {
      const av = availableOf(balances.get(skuId)!);
      if (av < need) throw new InvError("INSUFFICIENT", `Disponibilità insufficiente (richiesti ${need}, disponibili ${av}).`);
    }
    for (const l of fresh) {
      const res = await tx.invReservation.create({ data: { skuId: l.skuId, channel: p.channel, orderRef: p.orderRef, lineRef: l.lineRef, qty: l.qty } });
      await move(tx, balances, touched, { type: "RESERVE", skuId: l.skuId, actor: p.actor, dReserved: l.qty, quantity: l.qty, channel: p.channel, orderRef: p.orderRef, lineRef: l.lineRef, reservationId: res.id, key: `${p.channel}:${p.orderRef}:${l.lineRef}` });
      await ensureSaleLine(tx, { channel: p.channel, orderRef: p.orderRef, lineRef: l.lineRef, qty: l.qty, skuId: l.skuId, title: l.title, revenueCents: l.revenueCents });
      out.push({ lineRef: l.lineRef, reservationId: res.id, status: "RESERVED" });
    }
    return { reservations: out };
  });
}

/** Libera tutte le prenotazioni ancora aperte di un ordine (annullato, scaduto, pagamento fallito). Non tocca ciò che è già uscito. */
export function releaseOrder(p: { actor: string; channel: string; orderRef: string; reason: string }) {
  return runCommand(`release-order:${p.channel}:${p.orderRef}:${p.reason}`, "RELEASE_ORDER", async (tx, touched) => {
    const open = await tx.invReservation.findMany({ where: { channel: p.channel, orderRef: p.orderRef, status: "OPEN" } });
    const balances = await lockBalances(tx, open.map((r) => r.skuId));
    let released = 0;
    for (const r0 of open) {
      const r = await tx.invReservation.findUniqueOrThrow({ where: { id: r0.id } });
      const q = r.qty - r.qtyFulfilled - r.qtyReleased;
      if (q <= 0) continue;
      await move(tx, balances, touched, { type: "RELEASE", skuId: r.skuId, actor: p.actor, dReserved: -q, quantity: q, channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef, reservationId: r.id, reason: p.reason });
      const rel = r.qtyReleased + q;
      await tx.invReservation.update({ where: { id: r.id }, data: { qtyReleased: rel, status: r.qtyFulfilled > 0 ? "FULFILLED" : "RELEASED" } });
      await recalcSale(tx, r.channel, r.orderRef, r.lineRef);
      released += q;
    }
    return { released };
  });
}


/** Riserva preventivamente per la LIVE un esemplare unico esposto tramite inserzioni generiche (così non si vende altrove). */
export function holdForLive(p: { actor: string; skuId: string; liveSessionId: string }) {
  return reserveStock({ actor: p.actor, skuId: p.skuId, qty: 1, channel: "LIVE", orderRef: p.liveSessionId, lineRef: p.skuId, local: true, note: "Esemplare esposto in LIVE" });
}

/**
 * "Da associare": l'operatore sceglie la riga d'ordine (asta/inserzione generica) e la carta/prodotto scansionato.
 * Il legame vale per QUELLA riga soltanto. Se c'era una riserva LIVE sullo stesso articolo, viene convertita nella riga
 * (nessun momento in cui l'esemplare risulti libero). Una carta già venduta o già riservata viene rifiutata.
 */
export function associateLine(p: { actor: string; channel: string; orderRef: string; lineRef: string; skuId: string; qty?: number }) {
  return runCommand(`associate:${p.channel}:${p.orderRef}:${p.lineRef}`, "ASSOCIATE", async (tx, touched) => {
    const line = await tx.saleLine.findUnique({ where: { channel_orderRef_lineRef: { channel: p.channel, orderRef: p.orderRef, lineRef: p.lineRef } } });
    if (!line) throw new InvError("NOT_FOUND", "Riga d'ordine inesistente.");
    const qty = p.qty ?? line.qty;
    assertQty(qty);
    const balances = await lockBalances(tx, [p.skuId]);
    const existing = await tx.invReservation.findUnique({ where: { channel_orderRef_lineRef: { channel: p.channel, orderRef: p.orderRef, lineRef: p.lineRef } } });
    if (existing) throw new InvError("CONFLICT", "La riga è già associata.");
    const hold = await tx.invReservation.findFirst({ where: { skuId: p.skuId, channel: "LIVE", status: "OPEN" } });
    let reservationId: string;
    if (hold && hold.qty >= qty) {
      await tx.invReservation.update({ where: { id: hold.id }, data: { channel: p.channel, orderRef: p.orderRef, lineRef: p.lineRef, note: "Da esemplare esposto in LIVE" } });
      reservationId = hold.id;
    } else {
      const av = availableOf(balances.get(p.skuId)!);
      if (av < qty) throw new InvError("INSUFFICIENT", `Articolo non disponibile (già venduto o riservato): disponibili ${av}.`);
      const res = await tx.invReservation.create({ data: { skuId: p.skuId, channel: p.channel, orderRef: p.orderRef, lineRef: p.lineRef, qty } });
      await move(tx, balances, touched, { type: "RESERVE", skuId: p.skuId, actor: p.actor, dReserved: qty, quantity: qty, channel: p.channel, orderRef: p.orderRef, lineRef: p.lineRef, reservationId: res.id, reason: "Associata manualmente" });
      reservationId = res.id;
    }
    await tx.saleLine.update({ where: { id: line.id }, data: { skuId: p.skuId, reservationId } });
    await tx.invException.updateMany({ where: { channel: p.channel, orderRef: p.orderRef, lineRef: p.lineRef, status: "OPEN" }, data: { status: "RESOLVED", resolvedAt: new Date() } });
    return { reservationId };
  });
}


export interface SkuEdit { name?: string; setName?: string | null; language?: string | null; format?: string | null; edition?: string | null; condition?: string | null; lowStockAt?: number; safetyThreshold?: number; grade?: string | null }

/** Modifica della scheda: il codice interno e il QR non cambiano mai (sono già sulle etichette). Le quantità si correggono con «Correggi quantità». */
export async function updateSku(skuId: string, e: SkuEdit) {
  const cur = await prisma.invSku.findUnique({ where: { id: skuId } });
  if (!cur) throw new InvError("NOT_FOUND", "Prodotto inesistente.");
  const data: Record<string, unknown> = {};
  if (e.name !== undefined) { const n = e.name.trim(); if (n.length < 2) throw new InvError("INVALID", "Il nome è troppo corto."); data.name = n.slice(0, 160); }
  for (const k of ["setName", "language", "format", "edition", "condition", "grade"] as const) if (e[k] !== undefined) data[k] = e[k]?.toString().trim() || null;
  for (const k of ["lowStockAt", "safetyThreshold"] as const) if (e[k] !== undefined) { if (!Number.isInteger(e[k]) || e[k]! < 0 || e[k]! > 100000) throw new InvError("INVALID", "Soglia non valida."); data[k] = e[k]; }
  await prisma.invSku.update({ where: { id: skuId }, data });
  return { id: skuId };
}

/** Archivia (nasconde) un prodotto non più gestito: solo se non c'è merce né prenotazioni; non si cancella mai (storico). */
export async function setSkuActive(skuId: string, active: boolean) {
  if (!active) {
    const b = await prisma.invBalance.findUnique({ where: { skuId } });
    if (b && (b.onHand > 0 || b.reserved > 0 || b.blocked > 0)) throw new InvError("INVALID", `Il prodotto ha ancora merce (${b.onHand} fisici, ${b.reserved} riservati): azzera prima la giacenza con «Correggi quantità».`);
    if (await prisma.invChannelListing.count({ where: { skuId } })) throw new InvError("INVALID", "Il prodotto è collegato a inserzioni di sito/TikTok: scollegale prima.");
  }
  await prisma.invSku.update({ where: { id: skuId }, data: { active } });
  return { active };
}

/** Collega un prodotto a un'inserzione del sito o di TikTok. La quantità pubblicata parte subito (coda). */
export async function createListing(p: { channel: "SITE" | "TIKTOK"; externalId: string; skuId: string; multiplier: number; simulated: boolean }) {
  const externalId = p.externalId.trim();
  if (!externalId) throw new InvError("INVALID", "Inserisci l'ID dell'inserzione/prodotto sul canale.");
  if (!Number.isInteger(p.multiplier) || p.multiplier < 1 || p.multiplier > 1000) throw new InvError("INVALID", "Moltiplicatore non valido (1 = una unità per ogni pezzo venduto).");
  if (await prisma.invChannelListing.findUnique({ where: { channel_externalId: { channel: p.channel, externalId } } })) throw new InvError("CONFLICT", "Questa inserzione è già collegata a un prodotto.");
  const sku = await prisma.invSku.findUnique({ where: { id: p.skuId } });
  if (!sku || !sku.active) throw new InvError("NOT_FOUND", "Prodotto non trovato o archiviato.");
  return prisma.$transaction(async (tx) => {
    const l = await tx.invChannelListing.create({ data: { channel: p.channel, externalId, skuId: p.skuId, multiplier: p.multiplier, simulated: p.simulated } });
    await tx.invOutbox.create({ data: { listingId: l.id } });
    return { id: l.id };
  });
}

export async function deleteListing(listingId: string) {
  const l = await prisma.invChannelListing.findUnique({ where: { id: listingId } });
  if (!l) throw new InvError("NOT_FOUND", "Collegamento inesistente.");
  await prisma.$transaction([prisma.invOutbox.deleteMany({ where: { listingId } }), prisma.invChannelListing.delete({ where: { id: listingId } })]);
  return { id: listingId };
}


/** Annulla un carico (storno). Possibile solo se nessun pezzo di quel carico è già stato usato/venduto/riservato. Il carico resta nello storico. */
export function voidReceipt(p: { key: string; actor: string; receiptId: string; reason: string }) {
  return runCommand(`voidreceipt:${p.key}`, "ADJUST", async (tx, touched) => {
    if (!p.reason.trim()) throw new InvError("INVALID", "Indica il motivo dell'annullamento.");
    const receipt = await tx.invReceipt.findUnique({ where: { id: p.receiptId } });
    if (!receipt) throw new InvError("NOT_FOUND", "Carico inesistente.");
    if (receipt.voidedAt) throw new InvError("CONFLICT", "Questo carico è già stato annullato.");
    const origin = await tx.invMovement.findMany({ where: { groupId: receipt.id, type: "RECEIVE" }, orderBy: { seq: "asc" } });
    if (!origin.length) throw new InvError("INVALID", "Movimenti del carico non trovati.");
    const balances = await lockBalances(tx, [...new Set(origin.map((m) => m.skuId))]);
    const location = await ensureLocation(tx);
    for (const m of origin) {
      const lot = m.lotId ? await tx.invLot.findUnique({ where: { id: m.lotId } }) : null;
      if (!lot || lot.consumedQty > 0) throw new InvError("INVALID", "Parte di questo carico è già stata usata o venduta: non si può annullare. Usa «Correggi quantità» sul prodotto per le differenze.");
      const b = balances.get(m.skuId)!;
      if (b.onHand - b.reserved - b.blocked < m.quantity) throw new InvError("INSUFFICIENT", "Parte della merce è riservata o bloccata: libera prima gli ordini collegati.");
      await tx.invLot.update({ where: { id: lot.id }, data: { consumedQty: lot.receivedQty } });
      await takeFromLocations(tx, m.skuId, m.quantity, m.locationId ?? location.id).catch(() => takeFromLocations(tx, m.skuId, m.quantity));
      await move(tx, balances, touched, { type: "ADJUST", skuId: m.skuId, actor: p.actor, dOnHand: -m.quantity, quantity: m.quantity, locationId: m.locationId, lotId: lot.id, costCents: m.costCents, reason: `Carico annullato: ${p.reason.trim()}`, reversesId: m.id, groupId: receipt.id, key: p.key });
    }
    await tx.invReceipt.update({ where: { id: receipt.id }, data: { voidedAt: new Date(), voidReason: p.reason.trim(), voidedBy: p.actor } });
    return { voided: origin.length };
  });
}

/** Corregge un carico: fornitore, documento, nota sempre; costo di una riga solo se quel lotto non è stato ancora usato. */
export async function editReceipt(p: { receiptId: string; supplierName?: string; reference?: string; note?: string; lineCosts?: { lineId: string; totalCostCents: number | null }[] }) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.invReceipt.findUnique({ where: { id: p.receiptId }, include: { lines: true } });
    if (!r) throw new InvError("NOT_FOUND", "Carico inesistente.");
    if (r.voidedAt) throw new InvError("CONFLICT", "Carico annullato: non modificabile.");
    const supplier = p.supplierName?.trim() ? await tx.invSupplier.upsert({ where: { name: p.supplierName.trim() }, create: { name: p.supplierName.trim() }, update: {} }) : null;
    await tx.invReceipt.update({ where: { id: r.id }, data: { supplierId: p.supplierName !== undefined ? supplier?.id ?? null : undefined, reference: p.reference !== undefined ? p.reference.trim() || null : undefined, note: p.note !== undefined ? p.note.trim() || null : undefined } });
    const mov = await tx.invMovement.findMany({ where: { groupId: r.id, type: "RECEIVE" } });
    for (const c of p.lineCosts ?? []) {
      const line = r.lines.find((l) => l.id === c.lineId);
      if (!line) throw new InvError("NOT_FOUND", "Riga inesistente.");
      if (c.totalCostCents != null && (!Number.isInteger(c.totalCostCents) || c.totalCostCents < 0)) throw new InvError("INVALID", "Costo non valido.");
      const m = mov.find((x) => x.skuId === line.skuId && x.quantity === line.qty && x.lotId);
      const lot = m?.lotId ? await tx.invLot.findUnique({ where: { id: m.lotId } }) : null;
      if (!lot) throw new InvError("INVALID", "Lotto della riga non trovato.");
      if (lot.consumedQty > 0 && lot.totalCostCents !== c.totalCostCents) throw new InvError("INVALID", "Parte di questa merce è già stata usata o venduta: il costo non si può più cambiare senza falsare i margini già registrati.");
      await tx.invLot.update({ where: { id: lot.id }, data: { totalCostCents: c.totalCostCents } });
      await tx.invReceiptLine.update({ where: { id: line.id }, data: { unitCostCents: c.totalCostCents == null ? null : Math.round(c.totalCostCents / line.qty) } });
    }
    return { id: r.id };
  });
}


export const SALE_KINDS = ["LIVE", "AUCTION", "SHOP", "WEB"] as const;

/** Ordini recenti ancora da chiudere per questo prodotto: da associare (asta/live senza prodotto) o già riservati. */
export async function saleCandidates(skuId: string) {
  const since = new Date(Date.now() - 3 * 86400_000);
  const rows = await prisma.saleLine.findMany({ where: { status: "OPEN", createdAt: { gte: since }, OR: [{ skuId }, { skuId: null }] }, orderBy: { createdAt: "desc" }, take: 8 });
  return rows.map((r) => ({ id: r.id, channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef, title: r.title, qty: r.qty, revenueCents: r.revenueCents, kind: r.orderType, createdAt: r.createdAt, assigned: r.skuId === skuId }));
}

/**
 * Registra la vendita in un solo passaggio: la merce esce subito dal magazzino e da tutti i canali.
 * - con `saleLineId`: chiude un ordine già arrivato (asta/live/sito/TikTok), associandolo al prodotto scansionato se serve;
 * - senza: crea la vendita ora, sul canale indicato.
 */
export async function quickSale(p: { key: string; actor: string; skuId: string; qty: number; saleLineId?: string; channel?: "TIKTOK" | "SITE"; kind?: (typeof SALE_KINDS)[number]; revenueCents?: number | null }) {
  assertQty(p.qty);
  let channel: string, orderRef: string, lineRef: string;
  if (p.saleLineId) {
    const line = await prisma.saleLine.findUnique({ where: { id: p.saleLineId } });
    if (!line) throw new InvError("NOT_FOUND", "Ordine inesistente.");
    if (line.status !== "OPEN") throw new InvError("CONFLICT", "Questo ordine è già stato chiuso.");
    channel = line.channel; orderRef = line.orderRef; lineRef = line.lineRef;
    if (!line.skuId) await associateLine({ actor: p.actor, channel, orderRef, lineRef, skuId: p.skuId, qty: p.qty });
    else if (line.skuId !== p.skuId) throw new InvError("INVALID", "L'ordine riguarda un altro prodotto.");
    if (p.revenueCents != null && line.revenueCents == null) await prisma.saleLine.update({ where: { id: line.id }, data: { revenueCents: p.revenueCents } });
  } else {
    if (!p.channel) throw new InvError("INVALID", "Scegli dove è stata fatta la vendita.");
    channel = p.channel; lineRef = "1";
    const r = await reserveStock({ key: `${p.key}-r`, actor: p.actor, skuId: p.skuId, qty: p.qty, channel, orderRef: "", lineRef, revenueCents: p.revenueCents ?? null, local: true });
    orderRef = (r as { orderRef?: string }).orderRef ?? "";
    if (!orderRef) { const dup = await prisma.invReservation.findUnique({ where: { id: (r as { reservationId?: string }).reservationId ?? "" } }); orderRef = dup?.orderRef ?? ""; }
    if (p.kind) await prisma.saleLine.updateMany({ where: { channel, orderRef, lineRef }, data: { orderType: p.kind } });
  }
  const res = await prisma.invReservation.findUnique({ where: { channel_orderRef_lineRef: { channel, orderRef, lineRef } } });
  if (!res) throw new InvError("NOT_FOUND", "Prenotazione non trovata.");
  const out = await fulfillReservation({ key: `${p.key}-f`, actor: p.actor, reservationId: res.id, qty: p.qty, revenueCents: p.revenueCents ?? undefined });
  return { orderRef, channel, costCents: out.costCents ?? null };
}

export interface SaleEdit { revenueCents?: number | null; feesCents?: number; shippingCostCents?: number; affiliateCents?: number; packagingCents?: number; otherCostsCents?: number }
/** Corregge i dati economici di una vendita (prezzo incassato, commissioni, spedizione, pubblicità, imballo). */
export async function updateSale(saleLineId: string, e: SaleEdit) {
  const sale = await prisma.saleLine.findUnique({ where: { id: saleLineId } });
  if (!sale) throw new InvError("NOT_FOUND", "Vendita inesistente.");
  if (sale.status === "CANCELLED") throw new InvError("CONFLICT", "Vendita annullata: non modificabile.");
  const data: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(e)) {
    if (v === undefined) continue;
    if (v !== null && (!Number.isInteger(v) || v < 0 || v > 100_000_000)) throw new InvError("INVALID", "Importo non valido.");
    if (v === null && k !== "revenueCents") continue;
    data[k] = v;
  }
  const touchedCosts = ["feesCents", "shippingCostCents", "affiliateCents", "packagingCents", "otherCostsCents"].some((k) => k in data && data[k] !== (sale as unknown as Record<string, number>)[k]);
  if (touchedCosts) (data as Record<string, unknown>).costsEstimated = false; // l'operatore ha confermato i dati reali
  else if (sale.costsEstimated && "revenueCents" in data && data.revenueCents !== sale.revenueCents) {
    // prezzo corretto e costi ancora stimati: la stima segue il nuovo prezzo
    const est = estimateCosts(await loadSettings(), sale.channel, data.revenueCents as number | null);
    if (est?.fees != null) data.feesCents = est.fees;
  }
  await prisma.saleLine.update({ where: { id: saleLineId }, data });
  return { id: saleLineId };
}


/** Pagamento riuscito: la merce delle righe ancora aperte dell'ordine esce dal magazzino (e quindi da tutti i canali). Idempotente. */
export async function fulfillOrder(p: { actor: string; channel: string; orderRef: string }) {
  const res = await prisma.invReservation.findMany({ where: { channel: p.channel, orderRef: p.orderRef, status: "OPEN" } });
  let fulfilled = 0;
  for (const r of res) {
    const open = r.qty - r.qtyFulfilled - r.qtyReleased;
    if (open <= 0) continue;
    await fulfillReservation({ key: `paid:${p.channel}:${p.orderRef}:${r.lineRef}`, actor: p.actor, reservationId: r.id, qty: open });
    fulfilled += open;
  }
  return { fulfilled };
}

/**
 * Vendita già registrata (merce scalata) che salta perché il pagamento non va a buon fine: la merce rientra
 * subito, la riga diventa «Annullata» e non conta nei margini. `qty` assente = tutto ciò che resta.
 */
export async function cancelFulfilledSale(p: { key: string; actor: string; saleLineId: string; qty?: number; reason: string }) {
  const sale = await prisma.saleLine.findUnique({ where: { id: p.saleLineId } });
  if (!sale) throw new InvError("NOT_FOUND", "Vendita inesistente.");
  const res = await prisma.invReservation.findUnique({ where: { channel_orderRef_lineRef: { channel: sale.channel, orderRef: sale.orderRef, lineRef: sale.lineRef } } });
  const fulfilled = res ? res.qtyFulfilled : sale.fulfilledAt ? sale.qty : 0;
  const left = fulfilled - sale.returnedQty;
  if (left <= 0) throw new InvError("INVALID", "Non c'è nulla da annullare: la merce non è uscita o è già stata resa.");
  const qty = p.qty ?? left;
  const out = await returnSale({ key: p.key, actor: p.actor, saleLineId: sale.id, qty, disposition: "RESTOCK", reason: p.reason });
  if (qty >= left) await prisma.saleLine.update({ where: { id: sale.id }, data: { status: "CANCELLED" } });
  return out;
}

/** Ordini del sito in attesa di pagamento da troppo tempo (es. bonifico mai arrivato): la merce torna disponibile. */
export async function expireUnpaidSiteOrders(days: number, actor = "system") {
  const cutoff = new Date(Date.now() - days * 86400_000);
  const stale = await prisma.invReservation.findMany({ where: { channel: "SITE", status: "OPEN", createdAt: { lt: cutoff } }, select: { orderRef: true }, distinct: ["orderRef"] });
  let released = 0;
  for (const o of stale) released += (await releaseOrder({ actor, channel: "SITE", orderRef: o.orderRef, reason: `Pagamento non ricevuto entro ${days} giorni` })).released;
  return { orders: stale.length, released };
}
