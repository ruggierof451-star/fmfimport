"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createListingAction, deleteListingAction } from "@/lib/inventory/actions";

export function ListingForm({ simAllowed }: { simAllowed: boolean }) {
  const [f, setF] = useState({ channel: "TIKTOK", externalId: "", sku: "", multiplier: "1" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((o) => ({ ...o, [k]: e.target.value }));
  return (
    <div style={{ display: "grid", gap: 8, maxWidth: 520 }}>
      <b>Collega un prodotto a un&apos;inserzione</b>
      <label className="inv-field">Canale<select name="canale" value={f.channel} onChange={set("channel")}><option value="TIKTOK">TikTok Shop</option><option value="SITE">Sito fmfcards.com</option></select></label>
      <label className="inv-field">ID dell&apos;inserzione sul canale (SKU ID TikTok o ID prodotto del sito)<input name="externalId" autoComplete="off" value={f.externalId} onChange={set("externalId")} /></label>
      <label className="inv-field">Prodotto del magazzino (codice, nome o QR)<input name="sku" autoComplete="off" value={f.sku} onChange={set("sku")} /></label>
      <label className="inv-field">Quanti pezzi di magazzino usa una vendita (1 = uno; set da 3 bustine = 3)<input name="molt" inputMode="numeric" value={f.multiplier} onChange={set("multiplier")} /></label>
      {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.t}</div>}
      <button className="btn btn-dark" disabled={pending || !f.externalId.trim() || !f.sku.trim()} onClick={() => start(async () => {
        const r = await createListingAction({ channel: f.channel as "SITE" | "TIKTOK", externalId: f.externalId, skuId: f.sku, multiplier: f.multiplier, simulated: simAllowed });
        setMsg({ ok: r.ok, t: r.ok ? (r.message ?? "Fatto") : r.error }); if (r.ok) { setF((o) => ({ ...o, externalId: "", sku: "" })); router.refresh(); }
      })}>Collega</button>
    </div>
  );
}
export const RemoveListing = ({ id }: { id: string }) => {
  const [pending, start] = useTransition(); const router = useRouter();
  return <button className="btn btn-line btn-sm" disabled={pending} onClick={() => { if (confirm("Rimuovere il collegamento? Il canale non riceverà più aggiornamenti per questo prodotto.")) start(async () => { await deleteListingAction(id); router.refresh(); }); }}>Rimuovi</button>;
};
