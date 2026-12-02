import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { autoPriceCents, type VatRegimeValue } from "@/lib/pricing";

/**
 * Ricalcolo in blocco dei prezzi dal costo (solo admin, dietro PIN).
 * Prezzo = costo + 20% netto + Stripe (1,5% + 0,25 €), IVA inclusa secondo il regime.
 *
 * Regime usato: i prodotti Toreca e quelli su ordinazione restano in regime ordinario;
 * con `stockToMargin` i prodotti in magazzino non Toreca passano al regime del margine
 * (decisione dell'admin: la merce già in magazzino si vende col regime del margine).
 * GET = anteprima (niente viene salvato); POST { apply: true } = salva, con storico.
 * I prodotti senza costo non vengono toccati.
 */
const bodySchema = z.union([
  z.object({ apply: z.literal(true), stockToMargin: z.boolean().default(true) }),
  // Prezzo fissato a mano per alcuni prodotti: esclusi da qui in poi dal calcolo automatico.
  z.object({
    manual: z.array(z.object({ productId: z.string().min(1), priceCents: z.number().int().min(0) })).min(1).max(200),
  }),
]);

async function plan(stockToMargin: boolean) {
  const products = await prisma.product.findMany({
    where: { deletedAt: null, supplierCostCents: { not: null }, priceManual: false },
    select: {
      id: true,
      slug: true,
      name: true,
      onOrder: true,
      priceCents: true,
      supplierCostCents: true,
      vatRegime: true,
      vatRateBps: true,
      costVatTreatment: true,
      supplierLink: { select: { supplierName: true } },
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
  return products.map((p) => {
    const isToreca = p.supplierLink?.supplierName === "Toreca";
    const regime: VatRegimeValue = isToreca || p.onOrder ? "ORDINARY" : stockToMargin ? "MARGIN" : p.vatRegime;
    const r = autoPriceCents(p.supplierCostCents!, regime, {
      vatRateBps: p.vatRateBps,
      costIncludesVat: p.costVatTreatment === "GROSS_WITH_VAT",
    });
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      source: isToreca ? "Toreca" : p.onOrder ? "su ordinazione" : "magazzino",
      costCents: p.supplierCostCents!,
      oldRegime: p.vatRegime,
      regime,
      oldPriceCents: p.priceCents,
      newPriceCents: r.priceCents,
    };
  });
}

export async function GET(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const stockToMargin = new URL(req.url).searchParams.get("stockToMargin") !== "0";
  const [rows, withoutCost] = await Promise.all([
    plan(stockToMargin),
    prisma.product.findMany({ where: { deletedAt: null, supplierCostCents: null }, select: { id: true, name: true, priceCents: true } }),
  ]);
  return NextResponse.json({ rows, withoutCost });
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi." }, { status: 400 });

  if ("manual" in parsed.data) {
    let updated = 0;
    for (const { productId, priceCents } of parsed.data.manual) {
      const p = await prisma.product.findFirst({ where: { id: productId, deletedAt: null }, select: { priceCents: true, priceManual: true } });
      if (!p) continue;
      const logs = [];
      if (p.priceCents !== priceCents) logs.push({ field: "Prezzo di vendita (centesimi)", oldValue: p.priceCents == null ? null : String(p.priceCents), newValue: String(priceCents), changedBy: admin.email });
      if (!p.priceManual) logs.push({ field: "Prezzo fisso a mano", oldValue: "false", newValue: "true", changedBy: admin.email });
      if (!logs.length) continue;
      await prisma.product.update({ where: { id: productId }, data: { priceCents, priceManual: true, changeLogs: { create: logs } } });
      updated++;
    }
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, updated });
  }

  const rows = await plan(parsed.data.stockToMargin);
  let updated = 0;
  for (const r of rows) {
    const logs = [];
    if (r.oldPriceCents !== r.newPriceCents) {
      logs.push({ field: "Prezzo di vendita (centesimi)", oldValue: r.oldPriceCents == null ? null : String(r.oldPriceCents), newValue: String(r.newPriceCents), changedBy: admin.email });
    }
    if (r.oldRegime !== r.regime) logs.push({ field: "Regime IVA", oldValue: r.oldRegime, newValue: r.regime, changedBy: admin.email });
    if (!logs.length) continue;
    await prisma.product.update({
      where: { id: r.id },
      data: { priceCents: r.newPriceCents, vatRegime: r.regime, changeLogs: { create: logs } },
    });
    updated++;
  }
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, updated, total: rows.length });
}
