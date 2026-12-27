import { describe, it, expect } from "vitest";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { qrPng, buildLabelsPdf } from "@/lib/inventory/labels";
import { parseScanned } from "@/lib/inventory/queries";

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
});
