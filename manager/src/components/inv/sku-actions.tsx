"use client";

import { useRef, useState, useTransition } from "react";
import { useOnline } from "@/components/inv/inv-chrome";
import * as A from "@/lib/inventory/actions";
import type { SkuSummary } from "@/lib/inventory/queries";
import { parseEurToCents } from "@/lib/inventory/money";

type Mode = "carica" | "scorpora" | "ordine" | "uscita" | "diretta" | "trasferisci" | "reso" | "rettifica";

const uid = () => crypto.randomUUID();

/** Nomi chiari + spiegazione di cosa fa ogni operazione. */
const MODES: Record<Mode, { title: string; sub: string; help: string }> = {
  carica: { title: "Aggiungi merce", sub: "È arrivata merce", help: "Aumenta la quantità in magazzino: per esempio è arrivato un ordine dal fornitore. Puoi indicare quanto l'hai pagata." },
  scorpora: { title: "Apri box", sub: "Box → bustine", help: "Apri un box sigillato: il box esce dal magazzino e compaiono le bustine che contiene, con il costo diviso fra loro." },
  ordine: { title: "Registra ordine", sub: "Riserva la merce", help: "Registra un ordine (sito, TikTok o banco): la merce viene riservata e non si può vendere altrove, ma resta in magazzino finché non la spedisci." },
  uscita: { title: "Spedisci ordine", sub: "Scala dal magazzino", help: "Conferma che la merce di un ordine registrato è partita: esce dal magazzino e la vendita viene contata." },
  diretta: { title: "Vendita al banco", sub: "Venduto subito", help: "Vendita fatta di persona, senza ordine: inserisci quanto hai incassato e la merce esce subito." },
  trasferisci: { title: "Sposta merce", sub: "Cambia scaffale", help: "Sposta dei pezzi in un'altra ubicazione (scaffale, scatola…). La quantità totale non cambia." },
  reso: { title: "Merce tornata", sub: "Reso senza ordine", help: "Per merce rientrata senza un ordine di riferimento. Per rendere un ordine preciso e stornare la vendita usa «Vendite e resi»." },
  rettifica: { title: "Correggi quantità", sub: "Collezione, perdite, errori", help: "Per togliere o aggiungere pezzi senza una vendita: tenuto per la collezione personale, regalato, danneggiato, errore di conteggio. Resta nello storico con il motivo." },
};
const WHY = ["Tenuto per collezione personale", "Regalato / omaggio", "Danneggiato o perso", "Errore di conteggio", "Altro"];

