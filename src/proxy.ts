import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifySessionToken, COOKIE_NAME } from "@/lib/auth";
import { ADMIN_UNLOCK_COOKIE, verifyAdminUnlockToken, signAdminUnlock } from "@/lib/admin-unlock-token";

/**
 * SEO: un solo dominio pubblico indicizzabile, https://www.fmfcards.com.
 *
 * - Il dominio tecnico di produzione (fmfimport.vercel.app) e il dominio senza "www"
 *   vengono reindirizzati in modo permanente (308) allo stesso percorso su
 *   www.fmfcards.com, così Google vede un solo URL per ogni pagina.
 * - Le chiamate /api NON vengono reindirizzate: webhook di Stripe e richieste già in
 *   corso devono continuare a funzionare su qualunque host (un redirect le romperebbe).
 * - Gli altri host *.vercel.app (anteprime dei rami, URL dei singoli deployment) restano
 *   utilizzabili per i test ma ricevono X-Robots-Tag: noindex, così non finiscono mai
 *   nei risultati di ricerca.
 *
 * Valori ripetuti qui di proposito (invece di importarli da src/lib/site.ts): il proxy
 * gira separato dal resto dell'app e deve restare autonomo.
 *
 * Secondo cancello per l'area admin: da Next.js 16 il proxy gira di default su runtime
 * Node.js (non più solo Edge), quindi può rifare qui lo stesso controllo "vero" che fa
 * requireAdmin() — rilettura del ruolo dal database, non fidarsi del solo cookie — PRIMA
 * ancora che qualunque pagina o route sotto /admin o /api/admin venga eseguita. Non
 * sostituisce requireAdmin(): quello resta nelle pagine/azioni come prima; questo è un
 * livello in più, così nessuna rotta admin può restare scoperta per una dimenticanza.
 */
const CANONICAL_HOST = "www.fmfcards.com";
const REDIRECT_HOSTS = new Set(["fmfimport.vercel.app", "fmfcards.com"]);

/** userId se la richiesta ha una sessione di un admin tuttora valido (ruolo riletto dal DB), altrimenti null. */
async function authorizedAdminUserId(request: NextRequest): Promise<string | null> {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session || session.role !== "ADMIN") return null;
  // Rilegge il ruolo dal database: un cookie valido ma di un account nel frattempo
  // revocato da admin non deve bastare (la sessione dura fino a 30 giorni).
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { role: true } });
  return user?.role === "ADMIN" ? session.userId : null;
}

export async function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  const { pathname, search } = request.nextUrl;

  // Area protetta: tutto sotto /admin e /api/admin. La pagina del PIN sta a /admin-sblocca
  // (fuori da questo prefisso) così non entra nel cancello e non si crea un loop.
  if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/api/admin/")) {
    const isApi = pathname.startsWith("/api/admin/");
    const adminUserId = await authorizedAdminUserId(request);
    if (!adminUserId) {
      return isApi
        ? NextResponse.json({ error: "Non autorizzato." }, { status: 401 })
        : NextResponse.redirect(new URL("/account", request.url));
    }
    // Secondo fattore: serve lo sblocco col PIN (cookie firmato, legato a questo admin).
    const unlockToken = request.cookies.get(ADMIN_UNLOCK_COOKIE)?.value;
    const unlockedUserId = unlockToken ? await verifyAdminUnlockToken(unlockToken) : null;
    if (unlockedUserId !== adminUserId) {
      return isApi
        ? NextResponse.json({ error: "Area admin bloccata: inserisci il PIN." }, { status: 401 })
        : NextResponse.redirect(new URL("/admin-sblocca", request.url));
    }
    // Sblocco valido: lo rinnovo (finestra "scorrevole") così non scade mentre si usa il
    // pannello, ma scade comunque dopo qualche minuto di inattività o chiudendo il browser.
    const res = NextResponse.next();
    res.cookies.set(ADMIN_UNLOCK_COOKIE, await signAdminUnlock(adminUserId), {
      httpOnly: true,
      secure: request.headers.get("x-forwarded-proto") === "https",
      sameSite: "strict",
      path: "/",
    });
    return res;
  }

  if (REDIRECT_HOSTS.has(host) && !pathname.startsWith("/api")) {
    return NextResponse.redirect(`https://${CANONICAL_HOST}${pathname}${search}`, 308);
  }

  if (host !== CANONICAL_HOST && host.endsWith(".vercel.app")) {
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  return NextResponse.next();
}

export const config = {
  // Tutto tranne gli asset statici e le immagini ottimizzate di Next.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
