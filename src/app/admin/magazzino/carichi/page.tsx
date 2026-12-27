import { prisma } from "@/lib/prisma";
import { ReceiveForm } from "@/components/inv/forms";
import { formatEur } from "@/lib/inventory/money";

export const dynamic = "force-dynamic";

export default async function CarichiPage() {
  const [skus, receipts] = await Promise.all([
    prisma.invSku.findMany({ where: { active: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    prisma.invReceipt.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { supplier: true, lines: true } }),
  ]);
  const names = new Map(skus.map((s) => [s.id, s.name]));
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ReceiveForm skus={skus} />
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 16 }}>Ultimi carichi</h2>
        <table className="admin"><thead><tr><th>Data</th><th>Fornitore</th><th>Documento</th><th>Righe</th><th>Costo totale</th><th>Operatore</th></tr></thead>
          <tbody>{receipts.map((r) => { const known = r.lines.every((l) => l.unitCostCents != null); return (
            <tr key={r.id}><td>{r.createdAt.toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</td><td>{r.supplier?.name ?? "—"}</td><td>{r.reference ?? "—"}</td><td>{r.lines.map((l) => `${l.qty}× ${names.get(l.skuId) ?? l.skuId}`).join(", ")}</td><td>{known ? formatEur(r.lines.reduce((a, l) => a + (l.unitCostCents ?? 0) * l.qty, 0)) : "da completare"}</td><td>{r.createdBy}</td></tr>); })}</tbody></table>
      </div>
    </div>
  );
}
