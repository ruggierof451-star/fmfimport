import QRCode from "qrcode";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { qrUrl } from "@/lib/inventory/queries";

export interface LabelSku { code: string; name: string; language: string | null; format: string | null; qrToken: string; location?: string | null }

const MM = 72 / 25.4;

/** PNG del QR (alto contrasto, correzione errori M, margine bianco di 4 moduli). */
export async function qrPng(token: string, width = 600): Promise<Buffer> {
  return QRCode.toBuffer(qrUrl(token), { errorCorrectionLevel: "M", margin: 4, width, color: { dark: "#000000", light: "#FFFFFF" } });
}

type Measure = (text: string, size: number, bold: boolean) => number;
export interface TextBlock { lines: string[]; size: number; bold: boolean }
export interface LabelGeometry { qr: { x: number; y: number; size: number }; name: TextBlock & { x: number; y: number; lh: number }; meta: TextBlock & { x: number; y: number }; code: TextBlock & { x: number; y: number; lh: number }; stacked: boolean }

/** Va a capo per parole (una parola più lunga della riga viene spezzata): nessun carattere viene mai perso. */
export function wrapText(text: string, size: number, maxW: number, measure: Measure, bold: boolean): string[] {
  const out: string[] = []; let cur = "";
  const push = (w: string) => {
    let word = w;
    while (measure(word, size, bold) > maxW && word.length > 1) {
      let i = word.length - 1;
      while (i > 1 && measure(word.slice(0, i), size, bold) > maxW) i--;
      if (cur) { out.push(cur); cur = ""; }
      out.push(word.slice(0, i)); word = word.slice(i);
    }
    const t = cur ? `${cur} ${word}` : word;
    if (cur && measure(t, size, bold) > maxW) { out.push(cur); cur = word; } else cur = t;
  };
  for (const w of text.split(/\s+/).filter(Boolean)) push(w);
  if (cur) out.push(cur);
  return out;
}

/** Il testo più grande possibile (fino a maxSize) che sta in maxLines righe di larghezza maxW. Mai ellissi: se serve si rimpicciolisce. */
export function fitBlock(text: string, maxW: number, maxLines: number, maxSize: number, minSize: number, measure: Measure, bold: boolean): TextBlock {
  for (let size = maxSize; size >= minSize; size -= 0.5) {
    const lines = wrapText(text, size, maxW, measure, bold);
    if (lines.length <= maxLines) return { lines, size, bold };
  }
  return { lines: wrapText(text, minSize, maxW, measure, bold), size: minSize, bold }; // ultima risorsa: più righe, nessun taglio
}

/**
 * Geometria di una etichetta (in punti, origine in basso a sinistra). Margine di sicurezza 2 mm per la stampa termica;
 * QR ≥ 40% del lato corto. Etichette larghe: QR a sinistra e testo a destra; strette/alte: QR sopra e testo sotto.
 */
