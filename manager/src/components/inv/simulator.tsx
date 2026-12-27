"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import * as S from "@/lib/inventory/sim-actions";

export function SimControls() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const router = useRouter();
  const run = (fn: () => Promise<unknown>) => start(async () => { const r = (await fn()) as { ok?: boolean; error?: string }; setMsg(r.ok === false ? (r.error ?? "Errore") : "Fatto"); router.refresh(); });
  const btn = (l: string, f: () => Promise<unknown>) => <button key={l} className="btn btn-line btn-sm" disabled={pending} onClick={() => run(f)}>{l}</button>;
  return (
    <div className="admin-card" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      {btn("Ordine sito ×4", () => S.simOrderAction("SITE", 4))}
      {btn("Ordine TikTok ×3", () => S.simOrderAction("TIKTOK", 3))}
      {btn("Annulla ultimo sito", () => S.simCancelLastAction("SITE"))}
      {btn("Annulla ultimo TikTok", () => S.simCancelLastAction("TIKTOK"))}
      <span className="muted">|</span>
      {btn("Rete TikTok: giù", () => S.simNetworkAction("DOWN"))}
      {btn("Rete TikTok: ok", () => S.simNetworkAction("OK"))}
      {btn("Risposta senza effetto", () => S.simNetworkAction("PARTIAL"))}
      <span className="muted">|</span>
      {btn("Esegui coda", S.simWorkerAction)}
      {btn("Riconcilia", S.simReconcileAction)}
      <span className="muted" style={{ fontSize: 13 }}>{msg}</span>
    </div>
  );
}
