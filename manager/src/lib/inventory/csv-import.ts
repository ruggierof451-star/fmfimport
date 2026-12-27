import { parseEurToCents } from "@/lib/inventory/money";

export interface CsvRow { code: string; name: string; qty: number; unitCostCents: number | null; kind: string; game: string; line: number }
export interface CsvPreview { rows: CsvRow[]; errors: { line: number; message: string }[] }

const KINDS = ["BOX", "PACK", "SINGLE", "SEALED", "ACCESSORY", "OTHER"];

function splitLine(l: string, sep: string): string[] {
  const out: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

/** Intestazioni: codice;nome;quantita;costo;tipo;gioco. Separatore ; o , (rilevato). Nulla viene scritto: solo anteprima. */
export function parseStockCsv(text: string): CsvPreview {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  const errors: CsvPreview["errors"] = []; const rows: CsvRow[] = [];
  if (!lines.length) return { rows, errors: [{ line: 0, message: "File vuoto." }] };
  const sep = lines[0].split(";").length >= lines[0].split(",").length ? ";" : ",";
  const head = splitLine(lines[0], sep).map((h) => h.toLowerCase());
  const col = (...n: string[]) => head.findIndex((h) => n.includes(h));
  const [iC, iN, iQ, iP, iT, iG] = [col("codice", "code"), col("nome", "name"), col("quantita", "quantità", "qty"), col("costo", "costo_unitario", "cost"), col("tipo", "kind"), col("gioco", "game")];
  if (iC < 0 || iN < 0 || iQ < 0) return { rows, errors: [{ line: 1, message: "Servono almeno le colonne: codice, nome, quantita." }] };
  const seen = new Set<string>();
  lines.slice(1).forEach((l, k) => {
    const line = k + 2; const c = splitLine(l, sep);
    const code = (c[iC] ?? "").toUpperCase(); const qty = Number(c[iQ]);
    if (!/^[A-Z0-9-]{2,40}$/.test(code)) return void errors.push({ line, message: `Codice non valido: "${c[iC] ?? ""}".` });
    if (seen.has(code)) return void errors.push({ line, message: `Codice duplicato nel file: ${code}.` });
    if (!c[iN]) return void errors.push({ line, message: "Nome mancante." });
    if (!Number.isInteger(qty) || qty < 0 || qty > 100000) return void errors.push({ line, message: `Quantità non valida: "${c[iQ]}".` });
    let cost: number | null = null;
    if (iP >= 0 && c[iP]) { cost = parseEurToCents(c[iP]); if (cost == null) return void errors.push({ line, message: `Costo non valido: "${c[iP]}".` }); }
    const kind = (iT >= 0 && c[iT] ? c[iT].toUpperCase() : "OTHER");
    if (!KINDS.includes(kind)) return void errors.push({ line, message: `Tipo non valido: ${kind} (ammessi ${KINDS.join(", ")}).` });
    seen.add(code);
    rows.push({ code, name: c[iN], qty, unitCostCents: cost, kind, game: iG >= 0 && c[iG] ? c[iG] : "ALTRO", line });
  });
  return { rows, errors };
}
