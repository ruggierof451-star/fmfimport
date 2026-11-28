"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sendStockBackEmail } from "@/lib/email";
import { absoluteUrl } from "@/lib/site";
import { cleanProductName } from "@/lib/product-art";

const schema = z.object({
  productId: z.string().min(1),
  email: z.string().email("Inserisci un'email valida."),
});

/**
 * Richiesta "avvisami quando torna disponibile": il cliente lascia l'email su un prodotto
 * esaurito. Se esiste già una richiesta per quella coppia prodotto+email, viene riusata
 * (e l'eventuale avviso precedente azzerato, così riceverà il prossimo rientro).
 */
export async function requestStockAlertAction(input: {
  productId: string;
  email: string;
}): Promise<{ ok: boolean; error?: string; message?: string }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  const email = parsed.data.email.toLowerCase().trim();

  const product = await prisma.product.findUnique({
    where: { id: parsed.data.productId },
    select: { id: true, published: true },
  });
  if (!product || !product.published) return { ok: false, error: "Prodotto non disponibile." };

  await prisma.stockAlert.upsert({
    where: { productId_email: { productId: product.id, email } },
    create: { productId: product.id, email },
    update: { notifiedAt: null, createdAt: new Date() },
  });

  return { ok: true, message: "Ti avviseremo via email appena il prodotto torna disponibile." };
}

/**
 * Invia l'avviso a chi aspettava questo prodotto, quando torna disponibile. Idempotente:
 * ogni richiesta viene avvisata una sola volta (notifiedAt). Da chiamare quando le scorte
 * passano da 0 a un valore maggiore di zero.
 */
export async function notifyStockBack(productId: string): Promise<number> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { name: true, slug: true },
  });
  if (!product) return 0;

  const alerts = await prisma.stockAlert.findMany({ where: { productId, notifiedAt: null } });
  if (!alerts.length) return 0;

  const productName = cleanProductName(product.name);
  const productUrl = absoluteUrl(`/prodotto/${product.slug}`);

  let sent = 0;
  for (const alert of alerts) {
    const res = await sendStockBackEmail({ to: alert.email, productName, productUrl }).catch((err) => {
      console.error("[stock-alert] invio avviso fallito:", err);
      return { ok: false as const };
    });
    if (res.ok) {
      await prisma.stockAlert.update({ where: { id: alert.id }, data: { notifiedAt: new Date() } });
      sent++;
    }
  }
  return sent;
}
