import { describe, expect, it } from "vitest";
import { lowStockQty, lowStockText } from "./stock";

describe("lowStockQty", () => {
  it("mostra l'avviso solo da 1 a 4 pezzi", () => {
    expect(lowStockQty(1)).toBe(1);
    expect(lowStockQty(4)).toBe(4);
    expect(lowStockQty(5)).toBeNull();
    expect(lowStockQty(0)).toBeNull();
    expect(lowStockQty(null)).toBeNull();
  });
  it("niente avviso sui preordini", () => {
    expect(lowStockQty(2, true)).toBeNull();
  });
  it("testo al singolare e al plurale", () => {
    expect(lowStockText(1)).toBe("Solo 1 rimasto");
    expect(lowStockText(3)).toBe("Solo 3 rimasti");
  });
});
