"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useWishlist } from "@/components/wishlist-context";
import { getWishlistProductsAction, type WishlistCardDTO } from "@/lib/wishlist-actions";
import { WishlistButton } from "@/components/wishlist-button";

export function WishlistPageClient() {
  const { ids, count } = useWishlist();
  const [products, setProducts] = useState<WishlistCardDTO[] | null>(null);

  useEffect(() => {
    let active = true;
    getWishlistProductsAction(ids).then((p) => active && setProducts(p));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(",")]);

  if (count === 0) {
    return (
      <div className="empty">
        <b>La tua lista desideri è vuota</b>
        <p className="muted">Tocca il cuore su un prodotto per salvarlo qui e ritrovarlo facilmente.</p>
        <Link href="/" className="btn btn-dark">Vai al catalogo</Link>
      </div>
    );
  }

  if (products === null) return <p className="muted">Caricamento…</p>;

  return (
    <div className="wishlist-grid">
      {products.map((p) => (
        <article className="card" key={p.id}>
          <Link className="img" href={`/prodotto/${p.slug}`} aria-label={p.name}>
            {p.imageUrl ? (
              <Image src={p.imageUrl} alt={p.alt} fill sizes="(max-width:640px) 45vw, 220px" style={{ objectFit: "contain" }} unoptimized={p.unoptimized} />
            ) : p.artSvg ? (
              <span dangerouslySetInnerHTML={{ __html: p.artSvg }} />
            ) : null}
            <span className="tags">
              {p.isNew && !p.soldOut ? <span className="tag gold">Nuovo</span> : null}
              {p.isPreorder ? <span className="tag">Preordine</span> : null}
              {p.soldOut ? <span className="tag soldout">Esaurito</span> : null}
              {p.bgrade ? <span className="tag line">B-Grade</span> : null}
            </span>
            <span className="lang">{p.lang}</span>
          </Link>
          <WishlistButton productId={p.id} className="wish-btn card-wish" />
          <div className="body">
            <div className="meta">{p.meta}</div>
            <Link className="name" href={`/prodotto/${p.slug}`}>{p.name}</Link>
            {p.priceFormatted ? <div className="price">{p.priceFormatted}</div> : null}
          </div>
        </article>
      ))}
    </div>
  );
}
