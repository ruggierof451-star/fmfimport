"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setSkuActiveAction, updateSkuAction } from "@/lib/inventory/actions";

interface P { id: string; name: string; setName: string | null; language: string | null; format: string | null; edition: string | null; condition: string | null; grade: string | null; lowStockAt: number; safetyThreshold: number }

/** Modifica scheda prodotto. Il codice e il QR restano gli stessi; le quantità si correggono con «Correggi quantità». */
export function SkuEdit({ sku, canArchive }: { sku: P; canArchive: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: sku.name, setName: sku.setName ?? "", language: sku.language ?? "", format: sku.format ?? "", edition: sku.edition ?? "", condition: sku.condition ?? "", grade: sku.grade ?? "", lowStockAt: String(sku.lowStockAt), safetyThreshold: String(sku.safetyThreshold) });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((o) => ({ ...o, [k]: e.target.value }));
  if (!open) return <button className="btn btn-line btn-sm" onClick={() => setOpen(true)}>Modifica scheda</button>;
  const fld = (k: keyof typeof f, label: string) => <label className="inv-field" key={k}>{label}<input name={k} autoComplete="off" value={f[k]} onChange={set(k)} /></label>;
  return (
    <div className="admin-card" style={{ background: "var(--soft)", boxShadow: "none" }}>
      <b>Modifica scheda</b>
      <p className="muted" style={{ fontSize: 12 }}>Per cambiare le quantità (es. un pezzo tenuto per la collezione) usa il pulsante «Correggi quantità» qui sopra.</p>
      {fld("name", "Nome")}{fld("setName", "Espansione")}{fld("language", "Lingua")}{fld("format", "Formato")}{fld("edition", "Edizione")}{fld("condition", "Condizione")}{fld("grade", "Voto (se gradata)")}{fld("lowStockAt", "Avvisami quando restano meno di")}{fld("safetyThreshold", "Scorta di sicurezza sui canali")}
      {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.t}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn btn-dark" disabled={pending} onClick={() => start(async () => { const r = await updateSkuAction({ skuId: sku.id, ...f }); setMsg({ ok: r.ok, t: r.ok ? (r.message ?? "Salvato") : r.error }); if (r.ok) router.refresh(); })}>Salva modifiche</button>
        <button className="btn btn-line" onClick={() => setOpen(false)}>Chiudi</button>
        {canArchive && <button className="btn btn-line" disabled={pending} onClick={() => { if (!confirm("Archiviare il prodotto? Sparisce dagli elenchi (lo storico resta). Possibile solo a magazzino vuoto.")) return; start(async () => { const r = await setSkuActiveAction({ skuId: sku.id, active: false }); setMsg({ ok: r.ok, t: r.ok ? (r.message ?? "Archiviato") : r.error }); if (r.ok) router.push("/prodotti"); }); }}>Archivia prodotto</button>}
      </div>
    </div>
  );
}
