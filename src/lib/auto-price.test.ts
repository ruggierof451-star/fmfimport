import { describe, expect, it } from "vitest";
import { autoPriceCents } from "./pricing";

describe("autoPriceCents", () => {
  it("regime ordinario: costo 100 € → resta il 20% netto dopo IVA e Stripe", () => {
    const r = autoPriceCents(10000, "ORDINARY");
    expect(r.priceCents).toBe(14944);
    // prezzo − IVA (22/122) − Stripe (1,5% + 0,25) ≥ costo × 1,2
    const net = r.priceCents * (100 / 122) - (r.priceCents * 0.015 + 25);
    expect(net).toBeGreaterThanOrEqual(12000);
    expect(net).toBeLessThan(12001.5);
  });

  it("regime del margine: IVA solo sul margine, prezzo più basso", () => {
    const r = autoPriceCents(10000, "MARGIN");
    expect(r.priceCents).toBe(12703);
    const net = r.priceCents - ((r.priceCents - 10000) * 22) / 122 - (r.priceCents * 0.015 + 25);
    expect(net).toBeGreaterThanOrEqual(12000);
    expect(net).toBeLessThan(12001.5);
  });

  it("costo registrato IVA compresa nel regime ordinario: usa il netto", () => {
    expect(autoPriceCents(12200, "ORDINARY", { costIncludesVat: true }).priceCents).toBe(14944);
  });

  it("margine netto riportato ≥ 20% del costo", () => {
    for (const cost of [99, 1234, 5000, 31990, 250000]) {
      for (const regime of ["ORDINARY", "MARGIN"] as const) {
        const r = autoPriceCents(cost, regime);
        expect(r.marginCents).toBeGreaterThanOrEqual(Math.floor(cost * 0.2) - 1);
      }
    }
  });
});
