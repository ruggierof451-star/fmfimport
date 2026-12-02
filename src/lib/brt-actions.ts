"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { createBrtShipment, confirmBrtShipment, deleteBrtShipment, canActOnBrtShipment, BrtError } from "@/lib/brt";

type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * Messaggio d'errore da mostrare all'admin. Prima si cercava di distinguere solo gli errori
 * BRT (BrtError) da un messaggio generico fisso per tutto il resto — ma così un errore di
 * tutt'altra natura (es. database, un bug) spariva dietro "Errore di comunicazione con BRT",
 * fuorviante e impossibile da diagnosticare senza guardare i log del server. Ora si mostra
 * sempre il messaggio reale dell'errore, qualunque sia la causa.
 */
function describeError(err: unknown): string {
  if (err instanceof BrtError) return err.message;
  if (err instanceof Error) return err.message;
  return "Errore imprevisto (vedi i log del server per i dettagli).";
}

/** Crea la spedizione su BRT per questo ordine e salva etichetta e riferimenti. */
export async function generateBrtLabelAction(orderId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Non autorizzato." };

  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) return { ok: false, error: "Ordine non trovato." };
  if (order.brtParcelId) return { ok: false, error: "Etichetta già generata: cancellala prima di rigenerarla." };

  try {
    const result = await createBrtShipment(order);
    await prisma.$transaction([
      prisma.order.update({
        where: { id: orderId },
        data: {
          brtNumericRef: result.numericRef,
          brtAlphanumericRef: result.alphanumericRef,
          brtParcelId: result.parcelId,
          brtLabelPdf: new Uint8Array(result.labelPdf),
          brtCreatedAt: new Date(),
          brtConfirmedAt: null,
          brtWeightKg: result.weightKg,
          brtParcelNumberFrom: result.parcelNumberFrom,
          brtParcelNumberTo: result.parcelNumberTo,
          brtServiceTypeCode: result.serviceTypeCode,
          brtPricingConditionCode: result.pricingConditionCode,
          trackingCarrier: "BRT",
          trackingNumber: result.trackingByParcelId,
        },
      }),
      prisma.orderStatusHistory.create({
        data: { orderId, status: order.status, note: `Etichetta BRT generata (collo ${result.parcelId}).`, changedBy: admin.email },
      }),
    ]);
  } catch (err) {
    const message = describeError(err);
    console.error("[brt] generazione etichetta fallita:", err);
    return { ok: false, error: message };
  }

  revalidatePath(`/admin/etichette/${orderId}`);
  revalidatePath("/admin/etichette");
  return { ok: true };
}

/** Conferma la spedizione (visibile alla filiale): possibile solo 5 minuti dopo la generazione. */
export async function confirmBrtLabelAction(orderId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Non autorizzato." };

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { ok: false, error: "Ordine non trovato." };
  if (order.brtConfirmedAt) return { ok: false, error: "Spedizione già confermata." };
  if (!canActOnBrtShipment(order.brtCreatedAt)) {
    return { ok: false, error: "Devono passare almeno 5 minuti dalla generazione dell'etichetta prima di poter confermare." };
  }

  try {
    await confirmBrtShipment(order);
  } catch (err) {
    const message = describeError(err);
    console.error("[brt] conferma spedizione fallita:", err);
    return { ok: false, error: message };
  }

  await prisma.$transaction([
    prisma.order.update({ where: { id: orderId }, data: { brtConfirmedAt: new Date() } }),
    prisma.orderStatusHistory.create({
      data: { orderId, status: order.status, note: "Spedizione BRT confermata (inviata alla filiale).", changedBy: admin.email },
    }),
  ]);

  revalidatePath(`/admin/etichette/${orderId}`);
  return { ok: true };
}

/** Cancella la spedizione (solo se non ancora confermata), per correggerla e rigenerarla. */
export async function deleteBrtLabelAction(orderId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Non autorizzato." };

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { ok: false, error: "Ordine non trovato." };
  if (order.brtConfirmedAt) return { ok: false, error: "Spedizione già confermata: non può più essere cancellata da qui." };
  if (!order.brtParcelId) return { ok: false, error: "Nessuna etichetta da cancellare." };
  if (!canActOnBrtShipment(order.brtCreatedAt)) {
    return { ok: false, error: "Devono passare almeno 5 minuti dalla generazione dell'etichetta prima di poterla cancellare." };
  }

  try {
    await deleteBrtShipment(order);
  } catch (err) {
    const message = describeError(err);
    console.error("[brt] cancellazione spedizione fallita:", err);
    return { ok: false, error: message };
  }

  await prisma.$transaction([
    prisma.order.update({
      where: { id: orderId },
      data: {
        brtNumericRef: null,
        brtAlphanumericRef: null,
        brtParcelId: null,
        brtLabelPdf: null,
        brtCreatedAt: null,
        brtConfirmedAt: null,
        brtWeightKg: null,
        brtParcelNumberFrom: null,
        brtParcelNumberTo: null,
        brtServiceTypeCode: null,
        brtPricingConditionCode: null,
        trackingCarrier: null,
        trackingNumber: null,
      },
    }),
    prisma.orderStatusHistory.create({
      data: { orderId, status: order.status, note: "Etichetta BRT cancellata.", changedBy: admin.email },
    }),
  ]);

  revalidatePath(`/admin/etichette/${orderId}`);
  revalidatePath("/admin/etichette");
  return { ok: true };
}
