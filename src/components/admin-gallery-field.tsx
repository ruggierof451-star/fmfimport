"use client";

import { useRef, useState } from "react";
import { uploadProductPhoto } from "@/components/image-upload-field";
import { displayImageUrl } from "@/lib/blob-image";

const MAX_EXTRA = 10;

/**
 * Foto aggiuntive del prodotto (la principale resta nel campo "Foto prodotto").
 * Si possono caricare più foto insieme, riordinarle con le frecce e toglierle.
 */
export function AdminGalleryField({ value, onChange }: { value: string[]; onChange: (urls: string[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");

  async function handleFiles(files: File[]) {
    const room = MAX_EXTRA - value.length;
    if (room <= 0) {
      setError(`Massimo ${MAX_EXTRA} foto aggiuntive.`);
      return;
    }
    const list = files.slice(0, room);
    setError(files.length > room ? `Caricate solo le prime ${room}: massimo ${MAX_EXTRA} foto aggiuntive.` : "");
    setUploading(list.length);
    const urls: string[] = [];
    for (const file of list) {
      const r = await uploadProductPhoto(file);
      if (r.url) urls.push(r.url);
      else setError(r.error ?? "Caricamento non riuscito.");
      setUploading((n) => n - 1);
    }
    if (urls.length) onChange([...value, ...urls]);
  }

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div className="fl">
      Altre foto ({value.length}/{MAX_EXTRA})
      {value.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {value.map((url, i) => (
            <div key={url + i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, border: "1px solid var(--line)", borderRadius: 8, padding: 6 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={displayImageUrl(url)} alt="" style={{ height: 64, width: 64, objectFit: "contain" }} />
              <div style={{ display: "flex", gap: 4 }}>
                <button type="button" className="btn btn-line btn-sm" style={{ padding: "2px 8px" }} onClick={() => move(i, -1)} disabled={i === 0} aria-label="Sposta prima">
                  ←
                </button>
                <button type="button" className="btn btn-line btn-sm" style={{ padding: "2px 8px" }} onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label="Sposta dopo">
                  →
                </button>
                <button type="button" className="btn btn-line btn-sm" style={{ padding: "2px 8px" }} onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label="Rimuovi foto">
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void handleFiles(files);
        }}
      />
      <button
        type="button"
        className="btn btn-line btn-sm"
        style={{ alignSelf: "flex-start" }}
        disabled={uploading > 0 || value.length >= MAX_EXTRA}
        onClick={() => inputRef.current?.click()}
      >
        {uploading > 0 ? `Caricamento… (${uploading})` : "Aggiungi foto (anche più di una)"}
      </button>
      <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>
        Retro, dettagli, contenuto della confezione… Compaiono nella scheda prodotto dopo la foto principale, in questo ordine.
      </span>
      {error ? <span className="e">{error}</span> : null}
    </div>
  );
}
