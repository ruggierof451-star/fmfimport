"use client";

import { autoPriceCents, type VatRegimeValue } from "@/lib/pricing";

const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";

/**
 * Prezzo automatico nella scheda prodotto (admin): con un costo inserito il prezzo di
 * vendita non si scrive a mano, si calcola da costo + 20% netto + Stripe, IVA inclusa
 * secondo il regime scelto. Mostra anche come si compone.
 */
export function AdminAutoPrice({
  costCents,
  regime,
  vatRateBps,
  costIncludesVat,
}: {
  costCents: number;
  regime: VatRegimeValue;
  vatRateBps?: number;
  costIncludesVat?: boolean;
}) {
  const r = autoPriceCents(costCents, regime, { vatRateBps, costIncludesVat });
  return (
    <div className="fl">
      Prezzo di vendita (IVA inclusa) — calcolato in automatico dal costo
      <div className="in" style={{ fontWeight: 700, fontSize: 18, display: "flex", alignItems: "center" }}>
        {eur(r.priceCents)}
      </div>
      <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>
        Costo {eur(r.costCents)} + margine netto {eur(r.marginCents)} + Stripe {eur(r.stripeFeeCents)} + IVA{" "}
        {regime === "MARGIN" ? "sul margine" : "22%"} {eur(r.vatCents)}. Per cambiarlo modifica il costo o il regime IVA.
      </span>
    </div>
  );
}

export function AdminVatRegimeSelect({ value, onChange }: { value: VatRegimeValue; onChange: (v: VatRegimeValue) => void }) {
  return (
    <label className="fl">
      Regime IVA
      <select className="in" value={value} onChange={(e) => onChange(e.target.value as VatRegimeValue)}>
        <option value="ORDINARY">Regime IVA ordinario (22% sul prezzo)</option>
        <option value="MARGIN">Regime IVA sul margine (22% solo sul guadagno)</option>
      </select>
    </label>
  );
}
