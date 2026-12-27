import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { loadSettings } from "@/lib/inventory/settings";
import { SettingsForm } from "@/components/inv/settings-form";

export const dynamic = "force-dynamic";

const eur = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
const pct = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

export default async function ImpostazioniPage() {
  if (!(await requirePerm("costs"))) redirect("/");
  const s = await loadSettings();
  const initial = {
    feePct_TIKTOK: pct(s.feePct.TIKTOK), feeFixed_TIKTOK: eur(s.feeFixedCents.TIKTOK), shipping_TIKTOK: eur(s.shippingCents.TIKTOK),
    feePct_SITE: pct(s.feePct.SITE), feeFixed_SITE: eur(s.feeFixedCents.SITE), shipping_SITE: eur(s.shippingCents.SITE), packaging: eur(s.packagingCents),
  };
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <h1>Costi standard</h1>
      <div className="admin-card">
        <p style={{ marginTop: 0 }}>Ogni vendita calcola da sola commissioni, spedizione e imballo usando questi valori. Sono una <b>stima</b>: compare l&apos;etichetta «stima» finché non confermi i dati reali dalla vendita («Correggi prezzo e costi») o finché non arrivano dal canale. Un campo vuoto significa «non stimare».</p>
        <SettingsForm initial={initial} />
      </div>
    </div>
  );
}
