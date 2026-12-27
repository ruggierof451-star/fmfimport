"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CommandButton } from "@/components/inv/forms";
import { cancelOrderAction, cancelSoldAction, returnSaleAction, updateSaleAction } from "@/lib/inventory/actions";

export const CancelOrderButton = ({ channel, orderRef }: { channel: string; orderRef: string }) => (
  <CommandButton label="Annulla ordine" confirmText={`Annullare l'ordine ${orderRef}? La merce prenotata torna disponibile.`} run={() => cancelOrderAction({ channel, orderRef })} />
);

/** Reso di una riga già uscita: quantità, esito della merce, rimborso e commissioni restituite. Una sola conferma, chiave di idempotenza stabile. */
export function ReturnForm({ saleLineId, max, revenue }: { saleLineId: string; max: number; revenue: number | null }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ qty: "1", disposition: "RESTOCK" as "RESTOCK" | "QUARANTINE" | "DISCARD", refund: "", fees: "", why: "Cliente ha cambiato idea", note: "" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const key = useRef(crypto.randomUUID());
  const router = useRouter();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((o) => ({ ...o, [k]: e.target.value }));
  if (!open) return <button className="btn btn-line btn-sm" onClick={() => setOpen(true)}>Reso / annulla vendita</button>;
  return (
    <div className="admin-card" style={{ marginTop: 8, background: "var(--soft)", boxShadow: "none" }}>
      <b>Reso: la vendita viene stornata</b>
      <label className="inv-field">Quanti pezzi tornano (max {max})<input name="qty" inputMode="numeric" value={f.qty} onChange={set("qty")} /></label>
      <label className="inv-field">Esito della merce<select name="esito" value={f.disposition} onChange={set("disposition")}><option value="RESTOCK">Rientra in magazzino (vendibile)</option><option value="QUARANTINE">In quarantena (da controllare)</option><option value="DISCARD">Non rientra (danneggiata/persa)</option></select></label>
      <label className="inv-field">Rimborsato al cliente € {revenue != null ? "(vuoto = in proporzione all'incasso)" : "(incasso non noto)"}<input name="rimborso" autoComplete="off" inputMode="decimal" value={f.refund} onChange={set("refund")} /></label>
      <label className="inv-field">Commissioni restituite dal canale € (se previste)<input name="commissioni" autoComplete="off" inputMode="decimal" value={f.fees} onChange={set("fees")} /></label>
      <label className="inv-field">Motivo<select name="motivo" value={f.why} onChange={set("why")}><option>Cliente ha cambiato idea</option><option>Prodotto difettoso o danneggiato</option><option>Errore di spedizione</option><option>Rifiutato alla consegna</option><option>Altro</option></select></label>
      <label className="inv-field">Nota (facoltativa)<input name="nota" autoComplete="off" value={f.note} onChange={set("note")} /></label>
      {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.t}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-dark" disabled={pending} onClick={() => start(async () => {
          const r = await returnSaleAction({ key: key.current, saleLineId, qty: parseInt(f.qty, 10) || 0, disposition: f.disposition, refund: f.refund, feesRefunded: f.fees, reason: f.note.trim() ? `${f.why}: ${f.note.trim()}` : f.why });
          setMsg({ ok: r.ok, t: r.ok ? (r.message ?? "Fatto") : r.error });
          if (r.ok) { key.current = crypto.randomUUID(); router.refresh(); setTimeout(() => setOpen(false), 1500); }
        })}>{pending ? "Registro…" : "Conferma reso"}</button>
        <button className="btn btn-line" onClick={() => setOpen(false)}>Chiudi</button>
      </div>
    </div>
  );
}

const eur = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
/** Correzione dei dati economici: incassato reale, commissioni, spedizione, pubblicità/affiliazione, imballo, altro. */
export function SaleEdit({ id, revenue, fees, shipping, affiliate, packaging, other }: { id: string; revenue: number | null; fees: number; shipping: number; affiliate: number; packaging: number; other: number }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ revenue: eur(revenue), fees: eur(fees), shipping: eur(shipping), affiliate: eur(affiliate), packaging: eur(packaging), other: eur(other) });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((o) => ({ ...o, [k]: e.target.value }));
  if (!open) return <button className="btn btn-line btn-sm" onClick={() => setOpen(true)}>Correggi prezzo e costi</button>;
  const fld = (k: keyof typeof f, label: string) => <label className="inv-field" key={k}>{label}<input name={k} autoComplete="off" inputMode="decimal" value={f[k]} onChange={set(k)} placeholder="0,00" /></label>;
  return (
    <div className="admin-card" style={{ marginTop: 8, background: "var(--soft)", boxShadow: "none" }}>
      <b>Prezzo e costi di questa vendita</b>
      {fld("revenue", "Incassato dal cliente €")}{fld("fees", "Commissioni del canale €")}{fld("shipping", "Spedizione pagata da noi €")}{fld("affiliate", "Pubblicità / affiliazione €")}{fld("packaging", "Imballo €")}{fld("other", "Altri costi €")}
      {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.t}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-dark" disabled={pending} onClick={() => start(async () => { const r = await updateSaleAction({ saleLineId: id, ...f }); setMsg({ ok: r.ok, t: r.ok ? (r.message ?? "Salvato") : r.error }); if (r.ok) { router.refresh(); setTimeout(() => setOpen(false), 1000); } })}>Salva</button>
        <button className="btn btn-line" onClick={() => setOpen(false)}>Chiudi</button>
      </div>
    </div>
  );
}

/** Per le aste con pagamento fallito: un tocco, la merce rientra e la vendita sparisce dai conti. */
export function PaymentFailedButton({ saleLineId }: { saleLineId: string }) {
  const key = useRef(crypto.randomUUID());
  return <CommandButton label="Pagamento non riuscito" confirmText="Il cliente non ha pagato: annullo la vendita e rimetto la merce in magazzino?" run={() => cancelSoldAction({ key: key.current, saleLineId })} />;
}
