"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ImageFade } from "@/components/image-fade";

export interface GalleryImage {
  src: string;
  unoptimized: boolean;
  /** Foto ritagliata senza margini: le si dà un po' d'aria (come nella foto principale). */
  pad?: boolean;
}

const SWIPE_PX = 45;
const MAX_ZOOM = 5;
const TAP_ZOOM = 2.5;

/**
 * Galleria della scheda prodotto.
 * - Computer: passando col mouse sulla foto si ingrandisce nel punto indicato.
 * - Clic / tocco sulla foto: si apre a tutto schermo; lì si zooma con due dita (pinch),
 *   doppio tocco, rotellina o clic, e si sposta trascinando. Con più foto si scorre
 *   con lo swipe o con le frecce; Esc o ✕ per chiudere.
 * - Con più foto, sotto compaiono le miniature; su telefono si scorre anche con lo swipe.
 */
export function ProductGallery({ images, alt, badge }: { images: GalleryImage[]; alt: string; badge?: string }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [hoverZoom, setHoverZoom] = useState<{ x: number; y: number } | null>(null);
  const [canHover, setCanHover] = useState(false);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const n = images.length;
  const current = images[Math.min(index, n - 1)];

  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setCanHover(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const go = useCallback((d: number) => setIndex((i) => (i + d + n) % n), [n]);

  return (
    <div className="gal">
      <div
        className={`main pg-main${canHover ? " pg-hover" : ""}`}
        role="button"
        tabIndex={0}
        aria-label="Apri la foto a tutto schermo"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
          }
          if (n > 1 && e.key === "ArrowRight") go(1);
          if (n > 1 && e.key === "ArrowLeft") go(-1);
        }}
        onMouseMove={(e) => {
          if (!canHover) return;
          const r = e.currentTarget.getBoundingClientRect();
          setHoverZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}
        onMouseLeave={() => setHoverZoom(null)}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.moved = true;
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (n > 1 && e.pointerType !== "mouse" && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
            go(dx < 0 ? 1 : -1);
            return;
          }
          if (!d.moved) setOpen(true);
        }}
      >
        <div
          className="pg-zoom"
          style={
            hoverZoom
              ? { transform: "scale(2)", transformOrigin: `${hoverZoom.x}% ${hoverZoom.y}%` }
              : { transform: "scale(1)", transformOrigin: "50% 50%" }
          }
        >
          <ImageFade
            key={current.src}
            src={current.src}
            alt={n > 1 ? `${alt} – foto ${index + 1} di ${n}` : alt}
            sizes="(max-width: 760px) 92vw, 460px"
            quality={75}
            priority={index === 0}
            unoptimized={current.unoptimized}
            pad={current.pad}
          />
        </div>
        {badge ? (
          <span className="lang" style={{ fontSize: 13 }}>
            {badge}
          </span>
        ) : null}
        <span className="pg-hint" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="7" />
            <path d="M16.5 16.5 21 21M11 8v6M8 11h6" />
          </svg>
        </span>
        {n > 1 ? (
          <span className="pg-count" aria-hidden="true">
            {index + 1}/{n}
          </span>
        ) : null}
      </div>

      {n > 1 ? (
        <div className="pg-thumbs" role="tablist" aria-label="Foto del prodotto">
          {images.map((img, i) => (
            <button
              key={img.src + i}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Foto ${i + 1} di ${n}`}
              className={i === index ? "on" : undefined}
              onClick={() => setIndex(i)}
            >
              <span className="thumb-img">
                <Image
                  src={img.src}
                  alt=""
                  fill
                  sizes="72px"
                  quality={60}
                  unoptimized={img.unoptimized}
                  style={{ objectFit: "contain" }}
                />
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {open ? <Lightbox images={images} index={index} onIndex={setIndex} onClose={() => setOpen(false)} alt={alt} /> : null}
    </div>
  );
}

function Lightbox({
  images,
  index,
  onIndex,
  onClose,
  alt,
}: {
  images: GalleryImage[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  alt: string;
}) {
  const n = images.length;
  const stage = useRef<HTMLDivElement>(null);
  const [t, setTState] = useState({ s: 1, x: 0, y: 0 });
  const tRef = useRef(t);
  const [touching, setTouching] = useState(false);
  // Aggiorna sia lo stato (per il disegno) sia il ref (letto dai gesti senza attendere il render).
  const setT = useCallback((v: { s: number; x: number; y: number }) => {
    tRef.current = v;
    setTState(v);
  }, []);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    startDist: number;
    startS: number;
    startT: { x: number; y: number };
    startMid: { x: number; y: number };
    start1: { x: number; y: number };
    moved: boolean;
  } | null>(null);
  const lastTap = useRef(0);

  const reset = useCallback(() => setT({ s: 1, x: 0, y: 0 }), [setT]);
  const go = useCallback(
    (d: number) => {
      reset();
      onIndex((index + d + n) % n);
    },
    [index, n, onIndex, reset]
  );

  // Coordinate relative al centro dello stage.
  const rel = (cx: number, cy: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: cx - r.left - r.width / 2, y: cy - r.top - r.height / 2 };
  };
  const clamp = useCallback((s: number, x: number, y: number) => {
    const r = stage.current?.getBoundingClientRect();
    if (!r || s <= 1) return { s: 1, x: 0, y: 0 };
    const mx = ((s - 1) * r.width) / 2;
    const my = ((s - 1) * r.height) / 2;
    return { s, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  }, []);
  // Zoom a un livello mantenendo fermo il punto p (relativo al centro).
  const zoomAt = useCallback(
    (s1: number, p: { x: number; y: number }) => {
      const { s: s0, x: x0, y: y0 } = tRef.current;
      const s = Math.max(1, Math.min(MAX_ZOOM, s1));
      const cx = (p.x - x0) / s0;
      const cy = (p.y - y0) / s0;
      setT(clamp(s, p.x - s * cx, p.y - s * cy));
    },
    [clamp, setT]
  );

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (n > 1 && e.key === "ArrowRight") go(1);
      if (n > 1 && e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [go, n, onClose]);

  const img = images[index];

  return (
    <div className="pg-lb" role="dialog" aria-modal="true" aria-label="Foto a tutto schermo">
      <div
        ref={stage}
        className="pg-stage"
        onWheel={(e) => {
          const p = rel(e.clientX, e.clientY);
          zoomAt(tRef.current.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p);
        }}
        onPointerDown={(e) => {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // alcuni browser rifiutano la cattura: i gesti funzionano lo stesso
          }
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          setTouching(true);
          const pts = [...pointers.current.values()];
          const tt = tRef.current;
          if (pts.length === 2) {
            const mid = rel((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
            gesture.current = {
              startDist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
              startS: tt.s,
              startT: { x: tt.x, y: tt.y },
              startMid: mid,
              start1: { x: e.clientX, y: e.clientY },
              moved: true,
            };
          } else if (pts.length === 1) {
            gesture.current = { startDist: 0, startS: tt.s, startT: { x: tt.x, y: tt.y }, startMid: { x: 0, y: 0 }, start1: { x: e.clientX, y: e.clientY }, moved: false };
          }
        }}
        onPointerMove={(e) => {
          if (!pointers.current.has(e.pointerId)) return;
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const g = gesture.current;
          if (!g) return;
          const pts = [...pointers.current.values()];
          if (pts.length >= 2 && g.startDist > 0) {
            const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            const mid = rel((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
            const s = Math.max(1, Math.min(MAX_ZOOM, (g.startS * dist) / g.startDist));
            const cx = (g.startMid.x - g.startT.x) / g.startS;
            const cy = (g.startMid.y - g.startT.y) / g.startS;
            setT(clamp(s, mid.x - s * cx, mid.y - s * cy));
          } else if (pts.length === 1) {
            const dx = e.clientX - g.start1.x;
            const dy = e.clientY - g.start1.y;
            if (Math.hypot(dx, dy) > 6) g.moved = true;
            if (tRef.current.s > 1) setT(clamp(tRef.current.s, g.startT.x + dx, g.startT.y + dy));
          }
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          const wasPinch = pointers.current.size >= 2;
          pointers.current.delete(e.pointerId);
          if (!pointers.current.size) setTouching(false);
          if (wasPinch) {
            // resta un dito: riparte la gestione dello spostamento da lì
            const rest = [...pointers.current.values()][0];
            if (rest) gesture.current = { startDist: 0, startS: tRef.current.s, startT: { x: tRef.current.x, y: tRef.current.y }, startMid: { x: 0, y: 0 }, start1: rest, moved: true };
            return;
          }
          gesture.current = null;
          if (!g) return;
          const dx = e.clientX - g.start1.x;
          const dy = e.clientY - g.start1.y;
          if (tRef.current.s === 1 && n > 1 && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
            go(dx < 0 ? 1 : -1);
            return;
          }
          if (g.moved) return;
          const p = rel(e.clientX, e.clientY);
          if (e.pointerType === "mouse") {
            if (tRef.current.s > 1) reset();
            else zoomAt(TAP_ZOOM, p);
            return;
          }
          const now = Date.now();
          if (now - lastTap.current < 300) {
            lastTap.current = 0;
            if (tRef.current.s > 1) reset();
            else zoomAt(TAP_ZOOM, p);
          } else {
            lastTap.current = now;
          }
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          gesture.current = null;
          if (!pointers.current.size) setTouching(false);
        }}
      >
        <Image
          src={img.src}
          alt={n > 1 ? `${alt} – foto ${index + 1} di ${n}` : alt}
          width={1200}
          height={1200}
          sizes="100vw"
          quality={85}
          unoptimized={img.unoptimized}
          draggable={false}
          style={{
            transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})`,
            cursor: t.s > 1 ? "zoom-out" : "zoom-in",
            transition: touching ? "none" : "transform .18s ease-out",
          }}
        />
      </div>

      <button type="button" className="pg-close" onClick={onClose} aria-label="Chiudi">
        <svg viewBox="0 0 24 24">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      {n > 1 ? (
        <>
          <button type="button" className="pg-nav pg-prev" onClick={() => go(-1)} aria-label="Foto precedente">
            <svg viewBox="0 0 24 24">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button type="button" className="pg-nav pg-next" onClick={() => go(1)} aria-label="Foto successiva">
            <svg viewBox="0 0 24 24">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
          <span className="pg-lb-count">
            {index + 1} / {n}
          </span>
        </>
      ) : null}
      <span className="pg-lb-tip">{t.s > 1 ? "Trascina per spostarti" : "Doppio tocco o due dita per ingrandire"}</span>
    </div>
  );
}
