import { tbl } from "@/lib/db-schema";
import { Prisma } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { availableOf, cancelFulfilledSale, fulfillOrder, isUniqueViolation, publishableQty, reserveStock, releaseReservation } from "@/lib/inventory/service";

/**
 * Sincronizzazione con i canali (sito, TikTok Shop).
 *  • Magazzino → canale: coda persistente (InvOutbox), spedita DOPO il commit; il valore da inviare è
 *    SEMPRE ricalcolato dal saldo corrente, quindi un vecchio tentativo non può ripristinare quantità vecchie.
 *  • Canale → magazzino: eventi salvati e deduplicati, poi elaborati; una riga d'ordine produce una sola riserva.
 * L'adattatore reale (TikTok) non è ancora collegato: oggi esiste solo il simulatore, identificato come tale.
 */

export interface ChannelAdapter {
  readonly simulated: boolean;
  /** Imposta la quantità vendibile. Può lanciare ChannelError. */
  setQuantity(listing: ListingRef, qty: number): Promise<void>;
  /** Rilegge la quantità osservata sul canale (per verificare l'esito, mai fidarsi del solo invio). */
  readQuantity(listing: ListingRef): Promise<number>;
}
export interface ListingRef { id: string; channel: string; externalId: string }

export class ChannelError extends Error {
  constructor(public kind: "UNAVAILABLE" | "RATE_LIMIT" | "TOKEN_EXPIRED" | "PARTIAL", message: string) { super(message); }
}

/** Simulatore: lo "stato remoto" vive in InvChannelListing.simRemoteQty, i guasti in simMode. Non scrive mai su nulla di reale. */
export const simulatorAdapter: ChannelAdapter = {
  simulated: true,
  async setQuantity(l, qty) {
    const row = await prisma.invChannelListing.findUniqueOrThrow({ where: { id: l.id } });
    if (row.simMode === "DOWN") throw new ChannelError("UNAVAILABLE", "API non disponibile (simulata)");
    if (row.simMode === "RATE_LIMIT") throw new ChannelError("RATE_LIMIT", "Limite di richieste (simulato)");
    if (row.simMode === "TOKEN") throw new ChannelError("TOKEN_EXPIRED", "Token scaduto (simulato)");
    if (row.simMode === "PARTIAL") return; // risposta "ok" ma nulla applicato: va scoperto dalla rilettura
    await prisma.invChannelListing.update({ where: { id: l.id }, data: { simRemoteQty: qty } });
  },
  async readQuantity(l) {
    const row = await prisma.invChannelListing.findUniqueOrThrow({ where: { id: l.id } });
    if (row.simMode === "DOWN") throw new ChannelError("UNAVAILABLE", "API non disponibile (simulata)");
    return row.simRemoteQty ?? 0;
  },
};

/** Sceglie l'adattatore: simulato se l'inserzione è di prova, altrimenti quello reale del canale (import dinamico: evita cicli). */
export async function adapterFor(l: { channel: string; simulated: boolean }): Promise<ChannelAdapter> {
  if (l.simulated) return simulatorAdapter;
  const http = await import("@/lib/inventory/channels-http");
  return l.channel === "SITE" ? http.siteHttpAdapter : http.tiktokNotConfigured;
}

export const MAX_ATTEMPTS = 8;
const LEASE_MS = 60_000;

export function backoffMs(attempt: number, rnd = Math.random): number {
  const base = Math.min(5 * 60_000, 2000 * 2 ** Math.max(0, attempt - 1));
  return Math.round(base / 2 + rnd() * (base / 2)); // ritentativi progressivi con variazione casuale
}

/** Quantità attesa sul canale, ricalcolata dal saldo corrente. */
export async function expectedQty(listingId: string): Promise<number> {
  const l = await prisma.invChannelListing.findUniqueOrThrow({ where: { id: listingId }, include: { sku: { include: { balance: true } } } });
  const bal = l.sku.balance ?? { onHand: 0, reserved: 0, blocked: 0 };
  return publishableQty(bal, l, l.sku.safetyThreshold);
}

export interface OutboxResult { processed: number; aligned: number; errors: number; superseded: number; suspended: number }

