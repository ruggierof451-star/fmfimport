import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { BackButton } from "@/components/back-button";
import { PrintButton } from "@/components/print-button";

export const metadata = { title: "Admin · Borderò BRT" };

/**
 * Foglio di fine giornata per il ritiro BRT: l'elenco delle spedizioni create quel giorno,
 * da consegnare al corriere insieme ai colli come prova di presa in carico. Impaginato come
 * il fac-simile del borderò ricevuto da BRT via email (stessa testata e stesse colonne):
 * destinatario, indirizzo, riferimenti, colli/peso, segnacolli (intervallo numeri collo).
 */
function dayRange(dateStr: string | undefined): { from: Date; to: Date; label: string } {
  const base = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? new Date(`${dateStr}T00:00:00`) : new Date();
  const from = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, 0);
  const to = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 23, 59, 59, 999);
  return { from, to, label: from.toLocaleDateString("it-IT") };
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
  const printedAt = new Date().toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });

  const orders = await prisma.order.findMany({
    where: { brtParcelId: { not: null }, brtCreatedAt: { gte: from, lte: to } },
    orderBy: { brtCreatedAt: "asc" },
  });
  const totalWeight = orders.reduce((sum, o) => sum + (o.brtWeightKg ?? 0), 0);
  const totalParcels = orders.length;
  const senderCode = process.env.BRT_SENDER_CUSTOMER_CODE || process.env.BRT_USER_ID || "—";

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

      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, fontSize: 14 }}>
        <b style={{ fontSize: 20 }}>Borderò BRT</b>
        <span>
          <b>Del</b> {label}
        </span>
        <span>
          <b>Data Stampa</b> {printedAt}
        </span>
      </div>

      <div className="admin-card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="admin" style={{ fontSize: 13 }}>
          <thead>
            <tr>
              <th>Destinatario</th>
              <th>Indirizzo</th>
              <th>CAP Località</th>
              <th>Rif. Numerico</th>
              <th>LNA / Riferimento</th>
              <th>Cod.Tar.</th>
              <th>Tipo Servizio</th>
              <th>Colli</th>
              <th>Peso</th>
              <th>Segnacolli Dal</th>
              <th>Segnacolli Al</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>{o.pudoName ? `${o.shipName} (ritiro: ${o.pudoName})` : o.shipName}</td>
                <td>{o.shipStreet}</td>
                <td>
                  {o.shipPostal} {o.shipCity} ({o.shipProvince})
                </td>
                <td className="mono">{o.brtNumericRef ?? "—"}</td>
                <td className="mono">{o.brtAlphanumericRef ?? "—"}</td>
                <td className="mono">{o.brtPricingConditionCode ?? "000"}</td>
                <td className="mono">{o.brtServiceTypeCode ?? "—"}</td>
                <td>1</td>
                <td>{o.brtWeightKg != null ? o.brtWeightKg.toFixed(1) : "—"}</td>
                <td className="mono">{o.brtParcelNumberFrom ?? "—"}</td>
                <td className="mono">{o.brtParcelNumberTo ?? "—"}</td>
              </tr>
            ))}
            {orders.length === 0 ? (
              <tr>
                <td colSpan={11} className="muted">
                  Nessuna etichetta BRT generata in questo giorno.
                </td>
              </tr>
            ) : null}
          </tbody>
          {orders.length ? (
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={7}>Totali</td>
                <td>{totalParcels}</td>
                <td>{totalWeight.toFixed(1)}</td>
                <td colSpan={2}>Spedizioni: {totalParcels}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      <div style={{ fontSize: 13 }}>
        <b>Mittente</b> — codice cliente {senderCode}, FMF Cards S.R.L.S.
      </div>
    </div>
  );
}
