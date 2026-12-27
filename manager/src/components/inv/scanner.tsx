"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { SkuActions } from "@/components/inv/sku-actions";
import { lookupAction } from "@/lib/inventory/actions";
import type { SkuSummary } from "@/lib/inventory/queries";

type BD = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> };

/** Decodifica un QR da un'immagine (galleria): BarcodeDetector se c'è, altrimenti jsQR locale. Nessuna immagine esce dal dispositivo. */
async function decodeImage(bitmap: ImageBitmap): Promise<string | null> {
  const BDc = (window as unknown as { BarcodeDetector?: new (o: object) => BD }).BarcodeDetector;
  if (BDc) {
    try { const r = await new BDc({ formats: ["qr_code"] }).detect(bitmap); if (r[0]) return r[0].rawValue; } catch { /* ripiega su jsQR */ }
  }
  const c = document.createElement("canvas");
  c.width = bitmap.width; c.height = bitmap.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  const { default: jsQR } = await import("jsqr");
  const d = ctx.getImageData(0, 0, c.width, c.height);
  return jsQR(d.data, d.width, d.height)?.data ?? null;
}

export function Scanner({ locations, role, onText }: { locations: { id: string; code: string; name: string }[]; role: "ADMIN" | "OPERATOR" | "VIEWER"; /** Modalità telefono→PC: invece di aprire la scheda, inoltra il testo letto e riarma la fotocamera. */ onText?: (text: string) => Promise<string> }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef(0);
  const [cam, setCam] = useState<"off" | "starting" | "on" | "denied" | "unsupported" | "nocamera" | "busy">("off");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SkuSummary[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const paused = useRef(false);
  const [info, setInfo] = useState<string | null>(null);

  const runId = useRef(0); // invalida avvii vecchi (doppio tocco, uscita dalla pagina, riapertura rapida)
  const lastRead = useRef<{ v: string; t: number }>({ v: "", t: 0 });

  function stop() {
    runId.current++;
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setCam((c) => (c === "on" || c === "starting" ? "off" : c));
  }
  useEffect(() => () => stop(), []);

  function resolve(text: string) {
    setErr(null);
    if (onText) {
      start(async () => { setInfo(await onText(text)); setTimeout(() => startCamera(), 1200); });
      return;
    }
    start(async () => {
      const r = await lookupAction(text);
      if (!r.ok) return setErr(r.error);
      if (!r.data?.length) { setResults([]); setErr("Codice non riconosciuto. Cerca per nome o codice interno; un QR sconosciuto non crea articoli."); return; }
      setResults(r.data);
    });
  }

  async function startCamera() {
    setErr(null);
    if (cam === "starting" || stream.current) return; // niente doppi avvii
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setCam("unsupported");
    const id = ++runId.current;
    setCam("starting");
    try {
      // fotocamera posteriore se possibile; se il dispositivo non la sa scegliere, qualunque fotocamera
      let s: MediaStream;
      try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
      catch (e) {
        const n = (e as DOMException).name;
        if (n === "NotAllowedError" || n === "SecurityError") throw e;
        s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      if (id !== runId.current) { s.getTracks().forEach((t) => t.stop()); return; } // l'utente ha chiuso nel frattempo
      stream.current = s;
      paused.current = false;
      const v = video.current; // il <video> è sempre nel DOM: esiste prima dell'avvio
      if (!v) throw new DOMException("Elemento video non disponibile", "InvalidStateError");
      v.setAttribute("playsinline", "true"); v.muted = true;
      v.srcObject = s;
      await v.play();
      if (id !== runId.current) return;
      setCam("on");
      const BDc = (window as unknown as { BarcodeDetector?: new (o: object) => BD }).BarcodeDetector;
      let det: BD | null = null;
      try { det = BDc ? new BDc({ formats: ["qr_code"] }) : null; } catch { det = null; }
      const jsQR = det ? null : (await import("jsqr")).default;
      const cv = document.createElement("canvas");
      const loop = async () => {
        if (id !== runId.current || !stream.current || paused.current) return;
        if (v.readyState >= 2 && v.videoWidth > 0) {
          let value: string | null = null;
          if (det) { try { value = (await det.detect(v))[0]?.rawValue ?? null; } catch { /* frame non leggibile */ } }
          else if (jsQR) {
            cv.width = v.videoWidth; cv.height = v.videoHeight;
            const ctx = cv.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(v, 0, 0);
            const d = ctx.getImageData(0, 0, cv.width, cv.height);
            value = jsQR(d.data, d.width, d.height)?.data ?? null;
          }
          const now = Date.now();
          if (value && !(value === lastRead.current.v && now - lastRead.current.t < 2500)) { // niente scansioni doppie involontarie
            lastRead.current = { v: value, t: now };
            paused.current = true; stop(); resolve(value); return;
          }
        }
        raf.current = requestAnimationFrame(loop);
      };
      loop();
    } catch (e) {
      stop();
      const n = (e as DOMException).name;
      setCam(n === "NotAllowedError" || n === "SecurityError" ? "denied" : n === "NotFoundError" || n === "OverconstrainedError" ? "nocamera" : n === "NotReadableError" || n === "AbortError" ? "busy" : "unsupported");
    }
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    try {
      const text = await decodeImage(await createImageBitmap(f));
      if (text) resolve(text); else setErr("Nessun QR leggibile nella foto: avvicinati e inquadra solo l'etichetta.");
    } catch { setErr("Impossibile leggere l'immagine."); }
  }

  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 560 }}>
      <div className="admin-card">
        {/* il video è sempre presente: l'avvio non dipende da un rendering successivo */}
        <video ref={video} className="inv-video" playsInline muted style={{ display: cam === "on" ? "block" : "none" }} />
        {cam === "on" ? (
          <button className="btn btn-line" style={{ marginTop: 8, width: "100%" }} onClick={stop}>Ferma fotocamera</button>
        ) : (
          <>
            <button className="inv-big" onClick={startCamera} disabled={cam === "starting"}>{cam === "starting" ? "Avvio fotocamera…" : cam === "off" ? "Apri la fotocamera e scansiona" : "Riprova con la fotocamera"}</button>
            <p className="muted" style={{ fontSize: 13, margin: "8px 0 0" }} role={cam === "off" ? undefined : "alert"}>
              {cam === "denied" ? "Fotocamera bloccata. Su iPhone: tocca «aA» nella barra di Safari → Impostazioni sito web → Fotocamera → Consenti, poi ricarica. Se hai aggiunto l'app alla Home, riaprila da Safari. Intanto puoi usare «Scatta foto» o la galleria."
                : cam === "nocamera" ? "Nessuna fotocamera trovata su questo dispositivo: usa la galleria o la ricerca."
                : cam === "busy" ? "La fotocamera è occupata da un'altra app (es. la diretta): chiudila e riprova, oppure usa «Scatta foto»."
                : cam === "unsupported" ? "Fotocamera non disponibile in questo browser o la pagina non è sicura (serve HTTPS): usa «Scatta foto», la galleria o la ricerca."
                : "La fotocamera si usa solo dopo il tuo consenso e solo in questa schermata."}
            </p>
          </>
        )}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && query && resolve(query)} placeholder="Cerca nome, codice o certificato" style={{ flex: 1, height: 46, border: "1px solid #bbb", borderRadius: 10, padding: "0 12px", fontSize: 16 }} />
          <button className="btn btn-dark" onClick={() => query && resolve(query)} disabled={pending}>Cerca</button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <label className="btn btn-line btn-sm" style={{ display: "inline-flex" }}>
            Scatta foto
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <label className="btn btn-line btn-sm" style={{ display: "inline-flex" }}>
            Foto dalla galleria
            <input type="file" accept="image/*" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
      </div>
      {info && <div className="inv-msg ok" role="status">{info}</div>}
      {err && <div className="inv-msg err">{err}</div>}
      {results?.map((s) => <SkuActions key={s.id} initial={s} locations={locations} role={role} startMode={results.length === 1 && role !== "VIEWER" ? "vendi" : undefined} />)}
    </div>
  );
}
