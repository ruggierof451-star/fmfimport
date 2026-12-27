import { NextResponse, type NextRequest } from "next/server";
import { requirePerm } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildLabelsPdf } from "@/lib/inventory/labels";

export async function GET(req: NextRequest) {
  if (!(await requirePerm("read"))) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const ids = (sp.get("ids") ?? "").split(",").filter(Boolean).slice(0, 200);
  const copies = Math.min(Math.max(parseInt(sp.get("copies") ?? "1") || 1, 1), 48);
  if (!ids.length) return NextResponse.json({ error: "Nessun prodotto selezionato." }, { status: 400 });
  const skus = await prisma.invSku.findMany({ where: { id: { in: ids } }, include: { stocks: { include: { location: true }, take: 1, orderBy: { qty: "desc" } } } });
  if (!skus.length) return NextResponse.json({ error: "Prodotti non trovati." }, { status: 404 });
  const labels = skus.flatMap((s) => Array.from({ length: copies }, () => ({ code: s.code, name: s.name, language: s.language, format: s.format, qrToken: s.qrToken })));
  const layout = sp.get("layout") === "single" ? "single" : "a4";
  const num = (k: string) => { const v = parseFloat(sp.get(k) ?? ""); return v > 10 && v < 200 ? v : undefined; };
  const pdf = await buildLabelsPdf(labels, { layout, wMm: num("w"), hMm: num("h") });
  return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": "inline; filename=etichette-fmf.pdf", "Cache-Control": "private, no-store" } });
}
