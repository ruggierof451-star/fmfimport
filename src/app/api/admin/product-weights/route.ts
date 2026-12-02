import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

/**
 * Pesi dei prodotti per le etichette BRT (solo admin), per i lavori in blocco.
 * GET: elenco dei prodotti (non eliminati) con tipo, set e peso attuale.
 * POST: imposta il peso in grammi di più prodotti insieme, registrando ogni modifica
 * nello storico del prodotto. Il peso non è mostrato ai clienti, quindi non serve
 * aggiornare le pagine del sito.
 */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const products = await prisma.product.findMany({
    where: { deletedAt: null },
    select: { id: true, slug: true, name: true, game: true, language: true, category: true, setName: true, type: true, weightGrams: true },
    orderBy: [{ category: "asc" }, { type: "asc" }, { name: "asc" }],
  });
  return NextResponse.json({ products });
}

const bodySchema = z.object({
  items: z
    .array(z.object({ productId: z.string().min(1), weightGrams: z.number().int().min(1).max(30000) }))
    .min(1)
    .max(200),
});

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dati non validi." }, { status: 400 });

  const ids = parsed.data.items.map((i) => i.productId);
  const current = new Map(
    (await prisma.product.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true, weightGrams: true } })).map((p) => [p.id, p.weightGrams])
  );
  let updated = 0;
  const missing: string[] = [];
  for (const { productId, weightGrams } of parsed.data.items) {
    if (!current.has(productId)) {
      missing.push(productId);
      continue;
    }
    const old = current.get(productId);
    if (old === weightGrams) continue;
    await prisma.product.update({
      where: { id: productId },
      data: {
        weightGrams,
        changeLogs: { create: { field: "Peso (grammi)", oldValue: old == null ? null : String(old), newValue: String(weightGrams), changedBy: admin.email } },
      },
    });
    updated++;
  }
  return NextResponse.json({ ok: true, updated, missing });
}
