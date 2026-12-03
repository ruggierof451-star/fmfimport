"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * Immagine con effetto "caricamento": finché la foto non è pronta si vede un riquadro con
 * un leggero luccichio al suo posto (niente spazio vuoto), poi la foto compare in
 * dissolvenza. Riceve solo valori semplici, così può stare nel browser senza trascinare
 * codice lato server.
 */
export function ImageFade({
  src,
  alt,
  sizes,
  quality,
  priority,
  eager,
  unoptimized,
  pad,
}: {
  src: string;
  alt: string;
  sizes: string;
  quality?: number;
  priority?: boolean;
  /** Scarica subito anche fuori dallo schermo (senza il caricamento "pigro" del browser). */
  eager?: boolean;
  unoptimized?: boolean;
  pad?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      <span className={`img-skel${loaded ? " done" : ""}`} aria-hidden="true" />
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        quality={quality}
        priority={priority}
        loading={priority ? undefined : eager ? "eager" : "lazy"}
        unoptimized={unoptimized}
        onLoad={() => setLoaded(true)}
        style={{ objectFit: "contain", opacity: loaded ? 1 : 0, transition: "opacity .35s ease", ...(pad ? { padding: "8%" } : {}) }}
      />
    </>
  );
}
