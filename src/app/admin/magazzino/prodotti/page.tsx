import Link from "next/link";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function ProdottiPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string }> }) {
  const { q = "", kind = "" } = await searchParams;
  const skus = await prisma.invSku.findMany({
    where: { active: true, ...(kind ? { kind: kind as "BOX" } : {}), ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }, { setName: { contains: q, mode: "insensitive" } }, { certNumber: q }] } : {}) },
    include: { balance: true, stocks: { where: { qty: { gt: 0 } }, include: { location: true } } },
    orderBy: { name: "asc" }, take: 200,
  });
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <form style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input name="q" defaultValue={q} placeholder="Cerca nome, codice, espansione, certificato" style={{ flex: 1, minWidth: 220, height: 46, border: "1px solid #bbb", borderRadius: 10, padding: "0 12px", fontSize: 16 }} />
        <select name="kind" defaultValue={kind} style={{ height: 46, borderRadius: 10, padding: "0 10px" }}><option value="">Tutti</option><option value="BOX">Box</option><option value="PACK">Bustine</option><option value="SINGLE">Carte</option></select>
        <button className="btn btn-dark">Cerca</button>
        <Link href="/admin/magazzino/prodotti/nuovo" className="btn btn-gold">+ Nuovo prodotto</Link>
      </form>
      <div className="admin-card" style={{ overflowX: "auto" }}>
        <table className="admin"><thead><tr><th>Prodotto</th><th>Codice</th><th>Lingua</th><th>Fisico</th><th>Riserv.</th><th>Vendibile</th><th>Posizione</th></tr></thead>
          <tbody>{skus.map((s) => { const b = s.balance ?? { onHand: 0, reserved: 0, blocked: 0 }; return (
            <tr key={s.id}><td><Link href={`/admin/magazzino/prodotti/${s.id}`}>{s.name}</Link></td><td>{s.code}</td><td>{s.language ?? "—"}</td><td>{b.onHand}</td><td>{b.reserved}</td><td><b>{b.onHand - b.reserved - b.blocked}</b></td><td>{s.stocks.map((x) => `${x.location.name} (${x.qty})`).join(", ") || "—"}</td></tr>); })}
            {!skus.length && <tr><td colSpan={7} className="muted">Nessun risultato.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}
