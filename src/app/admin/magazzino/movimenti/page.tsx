import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { movementWhere } from "@/lib/inventory/movement-filter";

export const dynamic = "force-dynamic";
const TYPES = ["RECEIVE", "OPEN_OUT", "OPEN_IN", "RESERVE", "RELEASE", "FULFILL", "SELL_DIRECT", "TRANSFER_OUT", "TRANSFER_IN", "ADJUST", "RETURN", "BLOCK", "UNBLOCK"];

export default async function MovimentiPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  const rows = await prisma.invMovement.findMany({ where: movementWhere(sp), orderBy: { seq: "desc" }, take: 200, include: { sku: { select: { name: true, id: true } } } });
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <form className="admin-card" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label className="inv-field">Tipo<select name="type" defaultValue={sp.type ?? ""}><option value="">Tutti</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="inv-field">Canale<input name="channel" defaultValue={sp.channel} /></label>
        <label className="inv-field">Operatore<input name="actor" defaultValue={sp.actor} /></label>
        <label className="inv-field">Ordine<input name="order" defaultValue={sp.order} /></label>
        <label className="inv-field">Dal<input type="date" name="from" defaultValue={sp.from} /></label>
        <label className="inv-field">Al<input type="date" name="to" defaultValue={sp.to} /></label>
        {sp.sku && <input type="hidden" name="sku" value={sp.sku} />}
        <button className="btn btn-dark" style={{ marginBottom: 8 }}>Filtra</button>
        <a className="btn btn-line" style={{ marginBottom: 8 }} href={`/api/admin/magazzino/movimenti.csv?${qs}`}>Esporta CSV</a>
      </form>
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <table className="admin"><thead><tr><th>Quando</th><th>Tipo</th><th>Prodotto</th><th>Q.tà</th><th>Fisico</th><th>Riserv.</th><th>Canale / ordine</th><th>Operatore</th><th>Causale</th></tr></thead>
          <tbody>{rows.map((m) => <tr key={m.id}><td>{m.createdAt.toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</td><td>{m.type}</td><td><Link href={`/admin/magazzino/prodotti/${m.sku.id}`}>{m.sku.name}</Link></td><td>{m.quantity}</td><td>{m.onHandAfter}</td><td>{m.reservedAfter}</td><td>{m.channel ?? ""} {m.orderRef ?? ""}</td><td>{m.actor}</td><td>{m.reason}</td></tr>)}
            {!rows.length && <tr><td colSpan={9} className="muted">Nessun movimento.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}
