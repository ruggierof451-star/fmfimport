"use client";
import { logoutAction } from "@/lib/inventory/auth-actions";

export function LogoutButton() {
  return <button onClick={async () => { await logoutAction(); window.location.href = "/login"; }} style={{ marginLeft: 10, background: "none", border: "1px solid #666", color: "#fff", borderRadius: 8, padding: "3px 10px", cursor: "pointer" }}>Esci</button>;
}
