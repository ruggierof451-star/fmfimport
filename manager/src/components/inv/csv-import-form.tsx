"use client";
import { useRef, useState, useTransition } from "react";
import { csvCommitAction, csvPreviewAction } from "@/lib/inventory/actions";
import type { CsvPreview } from "@/lib/inventory/csv-import";

export function CsvImportForm() {
  const [text, setText] = useState(""); const [prev, setPrev] = useState<CsvPreview | null>(null); const [msg, setMsg] = useState("");
  const [pending, start] = useTransition(); const key = useRef(crypto.randomUUID());
  return (
    <div className="admin-card" style={{ display: "grid", gap: 10, maxWidth: 720 }}>
      <h2 style={{ fontSize: 16 }}>Importa giacenze iniziali (CSV)</h2>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Colonne: codice; nome; quantita; costo (facoltativo); tipo; gioco. Prima vedi l&apos;anteprima: nulla viene scritto finché non confermi.</p>
      <input type="file" accept=".csv,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const t = await f.text(); setText(t); setMsg(""); const r = await csvPreviewAction(t); if (r.ok && r.data) setPrev(r.data); else setMsg(r.ok ? "" : r.error); }} />
      {prev && (<>
        <div className={`inv-msg ${prev.errors.length ? "err" : "ok"}`}>{prev.rows.length} righe valide · {prev.errors.length} errori</div>
        {prev.errors.slice(0, 20).map((e) => <div key={e.line} className="muted" style={{ fontSize: 13 }}>Riga {e.line}: {e.message}</div>)}
        <table className="admin"><tbody>{prev.rows.slice(0, 15).map((r) => <tr key={r.code}><td>{r.code}</td><td>{r.name}</td><td>{r.qty}</td><td>{r.unitCostCents == null ? "costo da completare" : (r.unitCostCents / 100).toFixed(2)}</td></tr>)}</tbody></table>
        <button className="inv-big" disabled={pending || prev.errors.length > 0 || !prev.rows.length} onClick={() => start(async () => { const r = await csvCommitAction({ key: key.current, text }); setMsg(r.ok ? (r.message ?? "Fatto") : r.error); })}>Conferma importazione</button>
      </>)}
      {msg && <div className="inv-msg ok">{msg}</div>}
    </div>
  );
}
