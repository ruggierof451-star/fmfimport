import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { prisma } from "@/lib/prisma";
import { formatEuro } from "@/lib/pricing";
import { syncOrderPaymentFromStripe } from "@/lib/order-payment";
import { getSession } from "@/lib/auth";
import { trackingUrlFor } from "@/lib/tracking-url";
import { MetaEvent } from "@/components/meta-pixel";
import { centsToEuro } from "@/lib/meta-pixel";

// Pagina personale o di servizio: fuori da Google.
export const metadata = { title: "Ordine confermato", robots: { index: false, follow: false } };

const STEPS: { status: string; label: string }[] = [
  { status: "PENDING_PAYMENT", label: "Ricevuto" },
  { status: "PREPARING", label: "In preparazione" },
  { status: "SHIPPED", label: "Spedito" },
  { status: "DELIVERED", label: "Consegnato" },
];

export default async function OrderConfirmationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let order = await prisma.order.findUnique({ where: { id }, include: { items: true } });
  if (!order) notFound();

  // Un ordine legato a un account è visibile solo a chi è loggato con quell'account (o a un
  // admin): l'id da solo non basta. Gli ordini da ospite (userId nullo) restano raggiungibili
  // con il solo id, come il link nell'email di conferma — non c'è un account da verificare.
  if (order.userId) {
    const session = await getSession();
    if (!session || (session.userId !== order.userId && session.role !== "ADMIN")) notFound();
  }

  // Rete di sicurezza: se il cliente ha pagato ma il webhook non è ancora arrivato (o non
  // è configurato), chiediamo direttamente a Stripe e confermiamo l'ordine qui, senza che
  // l'admin debba controllare a mano.
  if (await syncOrderPaymentFromStripe(order)) {
    order = (await prisma.order.findUnique({ where: { id }, include: { items: true } })) ?? order;
  }

  const stepIndex = Math.max(
    0,
    ["PENDING_PAYMENT", "PAYMENT_CONFIRMED", "AVAILABILITY_CHECK", "TO_PROCURE", "PREPARING", "SHIPPED", "DELIVERED"].indexOf(order.status)
  );
  const simplifiedIndex = order.status === "DELIVERED" ? 3 : order.status === "SHIPPED" ? 2 : stepIndex >= 4 ? 1 : 0;

  // Meta: Purchase quando l'ordine è pagato con carta o confermato con bonifico, solo nelle
  // prime 24 ore e una volta per browser (riaprire la pagina dopo non lo riconta).
  // L'eventID è l'id dell'ordine, così Meta scarta eventuali doppioni.
  const isPurchase = order.paymentStatus === "PAID" || order.paymentMethod === "BANK_TRANSFER";
  // eslint-disable-next-line react-hooks/purity -- confronto con l'ora del server a ogni richiesta
  const isRecent = Date.now() - order.createdAt.getTime() < 24 * 60 * 60 * 1000;
  const productItems = order.items.filter((i) => i.productId);

  return (
    <>
      <Header />
      {isPurchase && isRecent ? (
        <MetaEvent
          event="Purchase"
          eventId={`order-${order.id}`}
          onceKey={`purchase_${order.id}`}
          params={{
            value: centsToEuro(order.totalCents),
            currency: "EUR",
            content_type: "product",
            content_ids: productItems.map((i) => i.productId),
            contents: productItems.map((i) => ({ id: i.productId, quantity: i.quantity })),
            num_items: order.items.reduce((a, i) => a + i.quantity, 0),
            order_id: order.orderNumber,
          }}
        />
      ) : null}
      <main className="wrap page">
        <div className="box" style={{ maxWidth: 720, margin: "0 auto", width: "100%", alignItems: "flex-start" }}>
          <span className="eyebrow">Ordine ricevuto</span>
          <h1 style={{ fontSize: "clamp(26px,3vw,34px)", fontWeight: 500 }}>Grazie, {order.shipName.split(" ")[0]}.</h1>
          <p style={{ margin: 0 }}>
            Ordine <b className="mono">{order.orderNumber}</b> · totale <b>{formatEuro(order.totalCents)}</b>. Il
            riepilogo è associato a <b>{order.guestEmail ?? "il tuo account"}</b>.
          </p>
          <div className={`alert ${order.paymentStatus === "PAID" ? "ok" : "info"}`}>
            {order.paymentStatus === "PAID"
              ? "Pagamento confermato. Ti abbiamo inviato una email di conferma e l'ordine passa in preparazione."
              : order.paymentMethod === "BANK_TRANSFER"
              ? "Ti abbiamo inviato una email con i dati per il bonifico. La spedizione parte alla ricezione del pagamento."
              : "Stiamo confermando il pagamento con Stripe: ricevi l'email di conferma appena risulta andato a buon fine (di solito pochi secondi)."}
          </div>
          <div className="timeline" style={{ width: "100%" }}>
            {STEPS.map((s, i) => (
              <div key={s.status} className={i <= simplifiedIndex ? "done" : ""}>
                {s.label}
              </div>
            ))}
          </div>
          {order.trackingNumber && trackingUrlFor(order.trackingCarrier, order.trackingNumber) ? (
            <a className="btn btn-line" href={trackingUrlFor(order.trackingCarrier, order.trackingNumber)!} target="_blank" rel="noreferrer">
              Traccia la spedizione ({order.trackingCarrier} {order.trackingNumber})
            </a>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
            {order.items.map((item) => (
              <div key={item.id} className="r" style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                <span>
                  {item.quantity} × {item.nameSnapshot}
                </span>
                <span>{formatEuro(item.lineTotalCents)}</span>
              </div>
            ))}
            <div className="r" style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
              <span>Spedizione</span>
              <span>{order.shippingCents ? formatEuro(order.shippingCents) : "Gratis"}</span>
            </div>
            {order.importFeeCents > 0 ? (
            <div className="r" style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
              <span>Spese di importazione</span>
              <span>{order.importFeeCents ? formatEuro(order.importFeeCents) : "Gratis"}</span>
            </div>
            ) : null}
            <div className="r t" style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
              <span>Totale</span>
              <span>{formatEuro(order.totalCents)}</span>
            </div>
            <span className="muted" style={{ fontSize: 12 }}>
              Prezzi IVA inclusa (di cui IVA: {formatEuro(order.invoiceVatCents)}).
            </span>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link className="btn btn-dark" href="/account">
              Segui l&apos;ordine
            </Link>
            <Link className="btn btn-line" href="/">
              Torna al negozio
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
