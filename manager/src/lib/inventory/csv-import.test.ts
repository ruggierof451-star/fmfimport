import { describe, it, expect } from "vitest";
import { parseStockCsv } from "@/lib/inventory/csv-import";

describe("import CSV giacenze", () => {
  it("accetta righe valide e segnala errori con il numero di riga", () => {
    const r = parseStockCsv("codice;nome;quantita;costo;tipo;gioco\nBOX-1;Box Astri Lucenti;3;380,00;BOX;POKEMON\nBUS-1;Busta;10;;PACK;POKEMON\nBOX-1;Duplicato;1;1;BOX;X\nZZ;;1\nOK-2;Carta;-2;1;SINGLE;X\nOK-3;Carta;1;abc;SINGLE;X\nOK-4;X;1;1;STRANO;X");
    expect(r.rows.map((x) => x.code)).toEqual(["BOX-1", "BUS-1"]);
    expect(r.rows[0].unitCostCents).toBe(38000);
    expect(r.rows[1].unitCostCents).toBeNull(); // costo da completare, non zero
    expect(r.errors.map((e) => e.line)).toEqual([4, 5, 6, 7, 8]);
  });
  it("rifiuta file senza colonne obbligatorie", () => {
    expect(parseStockCsv("a;b\n1;2").errors[0].message).toMatch(/colonne/);
  });
});