export function computeLabelGeometry(s: LabelSku, w: number, h: number, measure: Measure): LabelGeometry & { overflow: boolean } {
  const m = 2 * MM;
  const stacked = w < h * 1.35;
  const minQr = Math.min(w, h) * 0.4;
  const maxQr = stacked ? Math.min(w - 2 * m, h * 0.52) : Math.min(h - 2 * m, w * 0.46);
  // si parte dal QR più grande e lo si riduce (mai sotto il 40% del lato corto) finché nome e codice ci stanno interi
  let last: (LabelGeometry & { overflow: boolean }) | null = null;
  for (let k = 0; k <= 4; k++) {
    const qrSize = Math.max(minQr, maxQr - ((maxQr - minQr) * k) / 4);
    const qr = stacked ? { x: (w - qrSize) / 2, y: h - m - qrSize, size: qrSize } : { x: m, y: (h - qrSize) / 2, size: qrSize };
    const tx = stacked ? m : m + qrSize + 2 * MM;
    const tw = stacked ? w - 2 * m : w - tx - m;
    const ty = stacked ? qr.y - 1.5 * MM : h - m;
    const bottom = m;
    const areaH = ty - bottom;
    const code = fitBlock(s.code, tw, 2, 9, 5, measure, true);
    const meta = fitBlock([s.language, s.format].filter(Boolean).join(" · ") || " ", tw, 1, 7, 5, measure, false);
    const codeH = code.lines.length * code.size * 1.2, metaH = s.language || s.format ? meta.size * 1.2 : 0;
    const nameAreaH = areaH - codeH - metaH - 1 * MM;
    let nameSz = 10, name = fitBlock(s.name, tw, 99, nameSz, 5, measure, true);
    while (nameSz > 5 && name.lines.length * name.size * 1.15 > nameAreaH) { nameSz -= 0.5; name = fitBlock(s.name, tw, 99, nameSz, 5, measure, true); }
    const overflow = name.lines.length * name.size * 1.15 > nameAreaH + 0.01;
    last = {
      stacked, qr, overflow,
      name: { ...name, x: tx, y: ty - name.size, lh: name.size * 1.15 },
      meta: { ...meta, lines: metaH ? meta.lines : [], x: tx, y: bottom + codeH + 0.5 * MM },
      code: { ...code, x: tx, y: bottom + (code.lines.length - 1) * code.size * 1.2, lh: code.size * 1.2 },
    };
    if (!overflow) break;
  }
  return last!;
}

/**
 * PDF di etichette. Non contiene costi né quantità variabili: solo nome (intero, a capo e ridotto se serve), lingua, formato, codice.
 * layout "a4": griglia su A4; layout "single": una etichetta per pagina (stampante termica) di wMm×hMm.
 */
export async function buildLabelsPdf(skus: LabelSku[], opts: { layout?: "a4" | "single"; wMm?: number; hMm?: number } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const layout = opts.layout ?? "a4";
  const lw = (opts.wMm ?? (layout === "a4" ? 63 : 50)) * MM;
  const lh = (opts.hMm ?? (layout === "a4" ? 34 : 30)) * MM;

  /** Il PDF usa font standard (WinAnsi): i caratteri non rappresentabili diventano "?" invece di far fallire la stampa. */
  const safe = (t: string) => Array.from(t).map((ch) => { try { bold.encodeText(ch); return ch; } catch { return "?"; } }).join("");
  const drawLabel = async (page: ReturnType<typeof pdf.addPage>, x: number, y: number, raw: LabelSku) => {
    const s = { ...raw, name: safe(raw.name), code: safe(raw.code), language: raw.language ? safe(raw.language) : null, format: raw.format ? safe(raw.format) : null };
    const g = computeLabelGeometry(s, lw, lh, (t, size, b) => (b ? bold : reg).widthOfTextAtSize(t, size));
    const img = await pdf.embedPng(await qrPng(s.qrToken));
    page.drawImage(img, { x: x + g.qr.x, y: y + g.qr.y, width: g.qr.size, height: g.qr.size });
    g.name.lines.forEach((l, i) => page.drawText(l, { x: x + g.name.x, y: y + g.name.y - i * g.name.lh, size: g.name.size, font: bold, color: rgb(0, 0, 0) }));
    g.meta.lines.forEach((l) => page.drawText(l, { x: x + g.meta.x, y: y + g.meta.y, size: g.meta.size, font: reg }));
    g.code.lines.forEach((l, i) => page.drawText(l, { x: x + g.code.x, y: y + g.code.y - i * g.code.lh, size: g.code.size, font: bold }));
  };

  if (layout === "single") {
    for (const s of skus) await drawLabel(pdf.addPage([lw, lh]), 0, 0, s);
  } else {
    const [W, H] = [595.28, 841.89];
    const cols = Math.max(1, Math.floor((W - 10 * MM) / lw)), rows = Math.max(1, Math.floor((H - 10 * MM) / lh)), per = cols * rows;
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
