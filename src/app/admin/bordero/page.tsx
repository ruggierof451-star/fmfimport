import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { BackButton } from "@/components/back-button";
import { PrintButton } from "@/components/print-button";

export const metadata = { title: "Admin · Borderò BRT" };

/**
 * Foglio di fine giornata per il ritiro BRT: l'elenco delle spedizioni create quel giorno,
 * da consegnare al corriere insieme ai colli come prova di presa in carico. BRT non manda
 * un formato ufficiale per questo foglio (è un obbligo a carico del cliente, non un
 * servizio API): questo è un riepilogo ragionevole con i dati che servono di solito
 * (numero ordine, collo, peso, destinatario); se BRT vi ha dato un fac-simile specifico,
 * fatecelo avere così lo adattiamo esattamente a quello.
 */
function dayRange(dateStr: string | undefined): { from: Date; to: Date; label: string } {
  const base = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? new Date(`${dateStr}T00:00:00`) : new Date();
  const from = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, 0);
  const to = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 23, 59, 59, 999);
  const label = from.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return { from, to, label };
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default async function AdminBorderoPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const sp = await searchParams;
  const { from, to, label } = dayRange(sp.date);
  const today = isoDate(new Date());
  const prevDay = new Date(from);
  prevDay.setDate(prevDay.getDate() - 1);
  const nextDay = new Date(from);
  nextDay.setDate(nextDay.getDate() + 1);

  const orders = await prisma.order.findMany({
    where: { brtParcelId: { not: null }, brtCreatedAt: { gte: from, lte: to } },
    orderBy: { brtCreatedAt: "asc" },
  });
  const totalWeight = orders.reduce((sum, o) => sum + (o.brtWeightKg ?? 0), 0);
  const totalParcels = orders.length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <BackButton />
        <PrintButton />
      </div>

      <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Link className="btn btn-line btn-sm" href={`/admin/bordero?date=${isoDate(prevDay)}`}>
          ← Giorno precedente
        </Link>
        <Link className="btn btn-line btn-sm" href={`/admin/bordero?date=${today}`}>
          Oggi
        </Link>
        <Link className="btn btn-line btn-sm" href={`/admin/bordero?date=${isoDate(nextDay)}`}>
          Giorno successivo →
        </Link>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <h1 style={{ fontSize: 24, fontWeight: 600 }}>Borderò BRT</h1>
        <span className="muted" style={{ textTransform: "capitalize" }}>
          {label} · {totalParcels} collo/i · {totalWeight.toFixed(1)} kg totali
        </span>
      </div>

      <div className="admin-card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="admin">
          <thead>
            <tr>
              <th>Ordine</th>
              <th>Collo (barcode BRT)</th>
              <th>Tracking</th>
              <th>Destinatario</th>
              <th>Peso</th>
              <th>Stato</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="mono">{o.orderNumber}</td>
                <td className="mono">{o.brtParcelId}</td>
                <td className="mono">{o.trackingNumber}</td>
                <td>
                  {o.shipName}
                  {o.pudoName ? ` — ritiro: ${o.pudoName}` : ` — ${o.shipCity} (${o.shipProvince})`}
                </td>
                <td>{o.brtWeightKg != null ? `${o.brtWeightKg.toFixed(1)} kg` : "—"}</td>
                <td>{o.brtConfirmedAt ? "Confermata" : "Da confermare"}</td>
              </tr>
            ))}
            {orders.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  Nessuna etichetta BRT generata in questo giorno.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, fontWeight: 600, padding: "0 4px" }}>
        <span>Totale colli: {totalParcels}</span>
        <span>Peso totale: {totalWeight.toFixed(1)} kg</span>
      </div>

      <div className="no-print alert info">
        BRT non fornisce un modulo API per questo foglio: è un riepilogo delle spedizioni create
        in giornata, da firmare e consegnare al corriere al ritiro. Se BRT vi ha dato un
        fac-simile specifico da rispettare, mandatecelo e lo adattiamo esattamente a quel formato.
      </div>
    </div>
  );
}
