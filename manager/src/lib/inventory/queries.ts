import { Prisma } from "@/generated/prisma";
import { tbl } from "@/lib/db-schema";
import { prisma } from "@/lib/prisma";
import { lotRemainingCost } from "@/lib/inventory/money";

/** Valore residuo al costo per SKU (solo lotti con costo noto), in centesimi. */
export async function stockValueBySku(): Promise<Map<string, number>> {
  const lots = await prisma.invLot.findMany({ where: { totalCostCents: { not: null } }, select: { skuId: true, receivedQty: true, consumedQty: true, totalCostCents: true } });
  const m = new Map<string, number>();
  for (const l of lots) {
    if (l.consumedQty >= l.receivedQty) continue;
    m.set(l.skuId, (m.get(l.skuId) ?? 0) + lotRemainingCost(l.totalCostCents!, l.receivedQty, l.consumedQty));
  }
  return m;
}

export function qrOrigin(): string {
  return (process.env.INV_QR_ORIGIN || process.env.SITE_URL || "https://www.fmfcards.com").replace(/\/$/, "");
}
export function qrUrl(token: string): string {
  return `${qrOrigin()}/q/${token}`;
}

/** Estrae il token FMF da un link /q/<id> o da un testo qualsiasi (ricerca per codice, certificato). */
export function parseScanned(text: string): { token?: string; raw: string } {
  const raw = text.trim();
  const m = raw.match(/\/q\/([A-Za-z0-9_-]{16,})(?:[/?#]|$)/);
  if (m) return { token: m[1], raw };
  if (/^[A-Za-z0-9_-]{22}$/.test(raw)) return { token: raw, raw };
  return { raw };
}

export interface SkuSummary {
  id: string;
  code: string;
  name: string;
  kind: string;
  game: string;
  language: string | null;
  format: string | null;
  setName: string | null;
  qrToken: string;
  onHand: number;
  reserved: number;
  blocked: number;
  available: number;
  lowStockAt: number;
  locations: { id: string; code: string; name: string; qty: number }[];
  openReservations: { id: string; channel: string; orderRef: string; lineRef: string; open: number }[];
  composition: { childId: string; childName: string; childCode: string; units: number } | null;
}

export async function getSkuSummary(where: { id?: string; qrToken?: string; code?: string }): Promise<SkuSummary | null> {
  const s = await prisma.invSku.findFirst({
    where,
    include: {
      balance: true,
      stocks: { where: { qty: { gt: 0 } }, include: { location: true } },
      reservations: { where: { status: "OPEN" }, orderBy: { createdAt: "asc" } },
      parentOf: { where: { active: true }, include: { child: true }, take: 1 },
    },
  });
  if (!s) return null;
  const b = s.balance ?? { onHand: 0, reserved: 0, blocked: 0 };
  const comp = s.parentOf[0];
  return {
    id: s.id, code: s.code, name: s.name, kind: s.kind, game: s.game, language: s.language, format: s.format, setName: s.setName, qrToken: s.qrToken,
    onHand: b.onHand, reserved: b.reserved, blocked: b.blocked, available: b.onHand - b.reserved - b.blocked, lowStockAt: s.lowStockAt,
    locations: s.stocks.map((x) => ({ id: x.locationId, code: x.location.code, name: x.location.name, qty: x.qty })),
    openReservations: s.reservations.map((r) => ({ id: r.id, channel: r.channel, orderRef: r.orderRef, lineRef: r.lineRef, open: r.qty - r.qtyFulfilled - r.qtyReleased })).filter((r) => r.open > 0),
    composition: comp ? { childId: comp.childSkuId, childName: comp.child.name, childCode: comp.child.code, units: comp.unitsPerParent } : null,
  };
}

const CERT_HOSTS: Record<string, string> = { "graad.eu": "GRAAD", "www.graad.eu": "GRAAD", "psacard.com": "PSA", "www.psacard.com": "PSA" };
const allowedCertHosts = () => ({ ...CERT_HOSTS, ...Object.fromEntries((process.env.ALLOWED_CERT_HOSTS ?? "").split(",").filter(Boolean).map((h) => [h.trim().toLowerCase(), h.trim().toUpperCase()])) });

/**
 * QR di certificati di grading: si legge il TESTO (nessuna navigazione, nessun servizio di importazione inventato) e si accettano solo
 * i domini previsti. Il numero certificato è l'ultimo segmento numerico dell'indirizzo; se il formato non coincide con nessuna carta
 * si chiede l'associazione manuale una volta (SkuAlias). Zeri iniziali conservati (resta testo).
 */
export function parseCert(text: string): { company: string; cert: string } | null {
  let u: URL;
  try { u = new URL(text.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const company = allowedCertHosts()[u.hostname.toLowerCase()];
  if (!company) return null;
  const q = u.searchParams.get("cert") ?? u.searchParams.get("id") ?? u.searchParams.get("certNumber");
  const seg = [...u.pathname.split("/").filter(Boolean)].reverse().find((x) => /^\d{4,}$/.test(x));
  const cert = q && /^\d{4,}$/.test(q) ? q : seg;
  return cert ? { company, cert } : null;
}

/** Ricerca per token, alias, certificato o testo libero nel nome. */
export async function findSkus(text: string, limit = 12): Promise<SkuSummary[]> {
  const alias = await prisma.skuAlias.findUnique({ where: { text: text.trim() } });
  if (alias) { const one = await getSkuSummary({ id: alias.skuId }); if (one) return [one]; }
  const cert = parseCert(text);
  if (cert) {
    const hit = await prisma.invSku.findFirst({ where: { gradingCompany: cert.company, certNumber: cert.cert }, select: { id: true } });
    const one = hit ? await getSkuSummary({ id: hit.id }) : null;
    return one ? [one] : [];
  }
  if (/^https?:\/\//i.test(text.trim()) && !/\/q\/[A-Za-z0-9_-]{16,}/.test(text)) return []; // URL di dominio non previsto: mai interpretato né aperto
  const { token, raw } = parseScanned(text);
  if (token) {
    const one = await getSkuSummary({ qrToken: token });
    if (one) return [one];
  }
  if (!raw) return [];
  const rows = await prisma.invSku.findMany({
    where: { active: true, OR: [{ code: { contains: raw, mode: "insensitive" } }, { name: { contains: raw, mode: "insensitive" } }, { certNumber: raw }, { setName: { contains: raw, mode: "insensitive" } }] },
    orderBy: { name: "asc" },
    take: limit,
    select: { id: true },
  });
  const out: SkuSummary[] = [];
  for (const r of rows) {
    const s = await getSkuSummary({ id: r.id });
    if (s) out.push(s);
  }
  return out;
}

/** Revisione globale: cambia a ogni scrittura (movimenti, eccezioni, coda canali). Usata dal polling "live". */
export async function currentRevision(): Promise<string> {
  // una sola andata al database (prima erano tre)
  const [r] = await prisma.$queryRaw<{ seq: number | null; ex: bigint; ob: bigint; done: Date | null }[]>(Prisma.sql`SELECT
    (SELECT max("seq") FROM ${tbl("InvMovement")}) AS seq,
    (SELECT count(*) FROM ${tbl("InvException")}) AS ex,
    (SELECT count(*) FROM ${tbl("InvOutbox")}) AS ob,
    (SELECT max("doneAt") FROM ${tbl("InvOutbox")}) AS done`);
  return `${r?.seq ?? 0}.${r?.ex ?? 0}.${r?.ob ?? 0}.${r?.done?.getTime() ?? 0}`;
}

/**
 * Risolve UN articolo da qualunque forma di identificazione (QR/URL dell'etichetta, token, ID interno, codice, certificato, alias).
 * Usato da aste, LIVE e associazioni: lo stesso QR valido ovunque. Se il testo è ambiguo non indovina: errore chiaro.
 */
export async function resolveSkuId(text: string): Promise<{ id: string; name: string }> {
  const t = text.trim();
  if (!t) throw new Error("Inserisci o scansiona un articolo.");
  const byId = /^c[a-z0-9]{20,}$/.test(t) ? await prisma.invSku.findUnique({ where: { id: t }, select: { id: true, name: true } }) : null;
  if (byId) return byId;
  const found = await findSkus(t, 3);
  if (found.length === 1) return { id: found[0].id, name: found[0].name };
  if (found.length === 0) throw new Error("Articolo non riconosciuto: scansiona il QR dell'etichetta o usa il codice.");
  throw new Error(`Più articoli corrispondono (${found.map((f) => f.code).join(", ")}): usa il QR o il codice esatto.`);
}
