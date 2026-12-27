import type { Metadata, Viewport } from "next";
import { InvTabs, LiveSync } from "@/components/inv/inv-chrome";
import { currentUser } from "@/lib/auth";
import { dbHealth } from "@/lib/db-health";
import { LogoutButton } from "@/components/inv/logout-button";
import "./globals.css";

export const metadata: Metadata = { title: "FMF Manager", robots: { index: false, follow: false }, manifest: "/manifest.webmanifest" };
export const viewport: Viewport = { themeColor: "#000000", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const health = user ? await dbHealth() : null;
  return (
    <html lang="it">
      <body>
        <header className="mgr-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b>FMF <span>Manager</span></b>{user && <span style={{ fontSize: 12, color: "#cfcfcf" }}>{user.email} · {user.role === "ADMIN" ? "Admin" : user.role === "OPERATOR" ? "Operatore" : "Sola lettura"} <LogoutButton /></span>}</header>
        <main className="mgr-main inv">
          {user && (<><InvTabs role={user.role} /><LiveSync /></>)}
          {health && !health.ok && <div role="alert" className="inv-msg err" style={{ margin: 12 }}><b>Database non pronto.</b> {health.problem} Le operazioni sono bloccate finché non si applicano le migrazioni (guida: docs/VERCEL-PROVA.md).</div>}
          {children}
        </main>
      </body>
    </html>
  );
}
