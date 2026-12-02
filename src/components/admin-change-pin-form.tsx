"use client";

import { useState } from "react";
import { changeAdminPinAction } from "@/lib/admin-pin-actions";

/** Cambia il PIN di accesso all'area admin: serve il PIN attuale per confermare l'identità. */
export function AdminChangePinForm() {
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const onlyDigits = (v: string) => v.replace(/\D/g, "").slice(0, 10);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const res = await changeAdminPinAction(currentPin, newPin, confirm);
    setBusy(false);
    if (res.ok) {
      setMessage("PIN aggiornato.");
      setCurrentPin("");
      setNewPin("");
      setConfirm("");
    } else {
      setMessage(res.error);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="admin-card" style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 480 }}>
      <b>Codice di accesso all&apos;area admin</b>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        Il PIN viene richiesto a ogni accesso al pannello. Da 4 a 10 cifre.
      </p>
      {message ? <div className={`alert ${message === "PIN aggiornato." ? "ok" : "err"}`}>{message}</div> : null}
      <label className="fl">
        PIN attuale
        <input className="in" inputMode="numeric" value={currentPin} onChange={(e) => setCurrentPin(onlyDigits(e.target.value))} autoComplete="off" />
      </label>
      <label className="fl">
        Nuovo PIN
        <input className="in" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(onlyDigits(e.target.value))} autoComplete="off" />
      </label>
      <label className="fl">
        Conferma nuovo PIN
        <input className="in" inputMode="numeric" value={confirm} onChange={(e) => setConfirm(onlyDigits(e.target.value))} autoComplete="off" />
      </label>
      <button className="btn btn-dark" type="submit" disabled={busy} style={{ alignSelf: "flex-start" }}>
        {busy ? "Salvataggio…" : "Cambia PIN"}
      </button>
    </form>
  );
}
