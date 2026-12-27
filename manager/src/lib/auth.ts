import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

/**
 * Accesso al gestionale. Le credenziali sono quelle degli account ADMIN del sito (lettura sola di public."User":
 * il ruolo DB `fmf_manager` non può scrivere lì). La sessione è propria (cookie `fmf_mgr`, segreto MANAGER_AUTH_SECRET,
 * diverso da quello del sito): un cookie del sito non vale qui e viceversa. Ad ogni azione il ruolo si rilegge dal DB.
 */
export const COOKIE = "fmf_mgr";
const TTL = 60 * 60 * 12; // 12 ore: turni di lavoro, non 30 giorni
const MAX_FAILS = 5;
const WINDOW_MIN = 15;

function key() {
  const s = process.env.MANAGER_AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("MANAGER_AUTH_SECRET mancante o troppo corta (min 32 caratteri).");
  return new TextEncoder().encode(s);
}

export interface Session { userId: string; email: string }

export async function verifyToken(token: string): Promise<Session | null> {
  try {
    const { payload } = await jwtVerify(token, key());
    return typeof payload.userId === "string" && typeof payload.email === "string" ? { userId: payload.userId, email: payload.email } : null;
  } catch { return null; }
}

type SiteUser = { id: string; email: string; passwordHash: string; role: string };

async function siteUserByEmail(email: string): Promise<SiteUser | null> {
  const rows = await prisma.$queryRaw<SiteUser[]>`SELECT "id","email","passwordHash","role"::text AS "role" FROM public."User" WHERE lower("email") = ${email.toLowerCase()} LIMIT 1`;
  return rows[0] ?? null;
}

export async function login(email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const e = email.trim().toLowerCase();
  const since = new Date(Date.now() - WINDOW_MIN * 60_000);
  if ((await prisma.loginAttempt.count({ where: { email: e, createdAt: { gte: since } } })) >= MAX_FAILS) return { ok: false, error: "Troppi tentativi: riprova fra qualche minuto." };
  const u = await siteUserByEmail(e);
  const good = u && u.role === "ADMIN" && (await bcrypt.compare(password, u.passwordHash));
  if (!good) {
    await prisma.loginAttempt.create({ data: { email: e } });
    return { ok: false, error: "Credenziali non valide o account non abilitato." };
  }
  const token = await new SignJWT({ userId: u.id, email: u.email }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${TTL}s`).sign(key());
  const secure = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure, sameSite: "strict", path: "/", maxAge: TTL });
  return { ok: true };
}

export async function logout() { (await cookies()).delete(COOKIE); }

/** Sessione valida E utente ancora ADMIN nel DB del sito, altrimenti null. */
export async function requireAdmin(): Promise<{ id: string; email: string } | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  const s = t ? await verifyToken(t) : null;
  if (!s) return null;
  const rows = await prisma.$queryRaw<{ role: string }[]>`SELECT "role"::text AS "role" FROM public."User" WHERE "id" = ${s.userId} LIMIT 1`;
  return rows[0]?.role === "ADMIN" ? { id: s.userId, email: s.email } : null;
}
