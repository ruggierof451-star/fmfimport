"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { OPEN_CONSENT_EVENT, openConsentBanner, saveConsent, type Consent } from "@/lib/consent";
import { useConsent } from "@/lib/consent-hooks";

// Banner del consenso: "Accetta" e "Rifiuta" hanno lo stesso peso visivo (linee guida del
// Garante privacy). Senza una scelta salvata il pixel di Meta non parte.
export function CookieConsent() {
  const consent = useConsent();
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    const open = () => setReopened(true);
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  function choose(choice: Consent) {
    saveConsent(choice);
    setReopened(false);
  }

  const visible = consent === null || (reopened && consent !== "pending");
  if (!visible) return null;

  const button = {
    flex: "1 1 0",
    border: "none",
    borderRadius: 8,
    padding: "10px 18px",
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer",
  } as const;

  return (
    <div
      role="dialog"
      aria-label="Consenso cookie"
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 120,
        maxWidth: 560,
        marginInline: "auto",
        background: "#111",
        color: "#fff",
        borderRadius: 12,
        padding: "16px 18px",
        boxShadow: "0 12px 32px rgba(0,0,0,.3)",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
        Usiamo cookie tecnici necessari al funzionamento del sito (carrello, accesso). Con il tuo consenso usiamo anche
        il pixel di Meta, per misurare le nostre pubblicità su Facebook e Instagram e mostrarti inserzioni pertinenti.
        Puoi cambiare idea quando vuoi da &quot;Preferenze cookie&quot; in fondo alla pagina.{" "}
        <Link href="/cookie" style={{ color: "var(--gold)" }}>
          Scopri di più
        </Link>
        .
      </p>
      <div style={{ display: "flex", gap: 10 }}>
        <button type="button" onClick={() => choose("necessary")} style={{ ...button, background: "#fff", color: "#000" }}>
          Rifiuta
        </button>
        <button type="button" onClick={() => choose("all")} style={{ ...button, background: "var(--gold)", color: "#000" }}>
          Accetta
        </button>
      </div>
    </div>
  );
}

/** Link nel footer per riaprire il banner e cambiare scelta. */
export function CookiePreferencesLink() {
  return (
    <button
      type="button"
      onClick={openConsentBanner}
      style={{ background: "none", border: "none", padding: 0, color: "inherit", font: "inherit", cursor: "pointer", textAlign: "left" }}
    >
      Preferenze cookie
    </button>
  );
}
