import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { boxReports, salesRows, slowMovers, summarize, saleMargin, topSellers } from "@/lib/inventory/reports";
import { formatEur } from "@/lib/inventory/money";

export const dynamic = "force-dynamic";
import { daysAgo } from "@/lib/inventory/reports";
const pct = (n: number | null) => (n == null ? "—" : `${n.toFixed(1).replace(".", ",")}%`);

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ channel?: string; live?: string; days?: string }> }) {
  if (!(await requirePerm("costs"))) redirect("/"); // margini e costi: solo amministratori
  const { channel = "", live = "", days = "30" } = await searchParams;
  const from = daysAgo(Number(days));
  const [rows, boxes, lives, top, slow] = await Promise.all([
    salesRows({ from, channel: channel || undefined, liveSessionId: live || undefined }),
    boxReports(),
    prisma.liveSession.findMany({ orderBy: { startedAt: "desc" }, take: 30 }),
    topSellers(from),
    slowMovers(30),
  ]);
  const total = summarize(rows);
  const byChannel = new Map<string, typeof rows>();
  for (const r of rows) byChannel.set(r.channel, [...(byChannel.get(r.channel) ?? []), r]);
  const names = new Map((await prisma.invSku.findMany({ where: { id: { in: top.map((t) => t.skuId!).filter(Boolean) } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]));
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <form className="admin-card" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <select name="days" defaultValue={days} style={{ height: 40 }}><option value="1">Oggi</option><option value="7">7 giorni</option><option value="30">30 giorni</option><option value="365">12 mesi</option></select>
        <select name="channel" defaultValue={channel} style={{ height: 40 }}><option value="">Tutti i canali</option><option>TIKTOK</option><option>SITE</option><option>DIRECT</option></select>
        <select name="live" defaultValue={live} style={{ height: 40 }}><option value="">Tutte le LIVE</option>{lives.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
        <button className="btn btn-dark btn-sm">Applica</button>
      </form>
      <div className="inv-grid">
        <div className="inv-kpi"><span>Ricavi (righe complete)</span><b>{formatEur(total.revenueCents)}</b></div>
        <div className="inv-kpi"><span>Costi totali</span><b>{formatEur(total.costsCents)}</b></div>
        <div className="inv-kpi"><span>Margine di contribuzione stimato</span><b>{formatEur(total.marginCents)}</b><span>{pct(total.pct)}</span></div>
        <div className="inv-kpi"><span>Righe incomplete</span><b>{total.incomplete}</b><span>costo o prezzo da verificare, escluse dai totali</span></div>
      </div>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>Margine di contribuzione stimato (ricavo − costo del venduto − commissioni − spedizione a carico − imballo − altri costi). Non è l&apos;utile netto dell&apos;azienda. Il prezzo finale reale (es. asta) prevale sempre sul listino.</p>
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 16 }}>Per canale</h2>
        <table className="admin"><thead><tr><th>Canale</th><th>Righe</th><th>Ricavi</th><th>Costi</th><th>Margine</th><th>%</th><th>Incomplete</th></tr></thead>
          <tbody>{[...byChannel].map(([c, r]) => { const s = summarize(r); return <tr key={c}><td>{c}</td><td>{s.lines}</td><td>{formatEur(s.revenueCents)}</td><td>{formatEur(s.costsCents)}</td><td>{formatEur(s.marginCents)}</td><td>{pct(s.pct)}</td><td>{s.incomplete}</td></tr>; })}</tbody></table>
      </div>
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 16 }}>Box aperti</h2>
        <table className="admin"><thead><tr><th>Box</th><th>Aperto</th><th>Vendute</th><th>Rimaste</th><th>Prezzo medio</th><th>Ricavi</th><th>Costo venduto</th><th>Valore residuo</th><th>Margine realizzato</th><th>Proiezione (non realizzata)</th></tr></thead>
          <tbody>{boxes.map((b) => <tr key={b.lotId}><td>{b.box}{b.originFifo && <span className="muted" title="Provenienza attribuita con FIFO"> *</span>}</td><td>{b.openedAt.toLocaleDateString("it-IT")}</td><td>{b.sold}/{b.units}</td><td>{b.remaining}</td><td>{b.avgPriceCents == null ? "—" : formatEur(Math.round(b.avgPriceCents))}</td><td>{formatEur(b.revenueCents)}</td><td>{b.costOfSoldCents == null ? "da verificare" : formatEur(b.costOfSoldCents)}</td><td>{b.residualValueCents == null ? "—" : formatEur(b.residualValueCents)}</td><td>{formatEur(b.realized.marginCents)}</td><td>{b.projectedMarginCents == null ? "—" : formatEur(b.projectedMarginCents)}</td></tr>)}
            {!boxes.length && <tr><td colSpan={10} className="muted">Nessun box aperto.</td></tr>}</tbody></table>
        <p className="muted" style={{ fontSize: 12 }}>* provenienza attribuita con FIFO quando il lotto non era indicato.</p>
      </div>
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 16 }}>Ultime vendite</h2>
        <table className="admin"><thead><tr><th>Data</th><th>Canale</th><th>Ordine</th><th>Titolo</th><th>Ricavo</th><th>Margine</th></tr></thead>
          <tbody>{rows.slice(0, 40).map((r) => { const m = saleMargin(r); return <tr key={r.id}><td>{r.createdAt.toLocaleDateString("it-IT")}</td><td>{r.channel}{r.orderType === "AUCTION" && " · asta"}</td><td>{r.orderRef}</td><td>{r.title ?? "—"}</td><td>{r.revenueCents == null ? "da verificare" : formatEur(r.revenueCents)}</td><td>{m.incomplete ? <span className="inv-pill warn">incompleto</span> : formatEur(m.marginCents)}</td></tr>; })}</tbody></table>
      </div>
      <div className="inv-grid">
        <div className="admin-card"><h2 style={{ fontSize: 16 }}>Più venduti</h2>{top.map((t) => <div key={t.skuId}>{names.get(t.skuId!) ?? t.skuId} · {t._sum.qty}</div>)}{!top.length && <p className="muted">Nessuna vendita.</p>}</div>
        <div className="admin-card"><h2 style={{ fontSize: 16 }}>Fermi da 30 giorni</h2>{slow.slice(0, 15).map((s) => <div key={s.id}>{s.name} · {s.balance?.onHand}</div>)}{!slow.length && <p className="muted">Nessuno.</p>}</div>
      </div>
    </div>
  );
}
