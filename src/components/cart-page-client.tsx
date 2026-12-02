"use client";

import Link from "next/link";
import Image from "next/image";
import { useCart, useCartRows } from "@/components/cart-context";
import { ShipBar } from "@/components/cart-drawer";
import { CouponField } from "@/components/coupon-field";
import { formatEuro } from "@/lib/pricing";
import { isOptimizableImage } from "@/lib/image-host";
import { PACKAGING_LABEL } from "@/lib/catalog";

export function CartPageClient() {
  const rows = useCartRows();
  const { items, quote, setQuantity, removeItem, count } = useCart();

  if (items.length === 0) {
    return (
      <main className="wrap page" style={{ gap: 24 }}>
        <h1 style={{ fontSize: "clamp(26px,3vw,34px)", fontWeight: 500 }}>Carrello</h1>
        <div className="empty">
          <b>Il carrello è vuoto</b>
          <p>Scegli tra i prodotti Pokémon, One Piece, Yu-Gi-Oh! e Dragon Ball del catalogo.</p>
          <Link className="btn btn-dark btn-sm" href="/">
            Vai al catalogo
          </Link>
        </div>
      </main>
    );
  }

  const totals = quote?.totals;

  return (
    <main className="wrap page" style={{ gap: 24 }}>
      <h1 style={{ fontSize: "clamp(26px,3vw,34px)", fontWeight: 500 }}>Carrello</h1>
      {quote?.adjusted.length ? (
        <div className="alert info">
          La disponibilità di alcuni articoli è cambiata: le quantità sono state adeguate allo stock reale.
        </div>
      ) : null}
      <div className="two">
        <div className="a">
          {rows.map(({ key, line }) => !line ? (
              <div className="line" key={key} aria-busy="true">
                <div className="tx muted">Aggiungo al carrello…</div>
              </div>
            ) : (
            <div className="line" key={key}>
              <Link className="im" href={`/prodotto/${line.slug}`} aria-hidden="true" tabIndex={-1}>
                {line.imageUrl ? (
                  <Image src={line.imageUrl} alt="" fill sizes="86px" style={{ objectFit: "contain" }} unoptimized={!isOptimizableImage(line.imageUrl)} />
                ) : null}
              </Link>
              <div className="tx">
                <Link href={`/prodotto/${line.slug}`}>{line.name}</Link>
                <span className="muted" style={{ fontSize: 13 }}>
                  {line.language} · {formatEuro(line.unitPriceCents)} cad.
                  {line.variantName ? ` · ${line.variantName}` : ""}
                    {line.packaging && line.packaging !== "SEALED" ? ` · ${PACKAGING_LABEL[line.packaging]}` : ""}
                  {line.isResellerPrice ? (
                    <>
                      {" "}
                      · <b className="ok">prezzo rivenditore</b>
                    </>
                  ) : null}
                </span>
              </div>
              <div className="rt">
                <div className="qty">
                  <button onClick={() => setQuantity(line.productId, line.quantity - 1, line.packaging, line.variantId)} aria-label="Diminuisci">
                    −
                  </button>
                  <input readOnly value={line.quantity} />
                  <button onClick={() => setQuantity(line.productId, line.quantity + 1, line.packaging, line.variantId)} aria-label="Aumenta">
                    +
                  </button>
                </div>
                <span className="tot">{formatEuro(line.lineTotalCents)}</span>
                <button className="x" aria-label="Rimuovi" onClick={() => removeItem(line.productId, line.packaging, line.variantId)}>
                  ×
                </button>
              </div>
            </div>
          ))}
          <Link href="/" style={{ fontWeight: 700 }}>
            ← Continua lo shopping
          </Link>
        </div>
        <div className="b">
          {totals ? (
            <div className="sum">
              {totals.hasNormalShipment ? (
                <ShipBar
                  missing={totals.freeShippingRemainderCents}
                  pct={Math.min(100, (totals.subtotalCents / Math.max(1, totals.subtotalCents + totals.freeShippingRemainderCents)) * 100)}
                />
              ) : null}
              <div className="r">
                <span>Prodotti ({count})</span>
                <span>{formatEuro(totals.subtotalCents)}</span>
              </div>
              <CouponField />
              {totals.discountCents > 0 ? (
                <div className="r ok">
                  <span>Sconto</span>
                  <span>−{formatEuro(totals.discountCents)}</span>
                </div>
              ) : null}
              <div className="r">
                <span>Spedizione</span>
                <span>{totals.shippingCents ? formatEuro(totals.shippingCents) : <b className="ok">Gratis</b>}</span>
              </div>
              {totals.hasImportShipment ? (
                <div className="r">
                  <span>Spese di importazione</span>
                  <span>{totals.importFeeCents ? formatEuro(totals.importFeeCents) : <b className="ok">Gratis</b>}</span>
                </div>
              ) : null}
              <div className="r t">
                <span>Totale</span>
                <span>{formatEuro(totals.totalCents)}</span>
              </div>
              <Link href="/checkout" className="btn btn-gold">
                Procedi al checkout
              </Link>
              <span className="muted" style={{ fontSize: 13, textAlign: "center" }}>
                Puoi acquistare anche senza registrarti.
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
