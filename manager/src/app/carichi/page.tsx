import { prisma } from "@/lib/prisma";
import { ReceiveForm } from "@/components/inv/forms";
import { ReceiptActions } from "@/components/inv/receipt-actions";
import { currentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatEur } from "@/lib/inventory/money";

export const dynamic = "force-dynamic";

export default async function CarichiPage() {
  const user = await currentUser();
  const canEdit = can(user?.role, "stock");
  const [skus, receipts] = await Promise.all([
    prisma.invSku.findMany({ where: { active: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    prisma.invReceipt.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { supplier: true, lines: true } }),
  ]);
  const names = new Map(skus.map((s) => [s.id, s.name]));
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ReceiveForm skus={skus} />
      <h2 style={{ fontSize: 16 }}>Ultimi carichi</h2>
      {receipts.map((r) => {
        const known = r.lines.every((l) => l.unitCostCents != null);
        const total = r.lines.reduce((a, l) => a + (l.unitCostCents ?? 0) * l.qty, 0);
        return (
          <div className="admin-card" key={r.id} style={r.voidedAt ? { opacity: 0.6 } : undefined}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <b>{r.supplier?.name ?? "Fornitore non indicato"}{r.reference ? ` · ${r.reference}` : ""}</b>
              <span className="muted" style={{ fontSize: 13 }}>{r.createdAt.toLocaleString("it-IT", { timeZone: "Europe/Rome" })} · {r.createdBy}</span>
            </div>
            <div style={{ margin: "6px 0" }}>{r.lines.map((l) => `${l.qty}× ${names.get(l.skuId) ?? l.skuId}`).join(", ")}</div>
            <div style={{ fontSize: 14 }}>{can(user?.role, "costs") ? <>Costo totale: <b>{known ? formatEur(total) : "da completare"}</b></> : null} {r.voidedAt && <span className="inv-pill err">Annullato: {r.voidReason}</span>}</div>
            {canEdit && !r.voidedAt && <ReceiptActions id={r.id} supplier={r.supplier?.name ?? ""} reference={r.reference ?? ""} note={r.note ?? ""} canVoid={can(user?.role, "adjust")}
              lines={r.lines.map((l) => ({ id: l.id, label: names.get(l.skuId) ?? l.skuId, qty: l.qty, totalEur: l.unitCostCents == null ? null : (l.unitCostCents * l.qty / 100).toFixed(2).replace(".", ",") }))} />}
          </div>
        );
      })}
      {!receipts.length && <div className="admin-card muted">Nessun carico ancora.</div>}
    </div>
  );
}
