"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Scanner } from "@/components/inv/scanner";
import { SkuActions } from "@/components/inv/sku-actions";
import { confirmPairingAction, sendScanAction } from "@/lib/inventory/pairing-actions";
import { refreshSkuAction } from "@/lib/inventory/actions";
import type { SkuSummary } from "@/lib/inventory/queries";

/** Postazione PC: mostra il QR temporaneo, riceve le scansioni del telefono e le applica al contesto d'ordine corrente. */
export function Station() {
  const [p, setP] = useState<{ id: string; qr: string; expiresAt: string } | null>(null);
  const [status, setStatus] = useState("—");
  const [ctx, setCtx] = useState({ ref: "", version: 0 });
  const [cards, setCards] = useState<SkuSummary[]>([]);
  const [err, setErr] = useState("");
  const [left, setLeft] = useState(0);
  const ver = useRef(0);

  const open = async () => {
    setErr(""); setCards([]);
    const r = await fetch("/api/pairing", { method: "POST" });
    if (!r.ok) return setErr("Impossibile aprire la postazione.");
    const j = await r.json();
    setP(j); setStatus("PENDING"); setCtx({ ref: "", version: 0 }); ver.current = 0;
  };
  const revoke = async () => { if (p) await fetch(`/api/pairing/${p.id}`, { method: "DELETE" }); setStatus("REVOKED"); };
  const setContext = async () => {
    if (!p) return;
    const r = await fetch(`/api/pairing/${p.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ contextRef: ctx.ref || null }) });
    if (r.ok) { const j = await r.json(); ver.current = j.contextVersion; setCtx((c) => ({ ...c, version: j.contextVersion })); setCards([]); }
  };

  useEffect(() => {
    if (!p || status === "REVOKED") return;
    const t = setInterval(async () => {
      setLeft(Math.max(0, Math.round((new Date(p.expiresAt).getTime() - Date.now()) / 1000)));
      const r = await fetch(`/api/pairing/${p.id}`, { cache: "no-store" });
      if (!r.ok) return;
      const j = (await r.json()) as { status: string; contextVersion: number; scans: { skuId: string }[] };
      setStatus(j.status);
      for (const sc of j.scans) { const s = await refreshSkuAction(sc.skuId); if (s.ok && s.data) setCards((c) => [s.data!, ...c.filter((x) => x.id !== s.data!.id)]); }
    }, 1500);
    return () => clearInterval(t);
  }, [p, status]);

  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 560 }}>
      <div className="admin-card">
        <h2 style={{ fontSize: 16 }}>Usa il telefono come lettore di questo PC</h2>
        {!p || status === "REVOKED" ? <button className="inv-big" onClick={open}>Genera QR di abbinamento</button> : null}
        {p && status === "PENDING" && (<>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.qr} alt="QR di abbinamento" width={260} height={260} style={{ margin: "10px auto", display: "block" }} />
          <p className="muted" style={{ textAlign: "center" }}>Inquadralo col telefono (già collegato con il tuo account). Valido ancora {left}s, monouso.</p>
          {left === 0 && <button className="inv-big" onClick={open}>QR scaduto: generane uno nuovo</button>}
        </>)}
        {p && status === "PAIRED" && (<>
          <div className="inv-msg ok">Telefono abbinato. La quantità si conferma qui sul PC.</div>
          <label className="inv-field">Ordine in preparazione (contesto)<input value={ctx.ref} onChange={(e) => setCtx({ ...ctx, ref: e.target.value })} placeholder="es. numero ordine" /></label>
          <button className="btn btn-dark" onClick={setContext}>Imposta ordine {ctx.version > 0 ? `(versione ${ctx.version})` : ""}</button>{" "}
          <button className="btn btn-line" onClick={revoke}>Revoca abbinamento</button>
        </>)}
        {err && <div className="inv-msg err">{err}</div>}
      </div>
      {cards.map((c) => <SkuActions key={c.id} initial={c} locations={[]} />)}
    </div>
  );
}

/** Pagina aperta dal telefono inquadrando il QR della postazione: richiede login e conferma esplicita. */
export function PhoneConfirm({ code }: { code: string }) {
  const [msg, setMsg] = useState("");
  const router = useRouter();
  return (
    <div className="admin-card" style={{ maxWidth: 420 }}>
      <h2 style={{ fontSize: 16 }}>Abbinare questo telefono a una postazione PC?</h2>
      <p className="muted">Il telefono invierà al PC i prodotti che inquadri. Non conferma quantità.</p>
      <button className="inv-big" onClick={async () => { const r = await confirmPairingAction(code); if (r.ok) router.push(`/telefono/${r.id}`); else setMsg(r.error); }}>Conferma abbinamento</button>
      {msg && <div className="inv-msg err">{msg}</div>}
    </div>
  );
}

export function PhoneScanner({ id }: { id: string }) {
  const [active, setActive] = useState(true);
  const onText = useCallback(async (text: string) => {
    const st = await fetch(`/api/pairing/${id}`, { cache: "no-store" });
    if (!st.ok) { setActive(false); return "Abbinamento non più valido."; }
    const j = await st.json();
    if (j.status !== "PAIRED") { setActive(false); return "Abbinamento revocato o scaduto."; }
    const r = await sendScanAction(id, text, j.contextVersion);
    return r.ok ? `Inviato al PC: ${r.name}` : r.error;
  }, [id]);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="inv-msg ok">Modalità lettore del PC: ogni prodotto inquadrato viene inviato alla postazione.</div>
      {active ? <Scanner locations={[]} role="VIEWER" onText={onText} /> : <div className="inv-msg err">Abbinamento terminato.</div>}
      <button className="btn btn-line" onClick={async () => { await fetch(`/api/pairing/${id}`, { method: "DELETE" }); setActive(false); }}>Termina abbinamento</button>
    </div>
  );
}
