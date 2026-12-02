import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { computeCartTotals } from "@/lib/pricing";
import { getPricingSettings, toShippingRules } from "@/lib/settings";
import { cleanProductName } from "@/lib/product-art";
import { findVariant, lineHasSellablePrice, lineIsOutOfStock, lineMaxQty, lineUnitPriceCents } from "@/lib/variants";
import { cutoutUrlIfReady } from "@/lib/image-cutout";
import { displayImageUrl } from "@/lib/blob-image";
import { getSession, getCurrentUser } from "@/lib/auth";
import { validateDiscountCode, type DiscountValidation } from "@/lib/discounts";

/**
 * Unica fonte di verità per i prezzi del carrello. Il client manda solo {productId, quantity}
 * e, se presente, il codice sconto digitato: ogni prezzo, sconto, spedizione e disponibilità
 * viene ricalcolato qui dal database corrente. Non fidarsi MAI di un prezzo o di uno sconto
 * inviato dal browser (vale anche al checkout).
 */
const bodySchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string(),
        quantity: z.number().int().positive().max(999),
        packaging: z.enum(["SEALED", "NO_WRAP", "DAMAGED"]).optional(),
        variantId: z.string().optional(),
      })
    )
    .max(200),
  couponCode: z.string().max(40).optional(),
});

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Richiesta non valida." }, { status: 400 });
  }

  const { items, couponCode } = parsed.data;
  // Come al checkout: il ruolo nel cookie può essere superato (rivenditore appena
  // revocato), quindi per il prezzo si rilegge il ruolo vero dal database.
  // Tutto in parallelo: il carrello deve rispondere in un colpo solo.
  const [settings, session, products] = await Promise.all([
    getPricingSettings(),
    getSession(),
    prisma.product.findMany({
      where: { id: { in: items.map((i) => i.productId) } },
      include: { variants: true, resellerTiers: true },
    }),
  ]);
  const shipping = toShippingRules(settings);
  const [currentUser, discount] = await Promise.all([
    session ? getCurrentUser() : null,
    couponCode ? validateDiscountCode(couponCode, { userId: session?.userId, email: session?.email }) : ({ ok: false } as DiscountValidation),
  ]);
  const isReseller = currentUser?.role === "RESELLER";
  const byId = new Map(products.map((p) => [p.id, p]));

  // variantId nelle risposte: indica quale riga del carrello toccare (assente = prodotto
  // principale, in tutte le confezioni).
  const removed: { productId: string; variantId?: string; reason: "not_found" | "unpublished" | "not_for_sale" }[] = [];
  const adjusted: { productId: string; variantId?: string; requestedQty: number; availableQty: number }[] = [];

  const lines = items.flatMap((item) => {
    const product = byId.get(item.productId);
    if (!product) {
      removed.push({ productId: item.productId, variantId: item.variantId, reason: "not_found" });
      return [];
    }
    if (!product.published) {
      removed.push({ productId: item.productId, variantId: item.variantId, reason: "unpublished" });
      return [];
    }
    const variant = findVariant(product.variants, item.variantId);
    if (item.variantId && !variant) {
      // variante eliminata dall'admin nel frattempo
      removed.push({ productId: item.productId, variantId: item.variantId, reason: "not_found" });
      return [];
    }
    if (lineIsOutOfStock(product.stockQty, variant)) {
      removed.push({ productId: item.productId, reason: "not_found" });
      return [];
    }
    const cap = lineMaxQty(product.stockQty, variant);
    const quantity = Math.min(item.quantity, cap);
    if (quantity < item.quantity) {
      adjusted.push({ productId: item.productId, variantId: item.variantId, requestedQty: item.quantity, availableQty: cap });
    }
    // Le varianti non hanno scelta di confezione.
    const packaging = variant ? ("SEALED" as const) : (item.packaging ?? "SEALED");
    if (!lineHasSellablePrice(product, variant, isReseller, packaging, quantity)) {
      removed.push({ productId: item.productId, variantId: item.variantId, reason: "not_for_sale" });
      return [];
    }
    return [{ product, variant, quantity, packaging }];
  });

  const totals = computeCartTotals(
    lines.map(({ product, variant, quantity, packaging }) => ({
      unitPriceCents: lineUnitPriceCents(product, variant, isReseller, packaging, quantity),
      quantity,
      isImport: product.onOrder,
      weightGrams: product.weightGrams,
    })),
    shipping,
    discount.ok ? discount.percentOffBps : 0
  );

  const lineDetails = await Promise.all(
    lines.map(async ({ product, variant, quantity, packaging }, i) => ({
      productId: product.id,
      variantId: variant?.id,
      variantName: variant?.name,
      slug: product.slug,
      name: cleanProductName(product.name),
      type: product.type,
      language: product.language,
      imageUrl: product.imageUrl ? cutoutUrlIfReady(product.slug) ?? displayImageUrl(product.imageUrl) : null,
      quantity,
      packaging,
      unitPriceCents: totals.lines[i].unitPriceCents,
      isResellerPrice: !variant && isReseller && (product.resellerPriceCents != null || product.resellerTiers.length > 0),
      lineTotalCents: totals.lines[i].lineTotalCents,
      isImport: product.onOrder,
    }))
  );

  return NextResponse.json({
    lines: lineDetails,
    totals,
    removed,
    adjusted,
    coupon:
      couponCode && couponCode.trim()
        ? discount.ok
          ? { code: discount.code, percentOffBps: discount.percentOffBps }
          : { error: discount.error ?? "Codice sconto non valido." }
        : null,
  });
}
