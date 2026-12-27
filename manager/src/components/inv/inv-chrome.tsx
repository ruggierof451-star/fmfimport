"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const TABS = [
  ["/", "Oggi"],
  ["/scansiona", "Scansiona"],
  ["/prodotti", "Prodotti"],
  ["/carichi", "Carichi"],
  ["/ordini", "Ordini e LIVE"],
  ["/report", "Report"],
  ["/movimenti", "Movimenti"],
  ["/etichette", "Etichette"],
  ["/abbina", "Abbina al PC"],
  ["/integrazioni", "Integrazioni"],
  ["/importa", "Importa CSV"],
  ["/utenti", "Utenti"],
  ...(process.env.NODE_ENV !== "production" ? ([["/simulatore", "Simulatore"]] as const) : []),
] as const;

export function InvTabs({ role = "ADMIN" }: { role?: "ADMIN" | "OPERATOR" | "VIEWER" }) {
  const p = usePathname();
  const adminOnly = ["/integrazioni", "/utenti", "/simulatore", "/importa", "/report"];
  const tabs = TABS.filter(([h]) => role === "ADMIN" || !adminOnly.includes(h));
  const on = (h: string) => (h === "/" ? p === h : p.startsWith(h));
  return (
    <>
      <nav className="inv-tabs">
        {tabs.map(([h, l]) => (
          <Link key={h} href={h} className={on(h) ? "on" : ""}>{l}</Link>
        ))}
      </nav>
      <nav className="inv-bottom" aria-label="Navigazione rapida">
        <Link href="/">Oggi</Link>
        <Link href="/scansiona" className="scan">Scansiona</Link>
        <Link href="/prodotti">Prodotti</Link>
        <Link href="/ordini">Ordini</Link>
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
        const r = await fetch("/api/rev", { cache: "no-store" });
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