/** Esegue la coda: un giro. Sicuro da lanciare in parallelo e dopo un riavvio (le righe in corso hanno una scadenza di lease). */
export async function processOutbox(adapterOverride?: ChannelAdapter, opts: { now?: Date; limit?: number } = {}): Promise<OutboxResult> {
  const now = opts.now ?? new Date();
  const res: OutboxResult = { processed: 0, aligned: 0, errors: 0, superseded: 0, suspended: 0 };
  // 1) Prende in carico le righe dovute con un lease breve (nessuna transazione aperta durante le chiamate esterne).
  const claimed = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string; listingId: string; attempts: number }[]>(
      Prisma.sql`SELECT "id","listingId","attempts" FROM ${tbl("InvOutbox")} WHERE "status"='PENDING' AND "nextAttemptAt" <= ${now} ORDER BY "createdAt" ASC LIMIT ${opts.limit ?? 100} FOR UPDATE SKIP LOCKED`,
    );
    if (rows.length) await tx.invOutbox.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { nextAttemptAt: new Date(now.getTime() + LEASE_MS) } });
    return rows;
  });
  // 2) Raggruppa per inserzione: conta solo il valore più recente (si ricalcola dal saldo).
  const byListing = new Map<string, typeof claimed>();
  for (const r of claimed) byListing.set(r.listingId, [...(byListing.get(r.listingId) ?? []), r]);
  for (const [listingId, rows] of byListing) {
    const ids = rows.map((r) => r.id);
    const attempts = Math.max(...rows.map((r) => r.attempts));
    res.superseded += rows.length - 1;
    res.processed += 1;
    const listing = await prisma.invChannelListing.findUnique({ where: { id: listingId } });
    if (!listing) { await prisma.invOutbox.updateMany({ where: { id: { in: ids } }, data: { status: "DONE", doneAt: now, lastError: "inserzione rimossa" } }); continue; }
    try {
      const target = await expectedQty(listingId);
      // Aumenti sospesi se c'è una discrepanza non chiarita: si diminuisce sempre (sicuro), non si aumenta.
      if (listing.syncStatus === "CHECK" && listing.lastPushedQty != null && target > listing.lastPushedQty) {
        res.suspended += 1;
        await prisma.invOutbox.updateMany({ where: { id: { in: ids } }, data: { status: "DONE", doneAt: now, lastError: "aumento sospeso: da verificare" } });
        await prisma.invChannelListing.update({ where: { id: listingId }, data: { lastError: "Aumento automatico sospeso: discrepanza da verificare" } });
        continue;
      }
      const adapter = adapterOverride ?? (await adapterFor(listing));
      await adapter.setQuantity(listing, target);
      const seen = await adapter.readQuantity(listing); // l'esito si legge, non si presume
      const latest = await expectedQty(listingId); // il saldo può essere cambiato nel frattempo
      if (seen === target) {
        await prisma.invChannelListing.update({ where: { id: listingId }, data: { lastPushedQty: target, lastObservedQty: seen, lastVerifiedAt: now, syncStatus: latest === target ? "ALIGNED" : "PENDING", lastError: null } });
        if (latest !== target) await prisma.invOutbox.create({ data: { listingId } });
        await prisma.invOutbox.updateMany({ where: { id: { in: ids } }, data: { status: "DONE", doneAt: now, attempts: attempts + 1, lastError: null } });
        res.aligned += 1;
      } else {
        // risposta "ok" ma quantità diversa: non si dichiara allineato
        await prisma.invChannelListing.update({ where: { id: listingId }, data: { lastPushedQty: target, lastObservedQty: seen, lastVerifiedAt: now, syncStatus: "CHECK", lastError: `Inviato ${target}, letto ${seen}` } });
        await prisma.invOutbox.updateMany({ where: { id: { in: ids } }, data: { status: "DONE", doneAt: now, attempts: attempts + 1, lastError: "esito non confermato" } });
        res.errors += 1;
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const n = attempts + 1;
      const dead = n >= MAX_ATTEMPTS || (e instanceof ChannelError && e.kind === "TOKEN_EXPIRED" && n >= 2);
      await prisma.invOutbox.updateMany({ where: { id: { in: ids } }, data: { attempts: n, lastError: msg, status: dead ? "ERROR" : "PENDING", nextAttemptAt: new Date(now.getTime() + backoffMs(n)) } });
      await prisma.invChannelListing.update({ where: { id: listingId }, data: { syncStatus: dead ? "ERROR" : "PENDING", lastError: msg } });
      res.errors += 1;
    }
  }
  return res;
}

