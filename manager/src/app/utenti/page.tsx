import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { StaffForm } from "@/components/inv/staff-form";

export const dynamic = "force-dynamic";

export default async function UtentiPage() {
  if (!(await requirePerm("users"))) redirect("/");
  const users = await prisma.staffUser.findMany({ orderBy: { email: "asc" }, select: { email: true, name: true, role: true, active: true, createdAt: true } });
  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 720 }}>
      <div className="admin-card">
        <h2 style={{ fontSize: 16 }}>Account del team</h2>
        <table className="admin"><thead><tr><th>Email</th><th>Nome</th><th>Ruolo</th><th>Stato</th></tr></thead>
          <tbody>{users.map((u) => <tr key={u.email}><td>{u.email}</td><td>{u.name ?? "—"}</td><td>{u.role === "ADMIN" ? "Amministratore" : u.role === "OPERATOR" ? "Operatore" : "Sola lettura"}</td><td>{u.active ? "attivo" : "disattivato"}</td></tr>)}
            {!users.length && <tr><td colSpan={4} className="muted">Nessun account personale: si accede con gli admin del sito (se abilitato).</td></tr>}</tbody></table>
      </div>
      <StaffForm />
    </div>
  );
}
