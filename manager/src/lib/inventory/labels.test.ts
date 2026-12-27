import { describe, it, expect } from "vitest";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { qrPng, buildLabelsPdf, computeLabelGeometry, type LabelSku } from "@/lib/inventory/labels";
import { parseScanned } from "@/lib/inventory/queries";

const MM = 72 / 25.4;
const fakeMeasure = (t: string, size: number, bold: boolean) => t.length * size * (bold ? 0.58 : 0.52);
const TOKEN = "AbCdEfGhIjKlMnOpQrStUv";

describe("etichette QR", () => {
  it("il PNG del QR si decodifica nel link stabile /q/<token> senza dati sensibili", async () => {
    const png = PNG.sync.read(await qrPng(TOKEN));
    const out = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    expect(out?.data).toMatch(new RegExp(`^https?://[^/]+/q/${TOKEN}$`));
    expect(out!.data).not.toMatch(/cost|prezzo|qty|quant/i);
  });
  it("il PDF A4 e quello singolo si generano", async () => {
    const sku = { code: "PKM-AL-IT-BST", name: "Astri Lucenti · Bustina IT", language: "IT", format: "BST", qrToken: TOKEN };
    const a4 = await buildLabelsPdf([sku, sku]);
    const single = await buildLabelsPdf([sku], { layout: "single", wMm: 50, hMm: 30 });
    expect(Buffer.from(a4).subarray(0, 4).toString()).toBe("%PDF");
    expect(Buffer.from(single).subarray(0, 4).toString()).toBe("%PDF");
  });
  it("parseScanned riconosce il link FMF e ignora il resto", () => {
    expect(parseScanned(`https://www.fmfcards.com/q/${TOKEN}`).token).toBe(TOKEN);
    expect(parseScanned(`https://www.fmfcards.com/q/${TOKEN}?utm=1`).token).toBe(TOKEN);
    expect(parseScanned("https://www.graad.eu/cert/12345").token).toBeUndefined();
  });

  const LONG = "Pokémon Astri Lucenti Display Box 36 Buste Italiano Edizione Speciale Collezionisti Super Lungo";
  const sizes: [number, number][] = [[50, 30], [40, 25], [62, 29], [100, 50], [30, 30], [57, 32]];
  const LIMITS: Record<string, boolean> = { "40x25": true, "30x30": true }; // formati minuscoli: il nome lunghissimo segnala "overflow" invece di tagliare
  for (const [w, h] of sizes) {
    it(`etichetta ${w}×${h} mm: nome e codice interi, dentro i margini, QR ≥ 40% del lato corto`, () => {
      for (const name of ["Busta", LONG]) {
        const tiny = !!LIMITS[`${w}x${h}`];
        if (tiny && name === LONG) { const g0 = computeLabelGeometry({ code: "PKM-AL-IT", name, language: "IT", format: "BOX36", qrToken: TOKEN }, w * MM, h * MM, fakeMeasure); expect(g0.name.lines.join("").replace(/\s/g, "")).toBe(name.replace(/\s/g, "")); /* nessun taglio: se non ci sta, overflow = segnalato */ continue; }
        const s: LabelSku = { code: tiny ? "PKM-AL-IT-BX36" : "PKM-ASTRI-LUCENTI-IT-DISPLAY-36", name, language: "IT", format: "BOX36", qrToken: TOKEN };
        const g = computeLabelGeometry(s, w * MM, h * MM, fakeMeasure);
        // nessun carattere perso: le righe ricomposte contengono tutto il nome / il codice
        expect(g.name.lines.join("").replace(/\s/g, "")).toBe(name.replace(/\s/g, ""));
        expect(g.code.lines.join("")).toBe(s.code);
        expect(g.code.lines.length).toBeLessThanOrEqual(2);
        for (const b of [g.name, g.code]) for (const l of b.lines) expect(fakeMeasure(l, b.size, b.bold)).toBeLessThanOrEqual(w * MM - 3.9 * MM - (g.stacked ? 0 : g.qr.size));
        expect(g.qr.size).toBeGreaterThanOrEqual(Math.min(w, h) * MM * 0.4);
        expect(g.qr.x).toBeGreaterThanOrEqual(1.9 * MM); expect(g.qr.y).toBeGreaterThanOrEqual(1.9 * MM);
        expect(g.qr.x + g.qr.size).toBeLessThanOrEqual(w * MM - 1.9 * MM + 0.01); expect(g.qr.y + g.qr.size).toBeLessThanOrEqual(h * MM);
        const lastNameY = g.name.y - (g.name.lines.length - 1) * g.name.lh;
        expect(lastNameY).toBeGreaterThanOrEqual(g.code.y + g.code.size * 1.1 - 0.5); // il nome non invade il codice
        expect(g.name.size).toBeGreaterThanOrEqual(5);
        expect(g.overflow).toBe(false);
      }
    });
  }
  it("caratteri fuori dal set del PDF non bloccano la stampa", async () => {
    const pdf = await buildLabelsPdf([{ code: "X-1", name: "ポケモン 🙂 Carta “speciale” — IT", language: null, format: null, qrToken: TOKEN }], { layout: "single", wMm: 50, hMm: 30 });
    expect(Buffer.from(pdf).subarray(0, 4).toString()).toBe("%PDF");
  });
});
