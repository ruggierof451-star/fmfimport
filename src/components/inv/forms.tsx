"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import * as A from "@/lib/inventory/actions";
import { parseEurToCents } from "@/lib/inventory/money";

const uid = () => crypto.randomUUID();
type Msg = { ok: boolean; text: string } | null;
function Note({ m }: { m: Msg }) { return m ? <div className={`inv-msg ${m.ok ? "ok" : "err"}`} role="status">{m.text}</div> : null; }

/** Pulsante di comando con conferma e chiave di idempotenza stabile (doppio tocco = una sola operazione). */
export function CommandButton({ label, run, confirmText, className = "btn btn-line btn-sm" }: { label: string; run: (key: string) => Promise<A.ActionResult<unknown>>; confirmText?: string; className?: string }) {
  const key = useRef(uid());
  const [pending, start] = useTransition();
  const [m, setM] = useState<Msg>(null);
  const router = useRouter();
  return (
    <span>
      <button className={className} disabled={pending} onClick={() => {
        if (confirmText && !confirm(confirmText)) return;
        start(async () => { const r = await run(key.current); if (r.ok) { setM({ ok: true, text: r.message ?? "Fatto" }); key.current = uid(); router.refresh(); } else setM({ ok: false, text: r.error }); });
      }}>{pending ? "…" : label}</button>
      {m && !m.ok && <span className="inv-pill err" style={{ marginLeft: 6 }}>{m.text}</span>}
    </span>
  );
}

export function NewSkuForm({ boxChildren }: { boxChildren: { id: string; name: string }[] }) {
  const [f, setF] = useState({ code: "", name: "", kind: "PACK" as "BOX" | "PACK" | "SINGLE" | "OTHER", game: "POKEMON", setName: "", language: "IT", format: "", lowStockAt: "0", unitsPerBox: "36", childSkuId: "", gradingCompany: "", certNumber: "", grade: "" });
  const [m, setM] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="admin-card" style={{ maxWidth: 560 }} onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await A.createSkuAction({ code: f.code, name: f.name, kind: f.kind, game: f.game, setName: f.setName || undefined, language: f.language || undefined, format: f.format || undefined, lowStockAt: parseInt(f.lowStockAt) || 0,
          unitsPerBox: f.kind === "BOX" ? parseInt(f.unitsPerBox) : undefined, childSkuId: f.kind === "BOX" ? f.childSkuId : undefined,
          gradingCompany: f.kind === "SINGLE" ? f.gradingCompany || undefined : undefined, certNumber: f.kind === "SINGLE" ? f.certNumber || undefined : undefined, grade: f.grade || undefined });
        if (r.ok) router.push(`/admin/magazzino/prodotti/${(r.data as { id: string }).id}`); else setM({ ok: false, text: r.error });
      });
    }}>
      <label className="inv-field">Codice interno (stabile)<input required value={f.code} onChange={set("code")} placeholder="PKM-AL-IT-BST" /></label>
      <label className="inv-field">Nome<input required value={f.name} onChange={set("name")} placeholder="Astri Lucenti · Bustina IT" /></label>
      <label className="inv-field">Tipo<select value={f.kind} onChange={set("kind")}><option value="BOX">Box sigillato</option><option value="PACK">Bustina / unità</option><option value="SINGLE">Carta singola</option><option value="OTHER">Altro</option></select></label>
      <label className="inv-field">Gioco<input value={f.game} onChange={set("game")} /></label>
      <label className="inv-field">Espansione<input value={f.setName} onChange={set("setName")} /></label>
      <label className="inv-field">Lingua<input value={f.language} onChange={set("language")} /></label>
      <label className="inv-field">Formato<input value={f.format} onChange={set("format")} placeholder="BOX36 / BST" /></label>
      <label className="inv-field">Soglia scorte basse (vendibile ≤)<input inputMode="numeric" value={f.lowStockAt} onChange={set("lowStockAt")} /></label>
      {f.kind === "BOX" && (<>
        <label className="inv-field">Unità contenute per box<input inputMode="numeric" value={f.unitsPerBox} onChange={set("unitsPerBox")} /></label>
        <label className="inv-field">Scheda delle unità<select value={f.childSkuId} onChange={set("childSkuId")}><option value="">— (potrai collegarla dopo)</option>{boxChildren.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      </>)}
      {f.kind === "SINGLE" && (<>
        <label className="inv-field">Società di grading<input value={f.gradingCompany} onChange={set("gradingCompany")} placeholder="GRAAD, PSA…" /></label>
        <label className="inv-field">Numero certificato (anche zeri iniziali)<input value={f.certNumber} onChange={set("certNumber")} /></label>
        <label className="inv-field">Voto<input value={f.grade} onChange={set("grade")} /></label>
      </>)}
      <Note m={m} />
      <button className="inv-big" disabled={pending}>{pending ? "Salvo…" : "Crea scheda e QR"}</button>
    </form>
  );
}

