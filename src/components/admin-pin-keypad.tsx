"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { unlockAdminAction, setupAdminPinAction } from "@/lib/admin-pin-actions";

const MIN_LEN = 4;
const MAX_LEN = 10;

/**
 * Tastierino numerico per l'accesso all'area admin. Due modalità:
 * - "unlock": si inserisce il PIN esistente ed si entra.
 * - "setup": primo accesso, nessun PIN ancora impostato: lo si crea (inserimento + conferma).
 */
export function AdminPinKeypad({ mode }: { mode: "unlock" | "setup" }) {
  const router = useRouter();
  const [digits, setDigits] = useState("");
  const [firstPin, setFirstPin] = useState<string | null>(null); // setup: PIN inserito al primo passo
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const confirming = mode === "setup" && firstPin !== null;

  function press(d: string) {
    setError("");
    setDigits((v) => (v.length >= MAX_LEN ? v : v + d));
  }
  function backspace() {
    setError("");
    setDigits((v) => v.slice(0, -1));
  }
  function clearAll() {
    setError("");
    setDigits("");
  }

  async function submit() {
    if (digits.length < MIN_LEN) {
      setError(`Il PIN deve avere almeno ${MIN_LEN} cifre.`);
      return;
    }
    setError("");

    if (mode === "setup") {
      if (!confirming) {
        setFirstPin(digits);
        setDigits("");
        return;
      }
      setBusy(true);
      const res = await setupAdminPinAction(firstPin!, digits);
      setBusy(false);
      if (!res.ok) {
        setError(res.error);
        setFirstPin(null);
        setDigits("");
        return;
      }
      router.replace("/admin");
      router.refresh();
      return;
    }

    setBusy(true);
    const res = await unlockAdminAction(digits);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      setDigits("");
      return;
    }
    router.replace("/admin");
    router.refresh();
  }

  const title =
    mode === "setup" ? (confirming ? "Conferma il nuovo PIN" : "Crea il PIN di accesso") : "Inserisci il PIN di accesso";

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, maxWidth: 320, margin: "0 auto" }}>
      <h1 style={{ fontSize: 20, fontWeight: 600, textAlign: "center" }}>{title}</h1>

      <div aria-live="polite" style={{ display: "flex", gap: 10, minHeight: 20 }}>
        {Array.from({ length: Math.max(MIN_LEN, digits.length) }).map((_, i) => (
          <span
            key={i}
            style={{
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: i < digits.length ? "var(--ink)" : "transparent",
              border: "2px solid var(--ink)",
              boxSizing: "border-box",
            }}
          />
        ))}
      </div>

      {error ? (
        <div className="alert err" style={{ width: "100%", textAlign: "center" }}>
          {error}
        </div>
      ) : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, width: "100%" }}>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <KeyButton key={d} onClick={() => press(d)} disabled={busy}>
            {d}
          </KeyButton>
        ))}
        <KeyButton onClick={clearAll} disabled={busy} subtle>
          C
        </KeyButton>
        <KeyButton onClick={() => press("0")} disabled={busy}>
          0
        </KeyButton>
        <KeyButton onClick={backspace} disabled={busy} subtle>
          ⌫
        </KeyButton>
      </div>

      <button className="btn btn-dark" style={{ width: "100%" }} disabled={busy || digits.length < MIN_LEN} onClick={submit}>
        {busy ? "…" : mode === "setup" && !confirming ? "Continua" : "Entra"}
      </button>
    </div>
  );
}

function KeyButton({
  children,
  onClick,
  disabled,
  subtle,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  subtle?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        height: 64,
        fontSize: subtle ? 20 : 24,
        fontWeight: 500,
        borderRadius: 12,
        border: "1px solid var(--line)",
        background: subtle ? "var(--soft,#f4f4f4)" : "#fff",
        cursor: disabled ? "default" : "pointer",
      }}
    >
      {children}
    </button>
  );
}
