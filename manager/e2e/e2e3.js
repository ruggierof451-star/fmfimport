const { chromium, devices } = require("playwright");
const fs = require("fs"); const { execSync } = require("child_process");
const B = "http://localhost:3200";
const ok = (n, c, extra = "") => console.log(c ? "OK  " : "FAIL", n, extra);
const sql = (q) => execSync(`psql -h /tmp -p 5433 -U postgres fmf_e2e -Atc "${q}"`).toString().trim();
(async () => {
  execSync("cp e2e/seed-auction.ts scripts/_seed.ts && npx tsx scripts/_seed.ts; rm -f scripts/_seed.ts", { stdio: "pipe" });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => ok("errore JS " + e.message.slice(0, 160), false));
  await page.goto(B + "/login"); await page.fill("input[name=email]", "admin@e2e.test"); await page.fill("input[name=password]", "E2e-Password-1!");
  await page.click("form.admin-card button.inv-big"); await page.waitForURL((u) => !u.pathname.startsWith("/login"));

  await page.goto(B + "/ordini");
  ok("ordini: pagina senza errori con prenotazioni e righe da associare", await page.locator("text=Da associare").first().isVisible());
  // associa con il testo del certificato GRAAD (stesso riconoscimento ovunque)
  const token = sql(`select \\"qrToken\\" from manager.\\"InvSku\\" where code='GRAAD-0001'`);
  await page.fill('input[placeholder="QR o codice articolo"] >> nth=-1', `http://localhost:3200/q/${token}`);
  await page.click('button:has-text("Associa")'); await page.waitForTimeout(1500);
  ok("asta: riga associata con QR", sql(`select count(*) from manager.\\"SaleLine\\" where \\"orderRef\\"='AUC-9' and \\"skuId\\" is not null`) === "1");
  ok("asta: la riserva LIVE è diventata quella dell'ordine (1 sola riserva)", sql(`select count(*)||'/'||max(channel) from manager.\\"InvReservation\\" where status='OPEN'`) === "1/TIKTOK");
  await page.reload();
  await page.click('button:has-text("Uscita")'); await page.waitForTimeout(1500);
  const mv = sql(`select count(*) from manager.\\"InvMovement\\" where type='FULFILL' and \\"orderRef\\"='AUC-9'`);
  ok("asta: uscita registrata una volta", mv === "1", mv);
  await page.reload(); 
  ok("asta: nessun secondo pulsante di uscita (no doppio scarico)", (await page.locator('button:has-text("Uscita")').count()) === 0);
  ok("giacenza carta = 0", sql(`select \\"onHand\\"||'/'||reserved from manager.\\"InvBalance\\" b join manager.\\"InvSku\\" s on s.id=b.\\"skuId\\" where s.code='GRAAD-0001'`) === "0/0");

  // QR GRAAD con URL del certificato
  await page.goto(B + "/scansiona"); await page.fill('input[placeholder^="Cerca"]', "https://www.graad.eu/cert/000123"); await page.click('button:has-text("Cerca")'); await page.waitForTimeout(1200);
  ok("certificato GRAAD riconosciuto (zeri iniziali)", await page.locator("text=Carta GRAAD 10 Charizard").first().isVisible());
  await page.fill('input[placeholder^="Cerca"]', "https://evil.example/q/x"); await page.click('button:has-text("Cerca")'); await page.waitForTimeout(800);
  ok("URL di dominio ignoto rifiutato", await page.locator("text=Codice non riconosciuto").first().isVisible());

  // REPORT
  await page.goto(B + "/report"); const r = await page.textContent("body");
  ok("report: margine asta 26,27 €", /26,27/.test(r));
  await page.screenshot({ path: process.env.S + "/report.png", fullPage: true });

  // ETICHETTE PDF
  const ids = sql(`select string_agg(id, ',') from manager.\\"InvSku\\"`);
  const res = await ctx.request.get(`${B}/api/etichette.pdf?ids=${ids}&layout=single&w=50&h=30`);
  const buf = await res.body();
  ok("PDF etichette termiche", res.status() === 200 && buf.subarray(0, 4).toString() === "%PDF", `${buf.length} byte`);
  fs.writeFileSync(process.env.S + "/etichette.pdf", buf);

  // RUOLI
  const op = await browser.newContext({ ...devices["iPhone 13"] }); const pg = await op.newPage();
  await pg.goto(B + "/login"); await pg.fill("input[name=email]", "op@e2e.test"); await pg.fill("input[name=password]", "E2e-Password-2!");
  await pg.click("form.admin-card button.inv-big"); await pg.waitForURL((u) => !u.pathname.startsWith("/login"));
  const t = await pg.textContent("body");
  ok("operatore: niente valore scorte/costi", !/Valore scorte/.test(t));
  await pg.goto(B + "/report"); ok("operatore: /report negato", !/Margine di contribuzione/.test(await pg.textContent("body")));
  await pg.goto(B + "/utenti").catch(() => {}); await pg.waitForTimeout(1500); ok("operatore: /utenti negato", !(await pg.locator("text=Account del team").count()));
  const vw = await browser.newContext({ ...devices["iPhone 13"] }); const pv = await vw.newPage();
  await pv.goto(B + "/login"); await pv.fill("input[name=email]", "view@e2e.test"); await pv.fill("input[name=password]", "E2e-Password-3!");
  await pv.click("form.admin-card button.inv-big"); await pv.waitForURL((u) => !u.pathname.startsWith("/login"));
  await pv.goto(B + "/q/" + token); ok("sola lettura: nessun pulsante operativo", (await pv.locator(".inv-actions").count()) === 0 && /sola lettura/i.test(await pv.textContent("body")));
  const csvV = await vw.request.get(B + "/api/movimenti.csv"); ok("sola lettura: CSV senza colonne costo", !/costo_eur/.test(await csvV.text()));
  await browser.close();
})().catch((e) => { console.error("ERRORE SCRIPT", e.message.slice(0, 500)); process.exit(1); });
