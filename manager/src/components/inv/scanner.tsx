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
  const [cam, setCam] = useState<"off" | "on" | "denied" | "unsupported">("off");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SkuSummary[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const paused = useRef(false);
  const [info, setInfo] = useState<string | null>(null);

  function stop() {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCam((c) => (c === "on" ? "off" : c));
  }
  useEffect(() => stop, []);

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
    if (!navigator.mediaDevices?.getUserMedia) return setCam("unsupported");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      stream.current = s;
      setCam("on");
      paused.current = false;
      const v = video.current!;
      v.srcObject = s;
      await v.play();
      const BDc = (window as unknown as { BarcodeDetector?: new (o: object) => BD }).BarcodeDetector;
      const det = BDc ? new BDc({ formats: ["qr_code"] }) : null;
      const jsQR = det ? null : (await import("jsqr")).default;
      const cv = document.createElement("canvas");
      const loop = async () => {
        if (!stream.current || paused.current) return;
        if (v.readyState >= 2) {
          let value: string | null = null;
          if (det) { try { value = (await det.detect(v))[0]?.rawValue ?? null; } catch { /* frame non leggibile */ } }
          else if (jsQR) {
            cv.width = v.videoWidth; cv.height = v.videoHeight;
            const ctx = cv.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(v, 0, 0);
            const d = ctx.getImageData(0, 0, cv.width, cv.height);
            value = jsQR(d.data, d.width, d.height)?.data ?? null;
          }
          if (value) { paused.current = true; stop(); resolve(value); return; }
        }
        raf.current = requestAnimationFrame(loop);
      };
      loop();
    } catch (e) {
      setCam((e as DOMException).name === "NotAllowedError" ? "denied" : "unsupported");
    }
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    const text = await decodeImage(await createImageBitmap(f));
    if (text) resolve(text); else setErr("Nessun QR leggibile nella foto.");
  }

  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 560 }}>
      <div className="admin-card">
        {cam === "on" ? (
          <>
            <video ref={video} className="inv-video" playsInline muted />
            <button className="btn btn-line" style={{ marginTop: 8, width: "100%" }} onClick={stop}>Ferma fotocamera</button>
          </>
        ) : (
          <>
            <button className="inv-big" onClick={startCamera}>Apri la fotocamera e scansiona</button>
            <p className="muted" style={{ fontSize: 13, margin: "8px 0 0" }}>
              {cam === "denied" ? "Permesso negato: usa la foto dalla galleria o la ricerca qui sotto." : cam === "unsupported" ? "Fotocamera non disponibile (occupata dalla diretta o browser non supportato): usa foto o ricerca." : "La fotocamera si usa solo dopo il tuo consenso e solo in questa schermata. Con la fotocamera normale del telefono il QR apre comunque la scheda."}
            </p>
          </>
        )}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && query && resolve(query)} placeholder="Cerca nome, codice o certificato" style={{ flex: 1, height: 46, border: "1px solid #bbb", borderRadius: 10, padding: "0 12px", fontSize: 16 }} />
          <button className="btn btn-dark" onClick={() => query && resolve(query)} disabled={pending}>Cerca</button>
        </div>
        <label className="btn btn-line btn-sm" style={{ marginTop: 8, display: "inline-flex" }}>
          Foto dalla galleria
          <input type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      </div>
      {info && <div className="inv-msg ok" role="status">{info}</div>}
      {err && <div className="inv-msg err">{err}</div>}
      {results?.map((s) => <SkuActions key={s.id} initial={s} locations={locations} role={role} />)}
    </div>
  );
}
