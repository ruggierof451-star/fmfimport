"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveStaffAction } from "@/lib/inventory/user-actions";

export function StaffForm() {
  const [v, setV] = useState({ email: "", name: "", role: "OPERATOR" as "ADMIN" | "OPERATOR" | "VIEWER", password: "", active: true });
  const [m, setM] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form className="admin-card" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveStaffAction(v); setM({ ok: r.ok, text: r.ok ? (r.message ?? "Fatto") : r.error }); if (r.ok) { setV({ ...v, password: "" }); router.refresh(); } }); }}>
      <h2 style={{ fontSize: 16 }}>Crea o modifica un account</h2>
      <label className="inv-field">Email<input type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></label>
      <label className="inv-field">Nome<input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
      <label className="inv-field">Ruolo<select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value as typeof v.role })}><option value="ADMIN">Amministratore</option><option value="OPERATOR">Operatore</option><option value="VIEWER">Sola lettura</option></select></label>
      <label className="inv-field">Password (min 10 caratteri; vuota = non cambiare)<input type="password" autoComplete="new-password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} /></label>
      <label style={{ fontSize: 14 }}><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> Account attivo</label>
      {m && <div className={`inv-msg ${m.ok ? "ok" : "err"}`}>{m.text}</div>}
      <button className="inv-big" style={{ marginTop: 10 }} disabled={pending}>Salva</button>
    </form>
  );
}
