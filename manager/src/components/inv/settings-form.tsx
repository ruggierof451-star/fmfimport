"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveSettingsAction } from "@/lib/inventory/actions";

const FIELDS: { key: string; label: string; hint: string }[] = [
  { key: "feePct_TIKTOK", label: "TikTok Shop · commissione %", hint: "es. 9 (la tua è circa il 9%, ma varia: qui metti il valore tipico)" },
  { key: "feeFixed_TIKTOK", label: "TikTok Shop · quota fissa per ordine €", hint: "lascia vuoto se non c'è" },
  { key: "shipping_TIKTOK", label: "TikTok Shop · spedizione a nostro carico per ordine €", hint: "es. 2,00" },
  { key: "feePct_SITE", label: "Sito · commissione pagamento %", hint: "es. 1,5 per Stripe (0 per bonifico)" },
  { key: "feeFixed_SITE", label: "Sito · quota fissa per ordine €", hint: "es. 0,25 per Stripe" },
  { key: "shipping_SITE", label: "Sito · spedizione a nostro carico per ordine €", hint: "es. 4,50" },
  { key: "packaging", label: "Imballo per ordine €", hint: "buste, scatole, nastro: costo medio" },
];

/** I valori in € si digitano con la virgola; si salvano in centesimi. */
export function SettingsForm({ initial }: { initial: Record<string, string> }) {
  const [f, setF] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div style={{ display: "grid", gap: 10, maxWidth: 560 }}>
      {FIELDS.map((x) => (
        <label className="inv-field" key={x.key}>{x.label}
          <input name={x.key} autoComplete="off" inputMode="decimal" value={f[x.key] ?? ""} onChange={(e) => setF((o) => ({ ...o, [x.key]: e.target.value }))} placeholder={x.hint} />
        </label>
      ))}
      {msg && <div className={`inv-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.t}</div>}
      <button className="btn btn-dark" disabled={pending} onClick={() => start(async () => { const r = await saveSettingsAction(f); setMsg({ ok: r.ok, t: r.ok ? (r.message ?? "Salvato") : r.error }); if (r.ok) router.refresh(); })}>Salva impostazioni</button>
    </div>
  );
}
