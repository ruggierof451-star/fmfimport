"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { generateBrtLabelAction, confirmBrtLabelAction, deleteBrtLabelAction } from "@/lib/brt-actions";

export function AdminBrtLabelActions({
  orderId,
  hasLabel,
  confirmed,
  canConfirmAt,
}: {
  orderId: string;
  hasLabel: boolean;
  confirmed: boolean;
  /** Istante (epoch ms) da cui la conferma sarà permessa da BRT (5 minuti dopo la creazione); null se nessuna etichetta. */
  canConfirmAt: number | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!canConfirmAt || now >= canConfirmAt) return;
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [canConfirmAt, now]);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError(null);
    const res = await action();
    setBusy(false);
    if (!res.ok) setError(res.error ?? "Errore imprevisto.");
    router.refresh();
  }

  if (!hasLabel) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <button type="button" className="btn btn-dark" disabled={busy} onClick={() => run(() => generateBrtLabelAction(orderId))}>
          {busy ? "Generazione…" : "Genera etichetta BRT"}
        </button>
        {error ? <span style={{ color: "#B33", fontSize: 13 }}>{error}</span> : null}
      </div>
    );
  }

  const waitSec = canConfirmAt ? Math.max(0, Math.ceil((canConfirmAt - now) / 1000)) : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <a className="btn btn-line" href={`/api/admin/brt-label/${orderId}`} target="_blank" rel="noreferrer">
          Apri/stampa etichetta
        </a>
        {confirmed ? (
          <span className="pill" style={{ background: "var(--ok-wash)", borderColor: "var(--ok-wash)", color: "#155C33" }}>
            Confermata: inviata alla filiale BRT
          </span>
        ) : waitSec > 0 ? (
          <button type="button" className="btn btn-dark" disabled>
            Conferma disponibile tra {waitSec}s
          </button>
        ) : (
          <button type="button" className="btn btn-dark" disabled={busy} onClick={() => run(() => confirmBrtLabelAction(orderId))}>
            {busy ? "Conferma…" : "Conferma spedizione"}
          </button>
        )}
        {!confirmed ? (
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: "transparent", border: "1px solid #B33", color: "#E55" }}
            disabled={busy || waitSec > 0}
            title={waitSec > 0 ? `Disponibile tra ${waitSec}s` : undefined}
            onClick={() => {
              if (!confirm("Cancellare questa etichetta? Potrai generarne una nuova.")) return;
              run(() => deleteBrtLabelAction(orderId));
            }}
          >
            {busy ? "…" : "Cancella etichetta"}
          </button>
        ) : null}
      </div>
      {error ? <span style={{ color: "#B33", fontSize: 13 }}>{error}</span> : null}
    </div>
  );
}
