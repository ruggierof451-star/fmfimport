import type { Prisma, PrismaClient } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";

/**
 * Gestione delle scorte legate agli ordini.
 *
 * Regola: le scorte si scalano quando l'ordine viene creato (così non si vende più della
 * disponibilità, anche mentre si attende il pagamento) e si restituiscono se l'ordine
 * viene annullato, rimborsato o se il pagamento fallisce. Un flag sull'ordine
 * (`stockReleased`) garantisce che la restituzione avvenga una sola volta.
 *
 * Solo il PRODOTTO PRINCIPALE usa le scorte: le varianti (es. "busta singola") sono
 * considerate illimitate, quindi non toccano `Product.stockQty`. I prodotti con
 * `stockQty = null` non tracciano la disponibilità e non vengono mai scalati.
 */

type TxClient = Prisma.TransactionClient | PrismaClient;

export interface ReservableLine {
  productId: string;
  variantId: string | null;
  quantity: number;
  /** Disponibilità attuale del prodotto principale (null = non tracciata). */
  stockQty: number | null;
}

/**
 * Scala le scorte dei prodotti principali dentro la transazione dell'ordine. Se nel
 * frattempo la disponibilità è scesa sotto la quantità richiesta (due ordini in parallelo),
 * lancia un errore: la transazione viene annullata e l'ordine non viene creato.
 */
export async function reserveStockInTx(tx: TxClient, lines: ReservableLine[]): Promise<void> {
  for (const line of lines) {
    if (line.variantId || line.stockQty == null) continue; // varianti e prodotti non tracciati: nessuno scalo
    const claimed = await tx.product.updateMany({
      where: { id: line.productId, stockQty: { gte: line.quantity } },
      data: { stockQty: { decrement: line.quantity } },
    });
    if (claimed.count === 0) {
      throw new OutOfStockError(line.productId);
    }
  }
}

export class OutOfStockError extends Error {
  constructor(public productId: string) {
    super("Scorte insufficienti");
    this.name = "OutOfStockError";
  }
}

/**
 * Restituisce le scorte di un ordine (annullato/rimborsato/pagamento fallito), una sola
 * volta. Il flag `stockReleased` viene alzato in modo atomico: se era già alzato non fa
 * nulla, così non si aggiungono scorte due volte.
 */
export async function releaseOrderStock(orderId: string): Promise<void> {
  const claimed = await prisma.order.updateMany({
    where: { id: orderId, stockReleased: false },
    data: { stockReleased: true },
  });
  if (claimed.count === 0) return; // già restituite

  const items = await prisma.orderItem.findMany({
    where: { orderId },
    select: { productId: true, variantId: true, quantity: true },
  });
  for (const it of items) {
    if (it.variantId || !it.productId) continue;
    await prisma.product.updateMany({
      where: { id: it.productId, stockQty: { not: null } },
      data: { stockQty: { increment: it.quantity } },
    });
  }
}

/**
 * Impegna (scala) le scorte di un ordine le cui scorte non sono attualmente trattenute:
 * usato quando il pagamento con carta va a buon fine (le scorte si scalano solo allora,
 * non quando il checkout viene aperto) e quando un ordine annullato torna attivo. Scala
 * senza scendere sotto zero. Alza il flag `stockReleased` a false in modo atomico.
 */
export async function reserveOrderStock(orderId: string): Promise<void> {
  const claimed = await prisma.order.updateMany({
    where: { id: orderId, stockReleased: true },
    data: { stockReleased: false },
  });
  if (claimed.count === 0) return; // non era stato restituito: scorte ancora impegnate

  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
  const items = await prisma.orderItem.findMany({
    where: { orderId },
    select: { productId: true, variantId: true, quantity: true },
  });
  for (const it of items) {
    if (it.variantId || !it.productId) continue;
    // Scalo condizionato e atomico (come reserveStockInTx): evita che due pagamenti con
    // carta confermati in parallelo per l'ultimo pezzo scalino entrambi senza controllo.
    const claimedItem = await prisma.product.updateMany({
      where: { id: it.productId, stockQty: { gte: it.quantity } },
      data: { stockQty: { decrement: it.quantity } },
    });
    if (claimedItem.count === 0) {
      // Il cliente ha già pagato: non si può rifiutare l'ordine a questo punto. Si azzera
      // la scorta (non può scendere sotto zero) e si segnala per revisione manuale invece
      // di vendere oltre il disponibile in silenzio.
      await prisma.product.updateMany({ where: { id: it.productId, stockQty: { not: null, gt: 0 } }, data: { stockQty: 0 } });
      await prisma.orderStatusHistory
        .create({
          data: {
            orderId,
            status: order?.status ?? "PENDING_PAYMENT",
            note: `Scorte insufficienti per il prodotto ${it.productId} al momento della conferma del pagamento: verificare manualmente la disponibilità (possibile overselling).`,
            changedBy: "system",
          },
        })
        .catch((err) => console.error("[order-stock] impossibile registrare l'avviso di overselling:", err));
    }
  }
}

/** Stati in cui le scorte vanno restituite. */
export function isStockReleasingStatus(status: string): boolean {
  return status === "CANCELLED" || status === "REFUNDED";
}
