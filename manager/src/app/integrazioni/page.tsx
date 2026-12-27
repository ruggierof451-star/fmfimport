import { prisma } from "@/lib/prisma";
import { ListingForm, RemoveListing } from "@/components/inv/listing-form";
import { simEnabled } from "@/lib/inventory/sim-flag";

export const dynamic = "force-dynamic";

export default async function IntegrazioniPage() {
  const [listings, outbox, events] = await Promise.all([
    prisma.invChannelListing.findMany({ include: { sku: { include: { balance: true } } }, orderBy: [{ channel: "asc" }, { createdAt: "asc" }] }),
    prisma.invOutbox.findMany({ where: { status: { not: "DONE" } }, orderBy: { createdAt: "asc" }, take: 50 }),
    prisma.invChannelEvent.findMany({ orderBy: { receivedAt: "desc" }, take: 20 }),
  ]);
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="admin-card"><b>Stato:</b> finché non colleghi sito e TikTok Shop, il gestionale non scrive nulla su canali reali. TikTok Shop: credenziali non ancora configurate. Guida: docs/GUIDA-INTEGRAZIONI.md.</div>
      <div className="admin-card"><ListingForm simAllowed={simEnabled()} /></div>
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 16 }}>Associazioni SKU ↔ inserzioni</h2>
        <table className="admin"><thead><tr><th>Canale</th><th>ID esterno</th><th>SKU</th><th>Molt.</th><th>Attesa</th><th>Osservata</th><th>Stato</th><th>Ultima verifica</th><th></th></tr></thead>
          <tbody>{listings.map((l) => { const b = l.sku.balance; const exp = b ? Math.max(0, Math.floor((b.onHand - b.reserved - b.blocked - l.sku.safetyThreshold) / l.multiplier)) : 0; return (
            <tr key={l.id}><td>{l.channel}{l.simulated && " (sim)"}</td><td>{l.externalId}</td><td>{l.sku.code}</td><td>×{l.multiplier}</td><td>{exp}</td><td>{l.lastObservedQty ?? "—"}</td><td><span className={`inv-pill ${l.syncStatus === "ALIGNED" ? "ok" : l.syncStatus === "ERROR" ? "err" : "warn"}`}>{l.syncStatus}</span> {l.lastError}</td><td>{l.lastVerifiedAt?.toLocaleString("it-IT", { timeZone: "Europe/Rome" }) ?? "—"}</td><td><RemoveListing id={l.id} /></td></tr>); })}
            {!listings.length && <tr><td colSpan={8} className="muted">Nessuna inserzione collegata (carica lo scenario demo).</td></tr>}</tbody></table>
      </div>
      <div className="admin-card"><h2 style={{ fontSize: 16 }}>Coda aggiornamenti in sospeso: {outbox.length}</h2><h2 style={{ fontSize: 16 }}>Ultimi eventi ricevuti: {events.length}</h2></div>
    </div>
  );
}
