"use client";

import { createContext, useContext, useCallback, useEffect, useRef, useState } from "react";

/**
 * Lista desideri salvata nel browser (localStorage): funziona per tutti, anche senza
 * account, e il cuore sulle schede è immediato (nessuna chiamata al server). La pagina
 * /lista-desideri legge questi id e recupera i prodotti.
 */
const KEY = "fmf_wishlist";

interface WishlistCtx {
  ids: string[];
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  remove: (id: string) => void;
  count: number;
}

const Ctx = createContext<WishlistCtx | null>(null);

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const [ids, setIds] = useState<string[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setIds(JSON.parse(raw));
    } catch {
      /* localStorage non disponibile: lista vuota */
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      /* ignora */
    }
  }, [ids]);

  // Sincronizza tra schede/finestre: localStorage è per origine, non per scheda, ma senza
  // questo ascolto toccare un cuore in una scheda non aggiorna il contatore nelle altre
  // finché non si ricarica la pagina. L'evento "storage" arriva solo alle ALTRE schede,
  // mai a quella che ha scritto, quindi non crea un giro infinito con l'effetto sopra.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key !== KEY) return;
      try {
        setIds(e.newValue ? JSON.parse(e.newValue) : []);
      } catch {
        /* valore non valido: ignora */
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const has = useCallback((id: string) => ids.includes(id), [ids]);
  const toggle = useCallback((id: string) => setIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [id, ...p])), []);
  const remove = useCallback((id: string) => setIds((p) => p.filter((x) => x !== id)), []);

  return <Ctx.Provider value={{ ids, has, toggle, remove, count: ids.length }}>{children}</Ctx.Provider>;
}

export function useWishlist(): WishlistCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useWishlist fuori da WishlistProvider");
  return c;
}
