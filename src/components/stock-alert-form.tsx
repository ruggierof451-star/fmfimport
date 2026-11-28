"use client";

import { useState } from "react";
import { requestStockAlertAction } from "@/lib/stock-alert-actions";

/**
 * Form "Avvisami quando torna disponibile", mostrato sui prodotti esauriti. Il cliente
 * lascia l'email e riceve un avviso al rientro delle scorte.
 */
export function StockAlertForm({ productId, defaultEmail = "" }: { productId: string; defaultEmail?: string }) {
  const [email, setEmail] = useState(defaultEmail);
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const res = await requestStockAlertAction({ productId, email });
    if (res.ok) {
      setState("done");
      setMessage(res.message ?? "Ti avviseremo appena torna disponibile.");
    } else {
      setState("error");
      setMessage(res.error ?? "Qualcosa è andato storto. Riprova.");
    }
  }

  if (state === "done") {
    return (
      <div style={{ background: "#E3F6E9", border: "1px solid #BFE6CC", borderRadius: 10, padding: "12px 14px", fontSize: 14, color: "#15663F" }}>
        ✓ {message}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 14, fontWeight: 600 }}>Esaurito — avvisami quando torna disponibile</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          className="in"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="La tua email"
          style={{ flex: "1 1 200px" }}
        />
        <button type="submit" className="btn btn-dark" disabled={state === "sending"}>
          {state === "sending" ? "Invio…" : "Avvisami"}
        </button>
      </div>
      {state === "error" ? <div style={{ fontSize: 13, color: "#9C1F1F" }}>{message}</div> : null}
      <div className="muted" style={{ fontSize: 12 }}>Una sola email, quando il prodotto rientra. Niente spam.</div>
    </form>
  );
}
