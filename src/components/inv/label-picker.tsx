"use client";
import { useState } from "react";

export function LabelPicker({ skus }: { skus: { id: string; name: string; code: string; language: string | null; format: string | null }[] }) {
  const [sel, setSel] = useState<string[]>([]);
  const [layout, setLayout] = useState<"a4" | "single">("a4");
  const [copies, setCopies] = useState("1");
  const [w, setW] = useState("50"), [h, setH] = useState("30");
  const url = `/api/admin/magazzino/etichette.pdf?ids=${sel.join(",")}&layout=${layout}&copies=${copies}${layout === "single" ? `&w=${w}&h=${h}` : ""}`;
  return (
    <div className="admin-card" style={{ maxWidth: 720 }}>
      <h2 style={{ fontSize: 16 }}>Etichette QR</h2>
      <p className="muted" style={{ fontSize: 13 }}>Le etichette permanenti non riportano costi né quantità. Ristampare non crea prodotti né movimenti.</p>
      {skus.map((s) => (
        <label key={s.id} style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--line)", alignItems: "center" }}>
          <input type="checkbox" checked={sel.includes(s.id)} onChange={(e) => setSel(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} style={{ width: 22, height: 22 }} />
          <span><b>{s.name}</b><br /><span className="muted" style={{ fontSize: 12 }}>{s.code}</span></span>
        </label>
      ))}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
        <label className="inv-field">Formato<select value={layout} onChange={(e) => setLayout(e.target.value as "a4" | "single")}><option value="a4">A4 (griglia)</option><option value="single">Singola (termica)</option></select></label>
        <label className="inv-field">Copie<input inputMode="numeric" value={copies} onChange={(e) => setCopies(e.target.value)} /></label>
        {layout === "single" && <><label className="inv-field">Larghezza mm<input value={w} onChange={(e) => setW(e.target.value)} /></label><label className="inv-field">Altezza mm<input value={h} onChange={(e) => setH(e.target.value)} /></label></>}
      </div>
      {sel.length > 0 ? <a className="inv-big" style={{ display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }} href={url} target="_blank">Anteprima e stampa PDF ({sel.length})</a> : <button className="inv-big" disabled>Seleziona almeno un prodotto</button>}
    </div>
  );
}
