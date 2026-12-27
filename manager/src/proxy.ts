import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, verifyToken } from "@/lib/auth";

/** Cancello: tutto richiede sessione tranne il login e le API con autenticazione propria (firma/bearer). */
const OPEN = [/^\/login$/, /^\/api\/salute$/, /^\/api\/v1\//, /^\/api\/cron-magazzino$/, /^\/_next\//, /^\/favicon\.ico$/];

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (OPEN.some((r) => r.test(pathname))) return NextResponse.next();
  const t = req.cookies.get(COOKIE)?.value;
  if (t && (await verifyToken(t))) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const url = new URL("/login", req.url);
  url.searchParams.set("next", pathname + search); // un QR aperto da fuori sessione riporta alla scheda dopo il login
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
