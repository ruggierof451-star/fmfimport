"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adjustAction, setSkuActiveAction, updateSkuAction } from "@/lib/inventory/actions";

interface P { id: string; name: string; setName: string | null; language: string | null; format: string | null; edition: string | null; condition: string | null; grade: string | null; lowStockAt: number; safetyThreshold: number }

/** Modifica scheda prodotto. Il codice e il QR restano gli stessi; le quantità si correggono con «Correggi quantità». */
export function SkuEdit({ sku, canArchive, onHand = 0, canAdjust = false }: { sku: P; canArchive: boolean; onHand?: number; canAdjust?: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: sku.name, setName: sku.setName ?? "", language: sku.language ?? "", format: sku.format ?? "", edition: sku.edition ?? "", condition: sku.condition ?? "", grade: sku.grade ?? "", lowStockAt: String(sku.lowStockAt), safetyThreshold: String(sku.safetyThreshold) });
  const [qty, setQty] = useState(String(onHand));
  const [why, setWhy] = useState("Tenuto per collezione personale");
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
      {canAdjust && <>
        <label className="inv-field">Pezzi in magazzino (cambia il numero per correggere)<input name="giacenza" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
        {parseInt(qty || "0", 10) !== onHand && <label className="inv-field">Motivo della differenza<select name="motivo-giacenza" value={why} onChange={(e) => setWhy(e.target.value)}>{["Tenuto per collezione personale", "Regalato / omaggio", "Danneggiato o perso", "Errore di conteggio", "Altro"].map((w) => <option key={w}>{w}</option>)}</select></label>}
      </>}
      {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.t}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn btn-dark" disabled={pending} onClick={() => start(async () => { const target = parseInt(qty || "", 10);
          if (canAdjust && (!Number.isInteger(target) || target < 0)) { setMsg({ ok: false, t: "Quantità non valida." }); return; }
          const r = await updateSkuAction({ skuId: sku.id, ...f });
          if (r.ok && canAdjust && target !== onHand) { const a = await adjustAction({ key: crypto.randomUUID(), skuId: sku.id, delta: target - onHand, reason: why }); if (!a.ok) { setMsg({ ok: false, t: a.error }); return; } } setMsg({ ok: r.ok, t: r.ok ? (r.message ?? "Salvato") : r.error }); if (r.ok) router.refresh(); })}>Salva modifiche</button>
        <button className="btn btn-line" onClick={() => setOpen(false)}>Chiudi</button>
        {canArchive && <button className="btn btn-line" disabled={pending} onClick={() => { if (!confirm("Archiviare il prodotto? Sparisce dagli elenchi (lo storico resta). Possibile solo a magazzino vuoto.")) return; start(async () => { const r = await setSkuActiveAction({ skuId: sku.id, active: false }); setMsg({ ok: r.ok, t: r.ok ? (r.message ?? "Archiviato") : r.error }); if (r.ok) router.push("/prodotti"); }); }}>Archivia prodotto</button>}
      </div>
    </div>
  );
}
