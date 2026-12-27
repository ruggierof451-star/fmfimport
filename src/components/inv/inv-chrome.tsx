"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const TABS = [
  ["/admin/magazzino", "Oggi"],
  ["/admin/magazzino/scansiona", "Scansiona"],
  ["/admin/magazzino/prodotti", "Prodotti"],
  ["/admin/magazzino/carichi", "Carichi"],
  ["/admin/magazzino/ordini", "Ordini e LIVE"],
  ["/admin/magazzino/movimenti", "Movimenti"],
  ["/admin/magazzino/etichette", "Etichette"],
  ["/admin/magazzino/integrazioni", "Integrazioni"],
  ...(process.env.NODE_ENV !== "production" ? ([["/admin/magazzino/simulatore", "Simulatore"]] as const) : []),
] as const;

export function InvTabs() {
  const p = usePathname();
  const on = (h: string) => (h === "/admin/magazzino" ? p === h : p.startsWith(h));
  return (
    <>
      <nav className="inv-tabs">
        {TABS.map(([h, l]) => (
          <Link key={h} href={h} className={on(h) ? "on" : ""}>{l}</Link>
        ))}
      </nav>
      <nav className="inv-bottom" aria-label="Navigazione rapida">
        <Link href="/admin/magazzino">Oggi</Link>
        <Link href="/admin/magazzino/scansiona" className="scan">Scansiona</Link>
        <Link href="/admin/magazzino/prodotti">Prodotti</Link>
        <Link href="/admin/magazzino/ordini">Ordini</Link>
      </nav>
    </>
  );
}

/** Aggiornamento "live": polling breve della revisione; al cambio ricarica i dati del server. Mostra quando sono obsoleti. */
export function LiveSync() {
  const router = useRouter();
  const rev = useRef<string | null>(null);
  const [state, setState] = useState<{ at: Date | null; stale: boolean; offline: boolean }>({ at: null, stale: false, offline: false });
  useEffect(() => {
    let stop = false;
    let fails = 0;
    async function tick() {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/admin/magazzino/rev", { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const { rev: next } = (await r.json()) as { rev: string };
        fails = 0;
        if (rev.current !== null && rev.current !== next) router.refresh();
        rev.current = next;
        if (!stop) setState({ at: new Date(), stale: false, offline: false });
      } catch {
        fails += 1;
        if (!stop && fails >= 2) setState((s) => ({ ...s, stale: true, offline: !navigator.onLine }));
      }
    }
    tick();
    const t = setInterval(tick, 3000);
    const v = () => !document.hidden && tick();
    document.addEventListener("visibilitychange", v);
    return () => { stop = true; clearInterval(t); document.removeEventListener("visibilitychange", v); };
  }, [router]);
  return (
    <div className={`inv-live${state.stale ? " stale" : ""}`}>
      <i />
      {state.stale ? (state.offline ? "Offline: i dati possono essere obsoleti, le conferme sono bloccate" : "Collegamento perso: dati non aggiornati, riprovo…") : state.at ? `Dati aggiornati alle ${state.at.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome" })}` : "Connessione…"}
    </div>
  );
}

export function useOnline() {
  return useSyncExternalStore(
    (cb) => { window.addEventListener("online", cb); window.addEventListener("offline", cb); return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); }; },
    () => navigator.onLine,
    () => true,
  );
}
