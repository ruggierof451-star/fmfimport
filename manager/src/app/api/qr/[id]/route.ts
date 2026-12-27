import { NextResponse } from "next/server";
import { requirePerm } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { qrPng } from "@/lib/inventory/labels";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requirePerm("read"))) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const { id } = await params;
  const sku = await prisma.invSku.findUnique({ where: { id }, select: { qrToken: true } });
  if (!sku) return new NextResponse("Non trovato", { status: 404 });
  return new NextResponse(new Uint8Array(await qrPng(sku.qrToken)), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
}
