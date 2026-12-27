import { cookies, headers } from "next/headers";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { can, type Perm, type Role } from "@/lib/permissions";

/**
 * Accesso al gestionale. Account personali nella tabella manager."StaffUser" (ruoli ADMIN/OPERATOR/VIEWER). Facoltativo
 * (MANAGER_AUTH_SOURCE=both): anche gli ADMIN del sito, in sola lettura di public."User". La sessione è propria (cookie `fmf_mgr`, segreto MANAGER_AUTH_SECRET,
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

export interface Session { userId: string; email: string; src: "staff" | "site" }

export async function verifyToken(token: string): Promise<Session | null> {
  try {
    const { payload } = await jwtVerify(token, key());
    return typeof payload.userId === "string" && typeof payload.email === "string" ? { userId: payload.userId, email: payload.email, src: payload.src === "site" ? "site" : "staff" } : null;
  } catch { return null; }
}

type SiteUser = { id: string; email: string; passwordHash: string; role: string };

const siteAllowed = () => ["site", "both"].includes(process.env.MANAGER_AUTH_SOURCE ?? "local");

async function siteUserByEmail(email: string): Promise<SiteUser | null> {
  if (!siteAllowed()) return null;
  try {
    const rows = await prisma.$queryRaw<SiteUser[]>`SELECT "id","email","passwordHash","role"::text AS "role" FROM public."User" WHERE lower("email") = ${email.toLowerCase()} LIMIT 1`;
    return rows[0] ?? null;
  } catch { return null; } // ambiente di prova isolato: la tabella del sito non esiste
}

export async function login(email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const e = email.trim().toLowerCase();
  const since = new Date(Date.now() - WINDOW_MIN * 60_000);
  if ((await prisma.loginAttempt.count({ where: { email: e, createdAt: { gte: since } } })) >= MAX_FAILS) return { ok: false, error: "Troppi tentativi: riprova fra qualche minuto." };
  let who: { id: string; email: string; src: "staff" | "site" } | null = null;
  const staff = await prisma.staffUser.findUnique({ where: { email: e } });
  if (staff?.active && (await bcrypt.compare(password, staff.passwordHash))) who = { id: staff.id, email: staff.email, src: "staff" };
  if (!who) {
    const u = await siteUserByEmail(e);
    if (u && u.role === "ADMIN" && (await bcrypt.compare(password, u.passwordHash))) who = { id: u.id, email: u.email, src: "site" };
  }
  if (!who) {
    await prisma.loginAttempt.create({ data: { email: e } });
    return { ok: false, error: "Credenziali non valide o account non abilitato." };
  }
  const token = await new SignJWT({ userId: who.id, email: who.email, src: who.src }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${TTL}s`).sign(key());
  const secure = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure, sameSite: "strict", path: "/", maxAge: TTL });
  return { ok: true };
}

export async function logout() { (await cookies()).delete(COOKIE); }

export interface CurrentUser { id: string; email: string; role: Role }

/** Utente della sessione con ruolo RILETTO dal database a ogni richiesta (un account disattivato perde l'accesso subito). */
/** Una sola lettura per richiesta: layout, pagina e azioni condividono lo stesso risultato. */
export const currentUser = cache(async function currentUser(): Promise<CurrentUser | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  const s = t ? await verifyToken(t) : null;
  if (!s) return null;
  if (s.src === "staff") {
    const u = await prisma.staffUser.findUnique({ where: { id: s.userId } });
    return u?.active ? { id: u.id, email: u.email, role: u.role } : null;
  }
  if (!siteAllowed()) return null;
  try {
    const rows = await prisma.$queryRaw<{ role: string }[]>`SELECT "role"::text AS "role" FROM public."User" WHERE "id" = ${s.userId} LIMIT 1`;
    return rows[0]?.role === "ADMIN" ? { id: s.userId, email: s.email, role: "ADMIN" } : null;
  } catch { return null; }
});

/** Utente con il permesso richiesto, altrimenti null. */
export async function requirePerm(perm: Perm): Promise<CurrentUser | null> {
  const u = await currentUser();
  return u && can(u.role, perm) ? u : null;
}
