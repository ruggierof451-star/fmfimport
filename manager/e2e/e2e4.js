const { chromium, devices } = require("playwright");
const { execSync } = require("child_process");
const B = "http://localhost:3200";
const ok = (n, c, extra = "") => console.log(c ? "OK  " : "FAIL", n, extra);
const sql = (q) => execSync(`psql -h /tmp -p 5433 -U postgres fmf_e2e -Atc "${q}"`).toString().trim();
(async () => {
  const browser = await chromium.launch();
  const mk = async (dev, email, pw) => { const c = await browser.newContext(dev); const p = await c.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); await p.goto(B + "/login"); await p.fill("input[name=email]", email); await p.fill("input[name=password]", pw); await p.click("form.admin-card button.inv-big"); await p.waitForURL((u) => !u.pathname.startsWith("/login")); return { c, p, errs }; };
  const pc = await mk({ viewport: { width: 1280, height: 800 } }, "admin@e2e.test", "E2e-Password-1!");
  // crawl di tutte le pagine
  const skuId = sql(`select id from manager.\\"InvSku\\" limit 1`);
  for (const path of ["/", "/scansiona", "/prodotti", "/prodotti/nuovo", "/prodotti/" + skuId, "/carichi", "/ordini", "/report", "/altro", "/movimenti", "/etichette", "/abbina", "/integrazioni", "/utenti", "/importa", "/simulatore"]) {
    const r = await pc.p.goto(B + path); const t = await pc.p.textContent("body");
    ok(`pagina ${path}`, r.status() === 200 && !/Application error|Internal Server Error|Errore interno|Unhandled/.test(t), String(r.status()));
  }
  ok("nessun errore JS sulle pagine", pc.errs.length === 0, pc.errs.join(" | ").slice(0, 200));

  // ABBINAMENTO PC ↔ telefono
  await pc.p.goto(B + "/abbina"); await pc.p.click('button:has-text("Genera QR")');
  await pc.p.waitForSelector('img[alt="QR di abbinamento"]');
  const row = sql(`select id||'|'||status from manager.\\"PairingSession\\" order by \\"createdAt\\" desc limit 1`).split("|");
  ok("abbinamento: QR generato, stato PENDING", row[1] === "PENDING");
  // il codice è nell'immagine: decodifica
  const src = await pc.p.getAttribute('img[alt="QR di abbinamento"]', "src");
  const png = require("pngjs").PNG.sync.read(Buffer.from(src.split(",")[1], "base64")); const jsQR = require("jsqr");
  const url = jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data;
  ok("abbinamento: il QR contiene solo un codice temporaneo", /\/abbina\?c=[A-Z0-9]{10}$/.test(url), url.replace(/c=.*/, "c=…"));
  const ph = await mk({ ...devices["iPhone 13"] }, "admin@e2e.test", "E2e-Password-1!");
  await ph.p.goto(url.replace("http://localhost:3200", B)); await ph.p.click('button:has-text("Conferma abbinamento")');
  await ph.p.waitForURL(/\/telefono\//, { timeout: 8000 }).catch(() => {});
  ok("abbinamento: telefono collegato", /\/telefono\//.test(ph.p.url()) && sql(`select status from manager.\\"PairingSession\\" order by \\"createdAt\\" desc limit 1`) === "PAIRED");
  // secondo uso dello stesso codice
  const ph2 = await mk({ ...devices["iPhone 13"] }, "admin@e2e.test", "E2e-Password-1!");
  await ph2.p.goto(url.replace("http://localhost:3200", B)); await ph2.p.click('button:has-text("Conferma abbinamento")'); await ph2.p.waitForTimeout(1500);
  ok("abbinamento: codice monouso, secondo uso rifiutato", /già usato|scaduto/.test(await ph2.p.textContent("body")));
  // il telefono invia una ricerca per codice (scanner in modalità lettore)
  await ph.p.fill('input[placeholder^="Cerca"]', "E2E Busta"); await ph.p.click('button:has-text("Cerca")'); await ph.p.waitForTimeout(2000);
  ok("abbinamento: telefono invia al PC", /Inviato al PC/.test(await ph.p.textContent("body")), "");
  await pc.p.waitForTimeout(3500);
  ok("abbinamento: il PC mostra la scheda ricevuta", await pc.p.locator("text=E2E Busta Astri Lucenti").first().isVisible());
  await pc.p.click('button:has-text("Revoca abbinamento")'); await pc.p.waitForTimeout(800);
  ok("abbinamento: revoca", sql(`select status from manager.\\"PairingSession\\" order by \\"createdAt\\" desc limit 1`) === "REVOKED");
  // COERENZA GLOBALE: saldo = somma ubicazioni = residuo lotti = somma movimenti; riservato = prenotazioni aperte
  const bad = execSync("psql -h /tmp -p 5433 -U postgres fmf_e2e -At -f e2e/coerenza.sql").toString().trim();
  ok("coerenza: saldi = ubicazioni = lotti = movimenti; riservato = prenotazioni aperte", bad === "0", bad);
  await browser.close();
})().catch((e) => { console.error("ERRORE SCRIPT", e.message.slice(0, 500)); process.exit(1); });
