"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { editReceiptAction, voidReceiptAction } from "@/lib/inventory/actions";

interface Line { id: string; label: string; qty: number; totalEur: string | null }

/** Modifica o annulla un carico. Il costo è modificabile finché la merce non è stata usata; l'annullamento solo se intatta. */
export function ReceiptActions({ id, supplier, reference, note, lines, canVoid }: { id: string; supplier: string; reference: string; note: string; lines: Line[]; canVoid: boolean }) {
  const [mode, setMode] = useState<"" | "edit" | "void">("");
  const [f, setF] = useState({ supplier, reference, note, why: "" });
  const [costs, setCosts] = useState<Record<string, string>>(Object.fromEntries(lines.map((l) => [l.id, l.totalEur ?? ""])));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const key = useRef(crypto.randomUUID());
  const router = useRouter();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((o) => ({ ...o, [k]: e.target.value }));
  if (!mode) return <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><button className="btn btn-line btn-sm" onClick={() => setMode("edit")}>Modifica</button>{canVoid && <button className="btn btn-line btn-sm" onClick={() => setMode("void")}>Elimina / annulla</button>}</div>;
  const done = (r: { ok: boolean; message?: string; error?: string }) => { setMsg({ ok: r.ok, t: r.ok ? r.message ?? "Fatto" : r.error ?? "Errore" }); if (r.ok) { router.refresh(); setTimeout(() => setMode(""), 1200); } };
  return (
    <div className="admin-card" style={{ background: "var(--soft)", boxShadow: "none", marginTop: 6 }}>
      {mode === "edit" ? (<>
        <b>Modifica carico</b>
        <label className="inv-field">Fornitore<input name="fornitore" autoComplete="off" value={f.supplier} onChange={set("supplier")} /></label>
        <label className="inv-field">Documento / numero ordine fornitore<input name="documento" autoComplete="off" value={f.reference} onChange={set("reference")} /></label>
        <label className="inv-field">Nota<input name="nota" autoComplete="off" value={f.note} onChange={set("note")} /></label>
        {lines.map((l) => <label className="inv-field" key={l.id}>Costo totale pagato per {l.qty}× {l.label} (€)<input name={`costo-${l.id}`} autoComplete="off" inputMode="decimal" value={costs[l.id]} onChange={(e) => setCosts((o) => ({ ...o, [l.id]: e.target.value }))} /></label>)}
        <p className="muted" style={{ fontSize: 12 }}>Per cambiare le quantità: annulla il carico e rifallo, oppure usa «Correggi quantità» sul prodotto.</p>
        {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.t}</div>}
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-dark" disabled={pending} onClick={() => start(async () => done(await editReceiptAction({ receiptId: id, supplier: f.supplier, reference: f.reference, note: f.note, costs: lines.map((l) => ({ lineId: l.id, total: costs[l.id] === (l.totalEur ?? "") ? "__skip" : costs[l.id] })) })))}>Salva</button>
          <button className="btn btn-line" onClick={() => setMode("")}>Chiudi</button>
        </div>
      </>) : (<>
        <b>Eliminare questo carico?</b>
        <p style={{ fontSize: 13 }}>La merce viene tolta dal magazzino. Il carico resta nello storico come «annullato». Si può fare solo se nessun pezzo è stato ancora usato o venduto.</p>
        <label className="inv-field">Motivo<input name="motivo-annullo" autoComplete="off" value={f.why} onChange={set("why")} placeholder="es. inserito per errore" /></label>
        {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.t}</div>}
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-dark" disabled={pending || !f.why.trim()} onClick={() => start(async () => done(await voidReceiptAction({ key: key.current, receiptId: id, reason: f.why })))}>Conferma eliminazione</button>
          <button className="btn btn-line" onClick={() => setMode("")}>Chiudi</button>
        </div>
      </>)}
    </div>
  );
}
