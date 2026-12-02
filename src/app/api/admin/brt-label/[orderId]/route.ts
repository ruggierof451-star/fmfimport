import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

/** Serve il PDF dell'etichetta BRT salvata per un ordine (solo admin). */
export async function GET(_req: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });

  const { orderId } = await params;
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { brtLabelPdf: true, orderNumber: true } });
  if (!order?.brtLabelPdf) return NextResponse.json({ error: "Etichetta non trovata." }, { status: 404 });

  return new NextResponse(new Uint8Array(order.brtLabelPdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="etichetta-${order.orderNumber}.pdf"`,
    },
  });
}
