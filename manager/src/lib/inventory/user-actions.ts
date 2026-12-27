"use server";
import bcrypt from "bcryptjs";
import { requirePerm } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ActionResult } from "@/lib/inventory/actions";

export async function saveStaffAction(input: { email: string; name?: string; role: "ADMIN" | "OPERATOR" | "VIEWER"; password?: string; active?: boolean }): Promise<ActionResult> {
  const me = await requirePerm("users");
  if (!me) return { ok: false, error: "Non hai i permessi." };
  const email = input.email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "Email non valida." };
  const existing = await prisma.staffUser.findUnique({ where: { email } });
  if (!existing && (!input.password || input.password.length < 10)) return { ok: false, error: "Password di almeno 10 caratteri." };
  if (input.password && input.password.length < 10) return { ok: false, error: "Password di almeno 10 caratteri." };
  if (existing && email === me.email && (input.active === false || input.role !== "ADMIN")) return { ok: false, error: "Non puoi togliere i permessi a te stesso." };
  const data = { name: input.name?.trim() || null, role: input.role, active: input.active ?? true, ...(input.password ? { passwordHash: await bcrypt.hash(input.password, 12) } : {}) };
  if (existing) await prisma.staffUser.update({ where: { email }, data });
  else await prisma.staffUser.create({ data: { email, ...data, passwordHash: await bcrypt.hash(input.password!, 12) } });
  return { ok: true, message: "Account salvato." };
}