/** Riconciliazione: confronta attesa e osservata per tutte le inserzioni e accoda le correzioni. Mai "scegliere l'ultimo numero" in silenzio. */
export async function reconcile(adapterOverride?: ChannelAdapter, now = new Date()) {
  const listings = await prisma.invChannelListing.findMany();
  const diffs: { listingId: string; expected: number; observed: number | null }[] = [];
  for (const l of listings) {
    try {
      const observed = await (adapterOverride ?? (await adapterFor(l))).readQuantity(l);
      const expected = await expectedQty(l.id);
      const ok = observed === expected;
      await prisma.invChannelListing.update({ where: { id: l.id }, data: { lastObservedQty: observed, lastVerifiedAt: now, syncStatus: ok ? "ALIGNED" : "CHECK", lastError: ok ? null : `Atteso ${expected}, osservato ${observed}` } });
      if (!ok) { diffs.push({ listingId: l.id, expected, observed }); await prisma.invOutbox.create({ data: { listingId: l.id } }); }
    } catch (e) {
      await prisma.invChannelListing.update({ where: { id: l.id }, data: { syncStatus: "ERROR", lastError: e instanceof Error ? e.message : String(e) } });
      diffs.push({ listingId: l.id, expected: await expectedQty(l.id), observed: null });
    }
  }
  return diffs;
}

// ── Eventi dai canali ───────────────────────────────────────────────────────

export interface OrderLineEvent {
  lineRef: string; listingExternalId: string; qty: number; cancelQty?: number;
  /** Dati economici (centesimi). Se assenti restano "da verificare": non si usa mai il listino come prezzo finale. */
  title?: string; orderType?: "NORMAL" | "AUCTION"; liveRoomId?: string;
  revenueCents?: number; auctionPriceCents?: number; feesCents?: number; affiliateCents?: number; shippingCostCents?: number; packagingCents?: number; otherCostsCents?: number;
}
export interface ChannelEventInput {
  channel: "SITE" | "TIKTOK";
  eventId: string;
  type: "ORDER_CREATED" | "ORDER_PAID" | "ORDER_CANCELLED" | "ORDER_PARTIAL_CANCEL" | "INVENTORY_CHANGED";
  orderRef?: string;
  lines?: OrderLineEvent[];
  /** Solo INVENTORY_CHANGED */
  listingExternalId?: string;
  quantity?: number;
}

/**
 * Salva l'evento in modo durevole (deduplicato per id evento) e poi lo elabora. Elaborazione idempotente:
 * più eventi diversi sulla stessa riga producono una sola riserva; un annullamento arrivato prima dell'ordine vince.
 */
export async function ingestChannelEvent(ev: ChannelEventInput): Promise<{ duplicate: boolean; status: string }> {
  try {
    await prisma.invChannelEvent.create({ data: { channel: ev.channel, eventId: ev.eventId, type: ev.type, payload: ev as unknown as Prisma.InputJsonValue } });
  } catch (e) {
    if (isUniqueViolation(e)) return { duplicate: true, status: "DUPLICATE" };
    throw e;
  }
  try {
    await applyChannelEvent(ev);
    await prisma.invChannelEvent.update({ where: { channel_eventId: { channel: ev.channel, eventId: ev.eventId } }, data: { status: "PROCESSED", processedAt: new Date() } });
    return { duplicate: false, status: "PROCESSED" };
  } catch (e) {
    await prisma.invChannelEvent.update({ where: { channel_eventId: { channel: ev.channel, eventId: ev.eventId } }, data: { status: "FAILED", error: e instanceof Error ? e.message : String(e) } });
    return { duplicate: false, status: "FAILED" };
  }
}

/** Crea/aggiorna la riga venduta senza mai sovrascrivere un dato già noto con "vuoto". */
async function upsertSaleLine(channel: string, orderRef: string, l: OrderLineEvent, skuId: string | null) {
  let liveSessionId: string | undefined;
  if (l.liveRoomId) {
    const ls = await prisma.liveSession.findFirst({ where: { channel, roomId: l.liveRoomId }, orderBy: { startedAt: "desc" } });
    liveSessionId = ls?.id ?? (await prisma.liveSession.create({ data: { name: `LIVE ${l.liveRoomId}`, channel, roomId: l.liveRoomId } })).id;
  }
  const econ = {
    ...(l.revenueCents != null ? { revenueCents: l.revenueCents } : {}), ...(l.auctionPriceCents != null ? { auctionPriceCents: l.auctionPriceCents } : {}),
    ...(l.feesCents != null ? { feesCents: l.feesCents } : {}), ...(l.affiliateCents != null ? { affiliateCents: l.affiliateCents } : {}),
    ...(l.shippingCostCents != null ? { shippingCostCents: l.shippingCostCents } : {}), ...(l.packagingCents != null ? { packagingCents: l.packagingCents } : {}),
    ...(l.otherCostsCents != null ? { otherCostsCents: l.otherCostsCents } : {}), ...(l.title ? { title: l.title } : {}), ...(l.orderType ? { orderType: l.orderType } : {}),
    ...(liveSessionId ? { liveSessionId } : {}), ...(skuId ? { skuId } : {}),
  };
  await prisma.saleLine.upsert({ where: { channel_orderRef_lineRef: { channel, orderRef, lineRef: l.lineRef } }, create: { channel, orderRef, lineRef: l.lineRef, qty: l.qty, ...econ }, update: econ });
}

