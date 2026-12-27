import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { simEnabled } from "@/lib/inventory/sim-flag";
import { SimControls } from "@/components/inv/simulator";
import { expectedQty } from "@/lib/inventory/channels";

export const dynamic = "force-dynamic";

export default async function SimulatorePage() {
  if (!simEnabled()) notFound();
  const listings = await prisma.invChannelListing.findMany({ where: { simulated: true, sku: { code: { startsWith: "DEMO-" } } }, include: { sku: { include: { balance: true } } }, orderBy: { channel: "asc" } });
  const pending = await prisma.invOutbox.count({ where: { status: "PENDING" } });
  const sku = listings[0]?.sku;
  const b = sku?.balance;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="admin-card"><b>Simulatore (solo sviluppo, dati DEMO-).</b> Nessuna chiamata verso canali reali. Ripristino: <code>npm run inv:demo</code>.</div>
      <SimControls />
      <div className="inv-grid">
        <div className="admin-card">
          <h2 style={{ fontSize: 16 }}>Magazzino (verità)</h2>
          {b ? <div className="inv-balance"><div><b>{b.onHand}</b><span>Fisico</span></div><div><b>{b.reserved}</b><span>Riservato</span></div><div><b>{b.blocked}</b><span>Bloccato</span></div><div className="av"><b>{b.onHand - b.reserved - b.blocked}</b><span>Vendibile</span></div></div> : <p className="muted">Nessuno scenario caricato.</p>}
          <p className="muted" style={{ fontSize: 13 }}>Aggiornamenti in coda: {pending}</p>
        </div>
        {await Promise.all(listings.map(async (l) => { const exp = await expectedQty(l.id); return (
          <div key={l.id} className="admin-card">
            <h2 style={{ fontSize: 16 }}>{l.channel} (simulato) · rete: {l.simMode}</h2>
            <div className="inv-balance" style={{ gridTemplateColumns: "repeat(3,1fr)" }}><div><b>{exp}</b><span>Atteso</span></div><div><b>{l.simRemoteQty ?? "—"}</b><span>Mostrato dal canale</span></div><div className={l.syncStatus === "ALIGNED" ? "av" : ""}><b>{l.syncStatus}</b><span>Stato</span></div></div>
            <p className="muted" style={{ fontSize: 13 }}>{l.lastError ?? ""} {l.lastVerifiedAt ? `Ultima verifica ${l.lastVerifiedAt.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome" })}` : ""}</p>
          </div>); }))}
      </div>
    </div>
  );
}
