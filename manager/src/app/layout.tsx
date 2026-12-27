import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { InvTabs, LiveSync } from "@/components/inv/inv-chrome";
import { COOKIE } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = { title: "FMF Manager", robots: { index: false, follow: false }, manifest: "/manifest.webmanifest" };
export const viewport: Viewport = { themeColor: "#000000", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const logged = !!(await cookies()).get(COOKIE)?.value;
  return (
    <html lang="it">
      <body>
        <header className="mgr-top"><b>FMF <span>Manager</span></b></header>
        <main className="mgr-main inv">
          {logged && (<><InvTabs /><LiveSync /></>)}
          {children}
        </main>
      </body>
    </html>
  );
}
