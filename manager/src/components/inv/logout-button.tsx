"use client";
import { logoutAction } from "@/lib/inventory/auth-actions";

export function LogoutButton() {
  return <button onClick={async () => { await logoutAction(); window.location.href = "/login"; }} className="btn btn-line btn-sm" style={{ marginLeft: 8, height: 30 }}>Esci</button>;
}