export function ReceiveForm({ skus }: { skus: { id: string; name: string; code: string }[] }) {
  const key = useRef(uid());
  const [lines, setLines] = useState([{ skuId: "", qty: "1", cost: "", disc: "" }]);
  const [head, setHead] = useState({ supplier: "", ref: "", extra: "" });
  const [m, setM] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const upd = (i: number, k: string, v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <form className="admin-card" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await A.receiveAction({ key: key.current, supplierName: head.supplier, reference: head.ref, extraCostsCents: head.extra ? parseEurToCents(head.extra) ?? 0 : 0,
          lines: lines.map((l) => ({ skuId: l.skuId, qty: parseInt(l.qty) || 0, unitCostCents: l.cost ? parseEurToCents(l.cost) : null, discountPct: parseFloat(l.disc) || 0 })) });
        if (r.ok) { setM({ ok: true, text: r.message ?? "Carico registrato." }); setLines([{ skuId: "", qty: "1", cost: "", disc: "" }]); setHead({ supplier: "", ref: "", extra: "" }); key.current = uid(); router.refresh(); }
        else setM({ ok: false, text: r.error });
      });
    }}>
      <h2 style={{ fontSize: 16 }}>Nuovo carico (merce ricevuta)</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 8 }}>
        <label className="inv-field">Fornitore<input value={head.supplier} onChange={(e) => setHead({ ...head, supplier: e.target.value })} /></label>
        <label className="inv-field">Documento / DDT<input value={head.ref} onChange={(e) => setHead({ ...head, ref: e.target.value })} /></label>
        <label className="inv-field">Spese di acquisto totali €<input inputMode="decimal" value={head.extra} onChange={(e) => setHead({ ...head, extra: e.target.value })} /></label>
      </div>
      {lines.map((l, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 8 }}>
          <label className="inv-field">Prodotto<select required value={l.skuId} onChange={(e) => upd(i, "skuId", e.target.value)}><option value="">—</option>{skus.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="inv-field">Quantità<input inputMode="numeric" value={l.qty} onChange={(e) => upd(i, "qty", e.target.value)} /></label>
          <label className="inv-field">Costo unit. €<input inputMode="decimal" value={l.cost} onChange={(e) => upd(i, "cost", e.target.value)} placeholder="da completare" /></label>
          <label className="inv-field">Sconto %<input inputMode="decimal" value={l.disc} onChange={(e) => upd(i, "disc", e.target.value)} /></label>
        </div>
      ))}
      <button type="button" className="btn btn-line btn-sm" onClick={() => setLines([...lines, { skuId: "", qty: "1", cost: "", disc: "" }])}>+ riga</button>
      <Note m={m} />
      <button className="inv-big" style={{ marginTop: 10 }} disabled={pending}>{pending ? "Registro…" : "Conferma carico"}</button>
    </form>
  );
}

export function LocationForm() {
  const [v, setV] = useState({ code: "", name: "" });
  const [m, setM] = useState<Msg>(null);
  const router = useRouter();
  return (
    <form onSubmit={async (e) => { e.preventDefault(); const r = await A.createLocationAction(v); setM({ ok: r.ok, text: r.ok ? "Salvata." : r.error }); if (r.ok) { setV({ code: "", name: "" }); router.refresh(); } }} style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
      <label className="inv-field">Codice<input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} placeholder="SCAF-A" /></label>
      <label className="inv-field">Nome<input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Scaffale A" /></label>
      <button className="btn btn-dark" style={{ marginBottom: 8 }}>Aggiungi ubicazione</button>
      <Note m={m} />
    </form>
  );
}
