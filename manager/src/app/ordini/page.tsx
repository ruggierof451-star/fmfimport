import { prisma } from "@/lib/prisma";
import { CommandButton } from "@/components/inv/forms";
import { LiveStart, LiveEnd, LiveHold, AssociateRow } from "@/components/inv/live-panel";
import { fulfillAction, releaseAction, resolveExceptionAction } from "@/lib/inventory/actions";

export const dynamic = "force-dynamic";

export default async function OrdiniPage({ searchParams }: { searchParams: Promise<{ channel?: string; all?: string }> }) {
  const { channel = "", all = "" } = await searchParams;
  const [lives, unassigned] = await Promise.all([
    prisma.liveSession.findMany({ where: { endedAt: null }, orderBy: { startedAt: "desc" } }),
    prisma.saleLine.findMany({ where: { skuId: null, reservationId: null }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  const [res, ex] = await Promise.all([
    prisma.invReservation.findMany({ where: { ...(channel ? { channel } : {}), ...(all ? {} : { status: "OPEN" }) }, include: { sku: { select: { name: true, code: true } } }, orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.invException.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "desc" } }),
  ]);
  return (
    <div className="inv-grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(380px,1fr))" }}>
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 16 }}>Coda di preparazione</h2>
        <form style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <select name="channel" defaultValue={channel} style={{ height: 40 }}><option value="">Tutti i canali</option><option>TIKTOK</option><option>SITE</option><option>MANUAL</option><option>OPENING</option></select>
          <label style={{ fontSize: 13, alignSelf: "center" }}><input type="checkbox" name="all" value="1" defaultChecked={!!all} /> anche chiuse</label>
          <button className="btn btn-dark btn-sm">Filtra</button>
        </form>
        <table className="admin"><thead><tr><th>Canale</th><th>Ordine</th><th>Prodotto</th><th>Da evadere</th><th>Stato</th><th></th></tr></thead>
          <tbody>{res.map((r) => { const open = r.qty - r.qtyFulfilled - r.qtyReleased; return (
            <tr key={r.id}><td>{r.channel}</td><td>{r.orderRef}{r.lineRef && ` / ${r.lineRef}`}</td><td>{r.sku.name}</td><td>{open}/{r.qty}</td><td><span className={`inv-pill ${r.status === "OPEN" ? "warn" : r.status === "FULFILLED" ? "ok" : ""}`}>{r.status}</span></td>
              <td style={{ whiteSpace: "nowrap" }}>{open > 0 && <><CommandButton label="Uscita" run={(key) => fulfillAction({ key, reservationId: r.id })} /> <CommandButton label="Libera" confirmText="Liberare la prenotazione?" run={(key) => releaseAction({ key, reservationId: r.id })} /></>}</td></tr>); })}
            {!res.length && <tr><td colSpan={6} className="muted">Nessuna prenotazione.</td></tr>}</tbody></table>
        <p className="muted" style={{ fontSize: 12 }}>I dati cliente non vengono mostrati in questa vista (può finire in diretta).</p>
      </div>
      <div className="admin-card">
        <h2 style={{ fontSize: 16 }}>LIVE in corso</h2>
        <LiveStart />
        {lives.map((l) => <div key={l.id} style={{ marginTop: 10, display: "grid", gap: 6 }}><b>{l.name}</b> <span className="muted">{l.roomId ?? ""}</span><LiveHold liveSessionId={l.id} /><LiveEnd id={l.id} /></div>)}
      </div>
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 16 }}>Da associare (aste / inserzioni generiche)</h2>
        {unassigned.length ? <table className="admin"><tbody>{unassigned.map((u) => <tr key={u.id}><td>{u.channel} {u.orderRef}/{u.lineRef}</td><td>{u.title ?? "—"}</td><td>{u.orderType === "AUCTION" ? "asta" : ""}</td><td><AssociateRow channel={u.channel} orderRef={u.orderRef} lineRef={u.lineRef} /></td></tr>)}</tbody></table> : <p className="muted" style={{ margin: 0 }}>Nessuna riga in attesa.</p>}
        <p className="muted" style={{ fontSize: 12 }}>Scansiona la carta dalla pagina Scansiona per leggerne l&apos;ID, poi associala alla riga. Una carta già venduta o riservata viene rifiutata.</p>
      </div>
      <div className="admin-card">
        <h2 style={{ fontSize: 16 }}>Eccezioni da risolvere</h2>
        {ex.length ? <table className="admin"><tbody>{ex.map((e) => <tr key={e.id}><td>{e.channel} {e.orderRef}</td><td>×{e.qty}</td><td>{e.reason}</td><td><CommandButton label="Chiudi" run={() => resolveExceptionAction(e.id)} /></td></tr>)}</tbody></table> : <p className="muted" style={{ margin: 0 }}>Nessuna eccezione: nessun ordine esterno è rimasto scoperto.</p>}
        <p className="muted" style={{ fontSize: 12 }}>Un ordine esterno non coperto non viene mai annullato né rimborsato in automatico: decide l&apos;operatore.</p>
      </div>
    </div>
  );
}
