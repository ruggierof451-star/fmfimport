import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { currentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatEur, lotRemainingCost } from "@/lib/inventory/money";
import { qrUrl, getSkuSummary } from "@/lib/inventory/queries";
import { SkuActions } from "@/components/inv/sku-actions";
import { LocationForm } from "@/components/inv/forms";
import { SkuEdit } from "@/components/inv/sku-edit";
import { CostToggle } from "@/components/inv/cost-toggle";

export const dynamic = "force-dynamic";

export default async function SkuPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const seeCosts = can(user?.role, "costs");
  const [sku, summary, locations, movements, lots] = await Promise.all([
    prisma.invSku.findUnique({ where: { id } }),
    getSkuSummary({ id }),
    prisma.invLocation.findMany({ where: { active: true }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
    prisma.invMovement.findMany({ where: { skuId: id }, orderBy: { seq: "desc" }, take: 40 }),
    prisma.invLot.findMany({ where: { skuId: id }, orderBy: { createdAt: "asc" } }),
  ]);
  if (!sku || !summary) notFound();
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="inv-grid">
        <SkuActions initial={summary} locations={locations} role={user?.role ?? "VIEWER"} />
        <div className="admin-card">
          <h2 style={{ fontSize: 16 }}>Etichetta QR</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/qr/${sku.id}`} alt={`QR ${sku.code}`} width={200} height={200} />
          <p className="muted" style={{ fontSize: 12, wordBreak: "break-all" }}>{qrUrl(sku.qrToken)}</p>
          <a className="btn btn-dark btn-sm" href={`/api/etichette.pdf?ids=${sku.id}`} target="_blank">Stampa / ristampa etichetta</a>
          <p className="muted" style={{ fontSize: 12 }}>La ristampa non crea prodotti né movimenti: il QR resta valido anche per carichi futuri.</p>
          {can(user?.role, "stock") && <div style={{ marginTop: 10 }}><SkuEdit key={summary.onHand} sku={sku} canArchive={can(user?.role, "adjust")} canAdjust={can(user?.role, "adjust")} onHand={summary.onHand} /></div>}
          {summary.composition && <p style={{ fontSize: 13 }}>Composizione: {summary.composition.units} × {summary.composition.childName}</p>}
        </div>
      </div>
      {seeCosts && <CostToggle>
        <div className="admin-card" style={{ overflowX: "auto" }}>
          <h2 style={{ fontSize: 16 }}>Lotti e costi</h2>
          <table className="admin"><thead><tr><th>Lotto</th><th>Ricevuti</th><th>Rimasti</th><th>Costo totale</th><th>Valore residuo</th><th>Origine</th></tr></thead>
            <tbody>{lots.map((l) => <tr key={l.id}><td>{l.code ?? l.id.slice(-6)}</td><td>{l.receivedQty}</td><td>{l.receivedQty - l.consumedQty}</td><td>{formatEur(l.totalCostCents)}</td><td>{l.totalCostCents == null ? "da completare" : formatEur(lotRemainingCost(l.totalCostCents, l.receivedQty, l.consumedQty))}</td><td>{l.parentLotId ? (l.originFifo ? "scorporo · FIFO (non verificato)" : "scorporo · lotto verificato") : "carico"}</td></tr>)}</tbody></table>
        </div>
      </CostToggle>}
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 16 }}>Storico movimenti</h2>
        <table className="admin"><thead><tr><th>Quando</th><th>Tipo</th><th>Q.tà</th><th>Fisico dopo</th><th>Riserv. dopo</th><th>Canale / ordine</th><th>Operatore</th><th>Causale</th></tr></thead>
          <tbody>{movements.map((m) => <tr key={m.id}><td>{m.createdAt.toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</td><td>{m.type}</td><td>{m.quantity}</td><td>{m.onHandAfter}</td><td>{m.reservedAfter}</td><td>{m.channel ?? ""} {m.orderRef ?? ""}</td><td>{m.actor}</td><td>{m.reason}</td></tr>)}</tbody></table>
        <p style={{ marginTop: 8 }}><Link href={`/movimenti?sku=${sku.id}`}>Tutti i movimenti →</Link></p>
      </div>
      <div className="admin-card"><h2 style={{ fontSize: 16 }}>Ubicazioni</h2><LocationForm /></div>
    </div>
  );
}
