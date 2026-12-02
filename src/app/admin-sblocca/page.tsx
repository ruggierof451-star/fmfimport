import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { isAdminPinSet } from "@/lib/admin-pin";
import { ADMIN_UNLOCK_COOKIE, verifyAdminUnlockToken } from "@/lib/admin-unlock-token";
import { AdminPinKeypad } from "@/components/admin-pin-keypad";
import { Logo } from "@/components/logo";

// Pagina di servizio: mai indicizzata.
export const metadata = { title: "Accesso admin", robots: { index: false, follow: false } };

export default async function AdminUnlockPage() {
  const admin = await requireAdmin();
  if (!admin) redirect("/account");

  // Se è già sbloccato (per questo admin), va dritto al pannello.
  const token = (await cookies()).get(ADMIN_UNLOCK_COOKIE)?.value;
  if (token && (await verifyAdminUnlockToken(token)) === admin.id) redirect("/admin");

  const pinSet = await isAdminPinSet();

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 28,
        padding: "32px 16px",
        background: "#0f0f0f",
      }}
    >
      <div style={{ filter: "invert(1)" }}>
        <Logo />
      </div>
      <div
        style={{
          background: "#fff",
          borderRadius: 16,
          padding: "28px 24px",
          width: "100%",
          maxWidth: 380,
          boxShadow: "0 20px 60px rgba(0,0,0,.4)",
        }}
      >
        {!pinSet ? (
          <p style={{ textAlign: "center", fontSize: 14, color: "var(--muted,#666)", marginTop: 0 }}>
            Primo accesso: scegli il PIN numerico che servirà d&apos;ora in poi per entrare nell&apos;area admin.
          </p>
        ) : null}
        <AdminPinKeypad mode={pinSet ? "unlock" : "setup"} />
      </div>
    </main>
  );
}