/** Pannello azioni su una scheda: una scansione individua il prodotto, una conferma esplicita registra il movimento una sola volta (chiave di idempotenza stabile fra i tentativi). */
export function SkuActions({ initial, locations, onChanged, role = "ADMIN" }: { initial: SkuSummary; locations: { id: string; code: string; name: string }[]; onChanged?: (s: SkuSummary) => void; role?: "ADMIN" | "OPERATOR" | "VIEWER" }) {
  const [sku, setSku] = useState(initial);
  const [mode, setMode] = useState<Mode | null>(null);
  const [qty, setQty] = useState("1");
  // un campo = uno stato: nessun valore può "scivolare" da una modalità all'altra (es. nota del reso nel prezzo)
  const EMPTY = { cost: "", orderRef: "", price: "", note: "", dir: "remove", reason: WHY[0], returnWhy: "Cliente ha cambiato idea" };
  const [f, setF] = useState(EMPTY);
  const setField = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((o) => ({ ...o, [k]: e.target.value }));
  const [channel, setChannel] = useState("TIKTOK");
  const [resId, setResId] = useState("");
  const [toLoc, setToLoc] = useState("");
  const [disp, setDisp] = useState<"RESTOCK" | "QUARANTINE" | "DISCARD">("QUARANTINE");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const online = useOnline();
  const key = useRef(uid());
  const typed = useRef(false);
  const n = parseInt(qty || "0", 10) || 0;

  function pick(m: Mode) {
    setMode(m === mode ? null : m);
    typed.current = false;
    setQty("1");
    setF(EMPTY);
    setMsg(null);
    key.current = uid();
    if (m === "uscita" && sku.openReservations[0]) setResId(sku.openReservations[0].id);
    if (m === "trasferisci" && locations.length) setToLoc(locations.find((l) => l.id !== sku.locations[0]?.id)?.id ?? "");
  }
  const key1 = (d: number) => {
    const fresh = !typed.current; // il valore predefinito 1 non conta: "+12" come prima scelta imposta 12
    typed.current = true;
    setQty((q) => String(Math.max(1, (fresh ? 0 : parseInt(q || "0", 10) || 0) + d)));
  };
  const tap = (d: string) => {
    const fresh = !typed.current;
    typed.current = d !== "⌫" || !fresh;
    setQty((q) => (d === "⌫" ? q.slice(0, -1) || "0" : fresh || q === "0" ? d : (q + d).slice(0, 5)));
  };

  // anteprima prima/dopo (solo effetti sul saldo del prodotto scansionato)
  const after = (() => {
    const b = { ...sku };
    switch (mode) {
      case "carica": b.onHand += n; break;
      case "scorpora": b.onHand -= n; break;
      case "ordine": b.reserved += n; break;
      case "uscita": b.onHand -= n; b.reserved -= n; break;
      case "diretta": b.onHand -= n; break;
      case "reso": b.onHand += n; if (disp === "QUARANTINE") b.blocked += n; if (disp === "DISCARD") b.onHand -= n; break;
      case "rettifica": b.onHand += f.dir === "remove" ? -n : n; break;
    }
    return { ...b, available: b.onHand - b.reserved - b.blocked };
  })();

  function confirm() {
    const k = key.current;
    start(async () => {
      let r: A.ActionResult<unknown>;
      switch (mode) {
        case "carica": r = await A.receiveAction({ key: k, reference: "Carico rapido", lines: [{ skuId: sku.id, qty: n, unitCostCents: parseEurToCents(f.cost) }] }); break;
        case "scorpora": { const h = await A.holdForOpeningAction({ key: `${k}-h`, boxSkuId: sku.id, qty: n }); if (!h.ok) { r = h; break; }
          const hid = (h.data as { reservationId?: string } | undefined)?.reservationId;
          r = await A.openBoxAction({ key: k, boxSkuId: sku.id, qty: n, holdReservationId: hid }); break; }
        case "ordine": r = await A.reserveAction({ key: k, skuId: sku.id, qty: n, channel, orderRef: f.orderRef, price: f.price }); break;
        case "uscita": r = await A.fulfillAction({ key: k, reservationId: resId, qty: n }); break;
        case "diretta": { const c = parseEurToCents(f.price); if (c == null) { r = { ok: false, error: "Inserisci il prezzo incassato." }; break; } r = await A.sellDirectAction({ key: k, skuId: sku.id, qty: n, revenueCents: c }); break; }
        case "trasferisci": r = await A.transferAction({ key: k, skuId: sku.id, qty: n, fromLocationId: sku.locations[0]?.id ?? "", toLocationId: toLoc }); break;
        case "reso": r = await A.returnAction({ key: k, skuId: sku.id, qty: n, disposition: disp, reason: f.note.trim() ? `${f.returnWhy}: ${f.note.trim()}` : f.returnWhy }); break;
        case "rettifica": r = await A.adjustAction({ key: k, skuId: sku.id, delta: f.dir === "remove" ? -n : n, reason: f.note.trim() ? `${f.reason}: ${f.note.trim()}` : f.reason }); break;
        default: return;
      }
      if (r.ok) {
        const fresh = await A.refreshSkuAction(sku.id);
        if (fresh.ok && fresh.data) { setSku(fresh.data); onChanged?.(fresh.data); }
        setMsg({ ok: true, text: r.message ?? "Fatto." });
        setMode(null); setQty("1"); setF(EMPTY); key.current = uid();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  const isBox = sku.kind === "BOX";
  const needsQty = !!mode;
  const valid = !!mode && online && !pending && n > 0 && (mode !== "uscita" || !!resId) && (mode !== "ordine" || channel === "MANUAL" || f.orderRef.trim() !== "") && (mode !== "trasferisci" || !!toLoc);

  return (
    <div className="admin-card">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "start" }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{sku.name}</div>
          <div className="muted" style={{ fontSize: 13 }}>{sku.code}{sku.language ? ` · ${sku.language}` : ""}{sku.format ? ` · ${sku.format}` : ""}</div>
        </div>
        <span className="inv-pill">{sku.kind === "BOX" ? "Box" : sku.kind === "PACK" ? "Bustina" : sku.kind === "SINGLE" ? "Carta" : "Altro"}</span>
      </div>
      <div className="inv-balance" style={{ marginTop: 12 }}>
        <div><b>{sku.onHand}</b><span>Fisico</span></div>
        <div><b>{sku.reserved}</b><span>Riservato</span></div>
        <div><b>{sku.blocked}</b><span>Bloccato</span></div>
        <div className="av"><b>{sku.available}</b><span>Vendibile</span></div>
      </div>
      <div style={{ fontSize: 13, margin: "10px 0" }}>
        {sku.locations.length ? sku.locations.map((l) => <span key={l.id} className="inv-pill" style={{ marginRight: 6 }}>{l.name}: {l.qty}</span>) : <span className="muted">Nessuna ubicazione con pezzi</span>}
      </div>
      {sku.openReservations.length > 0 && (
        <div style={{ fontSize: 13, marginBottom: 6 }}>
          Prenotazioni aperte: {sku.openReservations.map((r) => <span key={r.id} className="inv-pill warn" style={{ marginRight: 6 }}>{r.channel} {r.orderRef} ×{r.open}</span>)}
        </div>
      )}

      {role === "VIEWER" ? <p className="muted" style={{ fontSize: 13 }}>Account in sola lettura: nessuna operazione disponibile.</p> : <div className="inv-actions">
        {(["carica", ...(isBox ? ["scorpora"] : []), "ordine", "uscita", "diretta", "trasferisci", "reso", ...(role === "ADMIN" ? ["rettifica"] : [])] as Mode[]).map((m) => (
          <button key={m} className={mode === m ? "on" : ""} onClick={() => pick(m)} disabled={m === "uscita" && !sku.openReservations.length} title={MODES[m].help}>
            <span style={{ display: "block", fontSize: 15 }}>{MODES[m].title}</span>
            <span style={{ display: "block", fontSize: 11.5, fontWeight: 500, opacity: .75 }}>{MODES[m].sub}</span>
          </button>
        ))}
      </div>}
      {mode && <div className="inv-msg" style={{ background: "var(--brand-l)", color: "var(--brand-d)" }}><b>{MODES[mode].title}.</b> {MODES[mode].help}</div>}

      {mode && (
        <div>
          {needsQty && (
            <>
              <div className="inv-qty">{qty}</div>
              <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                {[1, 3, 6, 12].map((d) => <button key={d} className="btn btn-line btn-sm" onClick={() => key1(d === 1 ? 1 : d)}>+{d}</button>)}
                <button className="btn btn-line btn-sm" onClick={() => setQty("1")}>Reset</button>
              </div>
              <div className="inv-keys">
                {["1","2","3","4","5","6","7","8","9","⌫","0"].map((d) => <button key={d} onClick={() => tap(d)}>{d}</button>)}
              </div>
            </>
          )}
          {mode === "carica" && <label className="inv-field">Costo unitario € (facoltativo: vuoto = “da completare”)<input name="costo" autoComplete="off" inputMode="decimal" value={f.cost} onChange={setField("cost")} placeholder="es. 380,00" /></label>}
          {mode === "ordine" && (<>
            <label className="inv-field">Canale<select value={channel} onChange={(e) => setChannel(e.target.value)}><option value="TIKTOK">TikTok Shop</option><option value="SITE">Sito</option><option value="MANUAL">Manuale</option></select></label>
            <label className="inv-field">Numero ordine {channel === "MANUAL" ? "(facoltativo: se vuoto ne assegno uno)" : "del sito o di TikTok"}<input name="ordine" autoComplete="off" value={f.orderRef} onChange={setField("orderRef")} placeholder="es. 5764300123" /></label>
            <label className="inv-field">Prezzo incassato € (facoltativo)<input name="prezzo" autoComplete="off" inputMode="decimal" value={f.price} onChange={setField("price")} placeholder="es. 7,00" /></label>
          </>)}
          {mode === "uscita" && <label className="inv-field">Prenotazione<select value={resId} onChange={(e) => setResId(e.target.value)}>{sku.openReservations.map((r) => <option key={r.id} value={r.id}>{r.channel} {r.orderRef} · da evadere {r.open}</option>)}</select></label>}
          {mode === "diretta" && <label className="inv-field">Prezzo incassato totale € (IVA inclusa)<input name="prezzo" autoComplete="off" inputMode="decimal" value={f.price} onChange={setField("price")} /></label>}
          {mode === "trasferisci" && <label className="inv-field">Verso<select value={toLoc} onChange={(e) => setToLoc(e.target.value)}><option value="">—</option>{locations.filter((l) => l.id !== sku.locations[0]?.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>}
          {mode === "reso" && (<>
            <label className="inv-field">Esito controllo<select value={disp} onChange={(e) => setDisp(e.target.value as typeof disp)}><option value="QUARANTINE">In quarantena (da controllare)</option><option value="RESTOCK">Rientra vendibile</option><option value="DISCARD">Non rientra (danneggiato)</option></select></label>
            <label className="inv-field">Motivo del reso<select name="motivo" value={f.returnWhy} onChange={setField("returnWhy")}><option>Cliente ha cambiato idea</option><option>Prodotto difettoso o danneggiato</option><option>Errore di spedizione</option><option>Rifiutato alla consegna</option><option>Altro</option></select></label>
            <label className="inv-field">Nota (facoltativa)<input name="nota" autoComplete="off" value={f.note} onChange={setField("note")} /></label>
          </>)}
          {mode === "rettifica" && (<>
            <label className="inv-field">Cosa vuoi fare<select name="direzione" value={f.dir} onChange={setField("dir")}><option value="remove">Togli pezzi dal magazzino</option><option value="add">Aggiungi pezzi (trovati / errore)</option></select></label>
            <label className="inv-field">Motivo<select name="motivo-rettifica" value={f.reason} onChange={setField("reason")}>{WHY.map((w) => <option key={w}>{w}</option>)}</select></label>
            <label className="inv-field">Nota (facoltativa)<input name="nota" autoComplete="off" value={f.note} onChange={setField("note")} /></label>
          </>)}

          {mode !== "trasferisci" && (
            <p style={{ fontSize: 14, margin: "10px 0" }}>
              Prima: fisico <b>{sku.onHand}</b> · vendibile <b>{sku.available}</b> → Dopo: fisico <b>{after.onHand}</b> · vendibile <b>{after.available}</b>
            </p>
          )}
          {!online && <div className="inv-msg err">Sei offline: la conferma è bloccata finché non riletto le giacenze.</div>}
          <button className="inv-big" disabled={!valid} onClick={confirm}>{pending ? "Registro…" : mode ? `Conferma: ${MODES[mode].title}` : "Conferma"}</button>
        </div>
      )}
      {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</div>}
    </div>
  );
}
