import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { requireAdmin } from "@/lib/auth";
import { AdminNav } from "@/components/admin-nav";
import { LogoutButton } from "@/components/logout-button";
import { ADMIN_UNLOCK_COOKIE, verifyAdminUnlockToken } from "@/lib/admin-unlock-token";

// Pannello admin: mai indicizzato (oltre al Disallow in robots.txt).
export const metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  if (!admin) redirect("/account");

  // Secondo fattore (oltre al proxy, per sicurezza): serve lo sblocco col PIN.
  const unlockToken = (await cookies()).get(ADMIN_UNLOCK_COOKIE)?.value;
  if (!unlockToken || (await verifyAdminUnlockToken(unlockToken)) !== admin.id) redirect("/admin-sblocca");

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link href="/" className="admin-brand" aria-label="FMF Cards Admin">
          <Logo white className="admin-logo" />
          <span style={{ color: "var(--gold)", fontSize: 12, letterSpacing: ".18em", display: "block", marginTop: 4 }}>ADMIN</span>
        </Link>
        <Link href="/" className="admin-back">
          ← Torna al sito
        </Link>
        <AdminNav />
        <div className="admin-foot">
          <div className="admin-foot-email">{admin.email}</div>
          <LogoutButton className="admin-logout" redirectTo="/" />
        </div>
      </aside>
      <div className="admin-main">{children}</div>
    </div>
  );
}