async function applyChannelEvent(ev: ChannelEventInput) {
  const actor = `${ev.channel.toLowerCase()}${ev.channel === "SITE" || ev.channel === "TIKTOK" ? "-sim" : ""}`;
  if (ev.type === "INVENTORY_CHANGED") {
    const l = await prisma.invChannelListing.findUnique({ where: { channel_externalId: { channel: ev.channel, externalId: ev.listingExternalId ?? "" } } });
    if (!l || ev.quantity == null) return;
    const expected = await expectedQty(l.id);
    const echo = ev.quantity === l.lastPushedQty || ev.quantity === expected; // eco delle nostre scritture: non è una modifica esterna
    await prisma.invChannelListing.update({ where: { id: l.id }, data: { lastObservedQty: ev.quantity, ...(echo ? {} : { syncStatus: "CHECK", lastError: `Modifica esterna: osservato ${ev.quantity}, atteso ${expected}` }) } });
    return; // una modifica manuale sul marketplace NON diventa un carico fisico
  }
  const orderRef = ev.orderRef!;
  const cancelled = ev.type === "ORDER_CANCELLED" || ev.type === "ORDER_PARTIAL_CANCEL";
  if (!cancelled) {
    const earlierCancel = await prisma.invChannelEvent.findFirst({ where: { channel: ev.channel, type: "ORDER_CANCELLED", payload: { path: ["orderRef"], equals: orderRef } } });
    if (earlierCancel) return; // evento di creazione/pagamento arrivato in ritardo dopo l'annullamento
  }
  for (const line of ev.lines ?? []) {
    const listing = await prisma.invChannelListing.findUnique({ where: { channel_externalId: { channel: ev.channel, externalId: line.listingExternalId } } });
    if (!cancelled) await upsertSaleLine(ev.channel, orderRef, line, listing?.skuId ?? null);
    if (!listing) {
      await prisma.invException.upsert({
        where: { channel_orderRef_lineRef_reason: { channel: ev.channel, orderRef, lineRef: line.lineRef, reason: "Da associare: inserzione senza SKU" } },
        create: { channel: ev.channel, orderRef, lineRef: line.lineRef, qty: line.qty, reason: "Da associare: inserzione senza SKU" }, update: {},
      });
      continue;
    }
    const units = line.qty * listing.multiplier;
    if (!cancelled) {
      await reserveStock({ actor, skuId: listing.skuId, qty: units, channel: ev.channel, orderRef, lineRef: line.lineRef });
    } else {
      const r = await prisma.invReservation.findUnique({ where: { channel_orderRef_lineRef: { channel: ev.channel, orderRef, lineRef: line.lineRef } } });
      if (!r) continue;
      const qty = ev.type === "ORDER_PARTIAL_CANCEL" ? (line.cancelQty ?? 0) * listing.multiplier : undefined;
      if (qty === 0) continue;
      // Si libera solo ciò che è ancora aperto: dopo l'uscita fisica un annullamento non "restituisce" nulla.
      const rel = await releaseReservation({ key: `cancel:${ev.channel}:${ev.eventId}:${line.lineRef}`, actor, reservationId: r.id, qty, reason: "Annullato dal canale" });
      // TikTok: la vendita scala subito, quindi se il pagamento non riesce (o l'ordine salta) la merce già uscita rientra.
      if (ev.channel === "TIKTOK" && r.qtyFulfilled > 0) {
        const sale = await prisma.saleLine.findUnique({ where: { channel_orderRef_lineRef: { channel: ev.channel, orderRef, lineRef: line.lineRef } } });
        const left = r.qtyFulfilled - (sale?.returnedQty ?? 0);
        const want = qty === undefined ? left : Math.min(left, qty - (rel.released ?? 0));
        if (sale && want > 0) await cancelFulfilledSale({ key: `cancelsold:${ev.eventId}:${line.lineRef}`, actor, saleLineId: sale.id, qty: want, reason: "Pagamento non riuscito o ordine annullato su TikTok" });
      }
    }
  }
  // Vendita = merce che esce. TikTok: subito all'ordine (si paga all'acquisto). Sito: solo a pagamento riuscito (Stripe o bonifico).
  if (!cancelled && (ev.channel === "TIKTOK" || ev.type === "ORDER_PAID")) await fulfillOrder({ actor, channel: ev.channel, orderRef });
}

export { availableOf };
