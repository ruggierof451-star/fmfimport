import QRCode from "qrcode";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { qrUrl } from "@/lib/inventory/queries";

export interface LabelSku { code: string; name: string; language: string | null; format: string | null; qrToken: string; location?: string | null }

const MM = 72 / 25.4;

/** PNG del QR (alto contrasto, correzione errori M, margine bianco di 4 moduli). */
export async function qrPng(token: string, width = 600): Promise<Buffer> {
  return QRCode.toBuffer(qrUrl(token), { errorCorrectionLevel: "M", margin: 4, width, color: { dark: "#000000", light: "#FFFFFF" } });
}

/**
 * PDF di etichette. Non contiene costi né quantità variabili: solo nome, lingua, formato, codice breve.
 * layout "a4": griglia 3×8 su A4; layout "single": una etichetta per pagina (stampante termica) di wMm×hMm.
 */
export async function buildLabelsPdf(skus: LabelSku[], opts: { layout?: "a4" | "single"; wMm?: number; hMm?: number } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const small = await pdf.embedFont(StandardFonts.Helvetica);
  const layout = opts.layout ?? "a4";
  const lw = (opts.wMm ?? (layout === "a4" ? 63 : 50)) * MM;
  const lh = (opts.hMm ?? (layout === "a4" ? 34 : 30)) * MM;
  const fit = (t: string, f: typeof font, size: number, max: number) => { let s = t; while (s.length > 3 && f.widthOfTextAtSize(s, size) > max) s = s.slice(0, -2); return s === t ? s : s + "…"; };

  const drawLabel = async (page: ReturnType<typeof pdf.addPage>, x: number, y: number, s: LabelSku) => {
    const img = await pdf.embedPng(await qrPng(s.qrToken));
    const q = lh - 4 * MM;
    page.drawImage(img, { x: x + 2 * MM, y: y + 2 * MM, width: q, height: q });
    const tx = x + q + 4 * MM;
    const tw = lw - q - 6 * MM;
    page.drawText(fit(s.name, font, 8, tw), { x: tx, y: y + lh - 8 * MM, size: 8, font, color: rgb(0, 0, 0) });
    page.drawText(fit([s.language, s.format].filter(Boolean).join(" · "), small, 7, tw), { x: tx, y: y + lh - 13 * MM, size: 7, font: small });
    page.drawText(fit(s.code, font, 9, tw), { x: tx, y: y + 5 * MM, size: 9, font });
    if (s.location) page.drawText(fit(s.location, small, 7, tw), { x: tx, y: y + 10 * MM, size: 7, font: small });
  };

  if (layout === "single") {
    for (const s of skus) await drawLabel(pdf.addPage([lw, lh]), 0, 0, s);
  } else {
    const [W, H] = [595.28, 841.89];
    const cols = Math.floor((W - 10 * MM) / lw), rows = Math.floor((H - 10 * MM) / lh), per = cols * rows;
    for (let i = 0; i < skus.length; i++) {
      if (i % per === 0) pdf.addPage([W, H]);
      const page = pdf.getPage(pdf.getPageCount() - 1);
      const k = i % per;
      const x = 5 * MM + (k % cols) * lw, y = H - 5 * MM - (Math.floor(k / cols) + 1) * lh;
      page.drawRectangle({ x, y, width: lw, height: lh, borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 0.3 });
      await drawLabel(page, x, y, skus[i]);
    }
  }
  return pdf.save();
}
