import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatEur } from "@/lib/inventory/money";
import { stockValueBySku } from "@/lib/inventory/queries";
import { currentUser } from "@/lib/auth";
import { salesRows, summarize } from "@/lib/inventory/reports";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · Magazzino" };

const daysAgo = (n: number) => new Date(new Date().getTime() - n * 86400_000);
const dayAgo = () => new Date(new Date().getTime() - 24 * 3600 * 1000);

export default async function OggiPage() {
  const since = dayAgo();
  const seeCosts = can((await currentUser())?.role, "costs");
  const [value, skus, recent, exceptions, listings, pendingOut, rows30, missingCost] = await Promise.all([
    stockValueBySku(),
    prisma.invSku.findMany({ where: { active: true }, include: { balance: true }, orderBy: { name: "asc" } }),
    prisma.invMovement.findMany({ where: { createdAt: { gte: since } }, select: { type: true, quantity: true, costCents: true, revenueCents: true } }),
    prisma.invException.count({ where: { status: "OPEN" } }),
    prisma.invChannelListing.groupBy({ by: ["syncStatus"], _count: true }),
    prisma.invOutbox.count({ where: { status: { not: "DONE" } } }),
    seeCosts ? salesRows({ from: daysAgo(30) }) : Promise.resolve([]),
    prisma.invLot.count({ where: { totalCostCents: null, consumedQty: { lt: prisma.invLot.fields.receivedQty } } }).catch(() => 0),
  ]);
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const periods = seeCosts ? [["Oggi", startOfDay], ["Ultimi 7 giorni", daysAgo(7)], ["Ultimi 30 giorni", daysAgo(30)]].map(([label, from]) => ({ label: label as string, sum: summarize(rows30.filter((r) => r.createdAt >= (from as Date))) })) : [];
  const total = [...value.values()].reduce((a, b) => a + b, 0);
  const sum = (t: string[], f: "quantity" | "costCents" | "revenueCents") => recent.filter((m) => t.includes(m.type)).reduce((a, m) => a + (m[f] ?? 0), 0);
  const low = skus.filter((s) => s.lowStockAt > 0 && (s.balance ? s.balance.onHand - s.balance.reserved - s.balance.blocked : 0) <= s.lowStockAt);
  const sales = sum(["FULFILL", "SELL_DIRECT"], "quantity");
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="inv-quick">
        <Link href="/scansiona">Scansiona<span>Carica, vendi, controlla</span></Link>
        <Link href="/carichi" className="alt">Nuovo carico<span>Arrivo dal fornitore</span></Link>
        <Link href="/prodotti/nuovo" className="alt">Nuovo prodotto<span>Codice e QR automatici</span></Link>
        <Link href="/ordini" className="alt">Ordini e LIVE<span>Prepara e associa</span></Link>
        <Link href="/vendite" className="alt">Vendite e resi<span>Cerca per numero ordine</span></Link>
      </div>
      {seeCosts && (
        <div className="inv-kpis">
          {periods.map((p) => (
            <div className="inv-kpi" key={p.label}>
              <span>Guadagno netto · {p.label}</span>
              <b>{formatEur(p.sum.marginCents)}</b>
              <span>{p.sum.lines} vendite · incassato {formatEur(p.sum.revenueCents)}{p.sum.pending ? ` · ${p.sum.pending} da chiudere` : ""}{p.sum.incomplete ? ` · ${p.sum.incomplete} con dati mancanti` : ""}</span>
            </div>
          ))}
        </div>
      )}
      <div className="inv-kpis">
        {seeCosts && <div className="inv-kpi"><span>Valore scorte al costo</span><b>{formatEur(total)}</b>{missingCost > 0 && <span> · {missingCost} lotti “da completare”</span>}</div>}
        <div className="inv-kpi"><span>Acquisti 24h (pezzi)</span><b>{sum(["RECEIVE"], "quantity")}</b></div>
        <div className="inv-kpi"><span>Uscite 24h (pezzi)</span><b>{sales}</b></div>
        <div className="inv-kpi"><span>Resi 24h (pezzi)</span><b>{sum(["RETURN"], "quantity")}</b></div>
        {seeCosts && <div className="inv-kpi"><span>Ricavi vendite dirette 24h</span><b>{formatEur(sum(["SELL_DIRECT"], "revenueCents"))}</b></div>}
        <div className="inv-kpi"><span>Eccezioni aperte</span><b style={{ color: exceptions ? "#ff8a8a" : undefined }}>{exceptions}</b></div>
      </div>
      <div className="inv-grid">
        <div className="admin-card">
          <h2 style={{ fontSize: 16, marginBottom: 10 }}>Disponibilità</h2>
          <table className="admin"><thead><tr><th>Prodotto</th><th>Fisico</th><th>Riserv.</th><th>Vendibile</th></tr></thead>
            <tbody>{skus.map((s) => { const b = s.balance ?? { onHand: 0, reserved: 0, blocked: 0 }; const av = b.onHand - b.reserved - b.blocked; return (
              <tr key={s.id}><td><Link href={`/prodotti/${s.id}`}>{s.name}</Link></td><td>{b.onHand}</td><td>{b.reserved}</td><td><b>{av}</b> {s.lowStockAt > 0 && av <= s.lowStockAt && <span className="inv-pill warn">sotto soglia</span>}</td></tr>); })}
              {!skus.length && <tr><td colSpan={4} className="muted">Nessun prodotto. <Link href="/prodotti/nuovo">Crea il primo</Link> o carica lo scenario demo (npm run inv:demo).</td></tr>}</tbody></table>
        </div>
        <div className="admin-card">
          <h2 style={{ fontSize: 16, marginBottom: 10 }}>Collegamenti canali</h2>
          {listings.length ? listings.map((l) => <div key={l.syncStatus}><span className={`inv-pill ${l.syncStatus === "ALIGNED" ? "ok" : l.syncStatus === "ERROR" ? "err" : "warn"}`}>{l.syncStatus}</span> {l._count} inserzioni</div>) : <p className="muted" style={{ margin: 0 }}>Nessuna inserzione collegata.</p>}
          <p className="muted" style={{ fontSize: 13 }}>Aggiornamenti in coda: {pendingOut}. <Link href="/integrazioni">Dettagli</Link></p>
          <p className="muted" style={{ fontSize: 13 }}>{listings.length ? "Le quantità vengono inviate ai canali collegati." : <>Nessun canale ancora collegato: il magazzino funziona da solo. <Link href="/integrazioni">Collega sito e TikTok</Link></>}</p>
        </div>
        <div className="admin-card">
          <h2 style={{ fontSize: 16, marginBottom: 10 }}>Sotto soglia</h2>
          {low.length ? low.map((s) => <div key={s.id}><Link href={`/prodotti/${s.id}`}>{s.name}</Link></div>) : <p className="muted" style={{ margin: 0 }}>Nessun prodotto sotto soglia.</p>}
        </div>
      </div>
    </div>
  );
}
