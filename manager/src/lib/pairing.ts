import { createHash, randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * Abbinamento telefono → postazione PC. Il QR temporaneo contiene SOLO un codice monouso (nessun dato sensibile),
 * scade in 3 minuti, si consuma al primo uso e si può revocare subito. Entrambi i lati devono essere autenticati.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // niente 0/O/1/I
export const PAIRING_TTL_MS = 3 * 60_000;
const hash = (c: string) => createHash("sha256").update(c.toUpperCase()).digest("hex");
const newCode = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export async function openStation(stationUser: string, now = new Date()) {
  // una sola postazione aperta per utente: le precedenti si chiudono
  await prisma.pairingSession.updateMany({ where: { stationUser, status: { in: ["PENDING", "PAIRED"] } }, data: { status: "REVOKED" } });
  const code = newCode();
  const s = await prisma.pairingSession.create({ data: { codeHash: hash(code), stationUser, expiresAt: new Date(now.getTime() + PAIRING_TTL_MS) } });
  return { id: s.id, code, expiresAt: s.expiresAt };
}

/** Il telefono conferma il codice: riesce una sola volta e solo prima della scadenza. */
export async function confirmPairing(code: string, phoneUser: string, now = new Date()): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const s = await prisma.pairingSession.findUnique({ where: { codeHash: hash(code.trim()) } });
  if (!s) return { ok: false, error: "Codice non valido." };
  const claimed = await prisma.pairingSession.updateMany({ where: { id: s.id, status: "PENDING", expiresAt: { gt: now } }, data: { status: "PAIRED", phoneUser, pairedAt: now } });
  if (claimed.count === 0) return { ok: false, error: s.status === "PENDING" ? "Codice scaduto: genera un nuovo QR sul PC." : "Codice già usato o revocato." };
  return { ok: true, id: s.id };
}

export const revokePairing = (id: string) => prisma.pairingSession.updateMany({ where: { id, status: { in: ["PENDING", "PAIRED"] } }, data: { status: "REVOKED" } });

/** Il PC cambia ordine/contesto: ogni scansione precedente ancora non consegnata diventa obsoleta. */
export async function setContext(id: string, stationUser: string, contextRef: string | null) {
  const r = await prisma.pairingSession.updateMany({ where: { id, stationUser, status: "PAIRED" }, data: { contextRef, contextVersion: { increment: 1 } } });
  if (r.count === 0) return null;
  await prisma.pairedScan.updateMany({ where: { pairingId: id, status: "NEW" }, data: { status: "DISCARDED" } });
  return prisma.pairingSession.findUnique({ where: { id } });
}

export async function sendScan(id: string, phoneUser: string, skuId: string, contextVersion: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await prisma.pairingSession.findUnique({ where: { id } });
  if (!s || s.status !== "PAIRED" || s.phoneUser !== phoneUser) return { ok: false, error: "Abbinamento non attivo." };
  if (s.contextVersion !== contextVersion) return { ok: false, error: "L'ordine sul PC è cambiato: scansione scartata, riprova." };
  await prisma.pairedScan.create({ data: { pairingId: id, skuId, contextVersion } });
  return { ok: true };
}

/** Il PC ritira le scansioni valide per il contesto attuale; quelle rimaste indietro vengono scartate. */
export async function pullScans(id: string, stationUser: string) {
  const s = await prisma.pairingSession.findUnique({ where: { id } });
  if (!s || s.stationUser !== stationUser) return { status: "REVOKED", contextVersion: 0, contextRef: null as string | null, scans: [] as { id: string; skuId: string }[] };
  const mine = await prisma.pairedScan.findMany({ where: { pairingId: id, status: "NEW" }, orderBy: { createdAt: "asc" } });
  const valid = s.status === "PAIRED" ? mine.filter((x) => x.contextVersion === s.contextVersion) : [];
  const stale = mine.filter((x) => !valid.includes(x));
  if (stale.length) await prisma.pairedScan.updateMany({ where: { id: { in: stale.map((x) => x.id) } }, data: { status: "DISCARDED" } });
  if (valid.length) await prisma.pairedScan.updateMany({ where: { id: { in: valid.map((x) => x.id) } }, data: { status: "DELIVERED" } });
  return { status: s.status, contextVersion: s.contextVersion, contextRef: s.contextRef, scans: valid.map((x) => ({ id: x.id, skuId: x.skuId })) };
}
