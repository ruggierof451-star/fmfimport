import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { currentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { formatEur } from "@/lib/inventory/money";
import { saleMargin } from "@/lib/inventory/reports";
import { CancelOrderButton, PaymentFailedButton, ReturnForm, SaleEdit } from "@/components/inv/sale-actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, string]> = { OPEN: ["Da evadere", "warn"], FULFILLED: ["Evasa", "ok"], CANCELLED: ["Annullata", ""], RETURNED: ["Resa", "err"], PARTIAL_RETURN: ["Reso parziale", "warn"] };
const DISP: Record<string, string> = { RESTOCK: "rientrata", QUARANTINE: "in quarantena", DISCARD: "scartata" };

export default async function VenditePage({ searchParams }: { searchParams: Promise<{ q?: string; channel?: string; status?: string }> }) {
  const { q = "", channel = "", status = "" } = await searchParams;
  const user = await currentUser();
  const seeMoney = can(user?.role, "costs");
  const canReturn = can(user?.role, "stock");
  const term = q.trim();
  const rows = await prisma.saleLine.findMany({
    where: { ...(channel ? { channel } : {}), ...(status ? { status } : {}), ...(term ? { OR: [{ orderRef: { contains: term, mode: "insensitive" } }, { title: { contains: term, mode: "insensitive" } }] } : {}) },
    include: { returns: { orderBy: { createdAt: "desc" } } },
    orderBy: { createdAt: "desc" },
    take: 150,
  });
  const names = new Map((await prisma.invSku.findMany({ where: { id: { in: rows.map((r) => r.skuId).filter(Boolean) as string[] } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]));
  const resv = await prisma.invReservation.findMany({ where: { OR: rows.map((r) => ({ channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef })).slice(0, 150) }, select: { channel: true, orderRef: true, lineRef: true, qtyFulfilled: true } });
  const fulfilledOf = (r: (typeof rows)[number]) => resv.find((x) => x.channel === r.channel && x.orderRef === r.orderRef && x.lineRef === r.lineRef)?.qtyFulfilled ?? (r.fulfilledAt ? r.qty : 0);
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <h1>Vendite e resi</h1>
      <form className="admin-card" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input name="q" defaultValue={q} placeholder="Cerca per numero ordine o prodotto" style={{ height: 44, flex: 1, minWidth: 220, border: "1px solid #CBD3E3", borderRadius: 12, padding: "0 12px", fontSize: 16 }} />
        <select name="channel" defaultValue={channel} style={{ height: 44 }}><option value="">Tutti i canali</option><option value="SITE">Sito</option><option value="TIKTOK">TikTok Shop</option></select>
        <select name="status" defaultValue={status} style={{ height: 44 }}><option value="">Tutti gli stati</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn btn-dark">Cerca</button>
      </form>
      {rows.map((r) => {
        const [label, tone] = STATUS[r.status] ?? [r.status, ""];
        const f = fulfilledOf(r);
        const m = saleMargin(r);
        return (
          <div key={r.id} className="admin-card" id={r.orderRef}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 17 }}>Ordine {r.orderRef}{r.lineRef && r.lineRef !== "1" ? ` / ${r.lineRef}` : ""}</div>
                <div className="muted" style={{ fontSize: 13 }}>{r.channel === "SITE" ? "Sito fmfcards.com" : r.channel === "TIKTOK" ? (r.orderType === "LIVE" ? "TikTok Shop · Live" : r.orderType === "AUCTION" ? "TikTok Shop · Asta" : "TikTok Shop") : r.channel === "DIRECT" ? "Vendita diretta" : r.channel} · {r.createdAt.toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</div>
              </div>
              <span className={`inv-pill ${tone}`} style={{ alignSelf: "start" }}>{label}</span>
            </div>
            <div style={{ margin: "8px 0" }}>{r.skuId ? names.get(r.skuId) ?? r.title : <span className="inv-pill warn">da associare</span>} <b>× {r.qty}</b>{r.title && r.skuId && names.get(r.skuId) !== r.title ? <span className="muted"> · {r.title}</span> : null}</div>
            {seeMoney && (
              <table className="admin"><tbody>
                <tr><td>Incassato</td><td style={{ textAlign: "right" }}>{r.revenueCents == null ? "da verificare" : formatEur(r.revenueCents)}</td></tr>
                {r.refundCents > 0 && <tr><td>Rimborsato (reso)</td><td style={{ textAlign: "right" }}>− {formatEur(r.refundCents)}</td></tr>}
                <tr><td>Costo di acquisto{r.returnedCostCents > 0 ? " (al netto dei pezzi rientrati)" : ""}</td><td style={{ textAlign: "right" }}>{r.costCents == null ? "da verificare" : `− ${formatEur(r.costCents - r.returnedCostCents)}`}</td></tr>
                <tr><td>Commissioni canale{r.costsEstimated ? " (stima)" : ""}</td><td style={{ textAlign: "right" }}>− {formatEur(r.feesCents - r.feesRefundedCents)}</td></tr>
                {(r.shippingCostCents + r.affiliateCents + r.packagingCents + r.otherCostsCents) > 0 && <tr><td>Spedizione, affiliazione, imballo, altro{r.costsEstimated ? " (stima)" : ""}</td><td style={{ textAlign: "right" }}>− {formatEur(r.shippingCostCents + r.affiliateCents + r.packagingCents + r.otherCostsCents)}</td></tr>}
                <tr><td><b>Guadagno</b></td><td style={{ textAlign: "right" }}><b>{r.status === "CANCELLED" || r.status === "OPEN" ? "—" : m.incomplete ? "incompleto" : formatEur(m.marginCents)}</b></td></tr>
              </tbody></table>
            )}
            {seeMoney && r.status !== "CANCELLED" && <SaleEdit id={r.id} revenue={r.revenueCents} fees={r.feesCents} shipping={r.shippingCostCents} affiliate={r.affiliateCents} packaging={r.packagingCents} other={r.otherCostsCents} />}
            {r.returns.length > 0 && <div style={{ fontSize: 13, margin: "8px 0" }}>{r.returns.map((x) => <div key={x.id}>↩ {x.createdAt.toLocaleDateString("it-IT")}: {x.qty} pz {DISP[x.disposition]}{x.reason ? ` · ${x.reason}` : ""}</div>)}</div>}
            {canReturn && r.status === "OPEN" && <CancelOrderButton channel={r.channel} orderRef={r.orderRef} />}
            {canReturn && r.status === "FULFILLED" && r.returnedQty === 0 && <div style={{ marginTop: 8 }}><PaymentFailedButton saleLineId={r.id} /></div>}
            {canReturn && f - r.returnedQty > 0 && r.skuId && <ReturnForm saleLineId={r.id} max={f - r.returnedQty} revenue={r.revenueCents} />}
          </div>
        );
      })}
      {!rows.length && <div className="admin-card muted">Nessuna vendita trovata. Ogni vendita compare qui con il suo numero d&apos;ordine appena viene registrata. <Link href="/ordini">Ordini</Link></div>}
    </div>
  );
}
