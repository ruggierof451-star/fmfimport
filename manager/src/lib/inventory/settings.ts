import { prisma } from "@/lib/prisma";

/** Costi standard usati per stimare il guadagno finché non arrivano i dati reali del canale. Vuoto = non stimato ("da verificare"). */
export interface CostSettings {
  feePct: Record<"TIKTOK" | "SITE", number | null>; // % sul prezzo incassato
  feeFixedCents: Record<"TIKTOK" | "SITE", number | null>; // quota fissa per ordine
  shippingCents: Record<"TIKTOK" | "SITE", number | null>; // spedizione a nostro carico per ordine
  packagingCents: number | null; // imballo per ordine
}
const CH = ["TIKTOK", "SITE"] as const;
export const SETTING_KEYS = [...CH.flatMap((c) => [`feePct_${c}`, `feeFixed_${c}`, `shipping_${c}`]), "packaging"];

export async function loadSettings(db: Pick<typeof prisma, "managerSetting"> = prisma): Promise<CostSettings> {
  const rows = await db.managerSetting.findMany();
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const num = (k: string) => { const v = m.get(k); if (v == null || v.trim() === "") return null; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
  const rec = (pre: string) => ({ TIKTOK: num(`${pre}_TIKTOK`), SITE: num(`${pre}_SITE`) });
  return { feePct: rec("feePct"), feeFixedCents: rec("feeFixed"), shippingCents: rec("shipping"), packagingCents: num("packaging") };
}

export async function saveSettings(values: Record<string, string>) {
  for (const k of SETTING_KEYS) {
    if (!(k in values)) continue;
    const v = values[k].trim();
    if (v !== "" && !(Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= (k.startsWith("feePct") ? 100 : 100_000_000))) throw new Error(`Valore non valido per ${k}`);
    await prisma.managerSetting.upsert({ where: { key: k }, create: { key: k, value: v }, update: { value: v } });
  }
}

/** Stima dei costi di una riga: commissioni % + quota fissa, spedizione e imballo standard. Null dove non c'è impostazione. */
export function estimateCosts(s: CostSettings, channel: string, revenueCents: number | null) {
  const ch = channel === "TIKTOK" || channel === "SITE" ? channel : null;
  if (!ch) return null;
  const pct = s.feePct[ch], fixed = s.feeFixedCents[ch];
  const fees = revenueCents != null && (pct != null || fixed != null) ? Math.round((revenueCents * (pct ?? 0)) / 100) + (fixed ?? 0) : null;
  const shipping = s.shippingCents[ch];
  return { fees, shipping, packaging: s.packagingCents };
}
