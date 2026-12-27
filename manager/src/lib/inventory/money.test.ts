import { describe, it, expect } from "vitest";
import { cumulativeCost, lotShareCost, lotRemainingCost, parseEurToCents, margin, formatEur } from "@/lib/inventory/money";

describe("costi esatti", () => {
  it("le 36 quote di 380 € sommano esattamente 38000 cent; una busta ≈ 10,56 €", () => {
    let sum = 0;
    for (let i = 0; i < 36; i++) sum += lotShareCost(38000, 36, i, 1);
    expect(sum).toBe(38000);
    expect(lotShareCost(38000, 36, 0, 1)).toBe(1055);
    expect(cumulativeCost(38000, 36, 36)).toBe(38000);
    expect(lotRemainingCost(38000, 36, 10) + cumulativeCost(38000, 36, 10)).toBe(38000);
  });
  it("parse e formato italiani", () => {
    expect(parseEurToCents("1.234,56")).toBe(123456);
    expect(parseEurToCents("12,5")).toBe(1250);
    expect(parseEurToCents("abc")).toBeNull();
    expect(formatEur(null)).toBe("da completare");
  });
  it("margine del box: 594 − 53,46 − 20 − 380 = 140,54 €; non calcolabile senza ricavo/costo", () => {
    expect(margin(59400, 5346 + 2000 + 38000).marginCents).toBe(14054);
    expect(margin(59400, 5346 + 2000 + 38000).pct).toBeCloseTo(23.66, 1);
    expect(margin(0, 100).pct).toBeNull();
    expect(margin(null, 100).marginCents).toBeNull();
    expect(margin(100, null).marginCents).toBeNull();
  });
  it("collaudo GRAAD: 97 − 60 − 8,73 − 2 = 26,27 €", () => {
    expect(margin(9700, 6000 + 873 + 200).marginCents).toBe(2627);
  });
});
