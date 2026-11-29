"use server";

import { prisma } from "@/lib/prisma";
import { GAME_LABEL } from "@/lib/catalog";
import { unitPriceCentsFor, formatEuro } from "@/lib/pricing";
import { isOutOfStock } from "@/lib/stock";
import { cleanProductName } from "@/lib/product-art";
import { productImageAlt } from "@/lib/seo";
import { productArt } from "@/lib/product-art";
import { displayImageUrl } from "@/lib/blob-image";
import { isOptimizableImage } from "@/lib/image-host";

export interface WishlistCardDTO {
  id: string;
  slug: string;
  name: string;
  alt: string;
  meta: string;
  lang: string;
  priceFormatted: string;
  soldOut: boolean;
  isNew: boolean;
  isPreorder: boolean;
  bgrade: boolean;
  imageUrl: string | null;
  unoptimized: boolean;
  artSvg: string | null;
}

/**
 * Prepara i dati già pronti (immagine, prezzo, etichette) dei prodotti nella lista
 * desideri, a partire dagli id salvati nel browser. Solo prodotti ancora in vendita,
 * nell'ordine in cui sono stati aggiunti.
 */
export async function getWishlistProductsAction(ids: string[]): Promise<WishlistCardDTO[]> {
  const clean = Array.from(new Set((ids ?? []).filter((x) => typeof x === "string"))).slice(0, 100);
  if (!clean.length) return [];
  const products = await prisma.product.findMany({
    where: { id: { in: clean }, published: true, archived: false, deletedAt: null, priceCents: { not: null } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return clean
    .map((id) => byId.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => {
      const displayUrl = p.imageUrl ? displayImageUrl(p.imageUrl) : null;
      return {
        id: p.id,
        slug: p.slug,
        name: cleanProductName(p.name),
        alt: productImageAlt(p),
        meta: `${GAME_LABEL[p.game]} · ${p.type}`,
        lang: p.language,
        priceFormatted: p.priceCents != null ? formatEuro(unitPriceCentsFor(p, false)) : "",
        soldOut: isOutOfStock(p.stockQty),
        isNew: p.isNew,
        isPreorder: p.isPreorder,
        bgrade: p.condition === "B_GRADE",
        imageUrl: displayUrl,
        unoptimized: displayUrl ? !isOptimizableImage(displayUrl) : true,
        artSvg: displayUrl ? null : productArt({ type: p.type, code: p.setCode, setName: p.setName, game: p.game }),
      };
    });
}
