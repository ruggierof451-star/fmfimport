"use client";
import { useState, useTransition } from "react";
import { loginAction } from "@/lib/inventory/auth-actions";

export function LoginForm({ next }: { next: string }) {
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <form className="admin-card" style={{ maxWidth: 380, margin: "10vh auto" }} onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      start(async () => { const r = await loginAction(String(f.get("email")), String(f.get("password"))); if (r.ok) window.location.assign(next); else setErr(r.error); });
    }}>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}>FMF Manager</h1>
      <p className="muted" style={{ marginTop: 0 }}>Accesso riservato al team.</p>
      <label className="inv-field">Email<input name="email" type="email" autoComplete="username" required /></label>
      <label className="inv-field">Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {err && <div className="inv-msg err" role="alert">{err}</div>}
      <button className="inv-big" disabled={pending}>{pending ? "Accedo…" : "Accedi"}</button>
    </form>
  );
}
