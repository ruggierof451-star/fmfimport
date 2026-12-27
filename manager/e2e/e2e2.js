const { chromium, devices } = require("playwright");
const fs = require("fs"); const QR = require("qrcode");
const { execSync } = require("child_process");
const B = "http://localhost:3200";
const ok = (n, c, extra = "") => console.log(c ? "OK  " : "FAIL", n, extra);
const sql = (q) => execSync(`psql -h /tmp -p 5433 -U postgres fmf_e2e -Atc "${q}"`).toString().trim();
const { bustaId, boxId } = JSON.parse(fs.readFileSync(process.env.S + "/ids.json"));
(async () => {
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  const ctx = await browser.newContext({ ...devices["iPhone 13"], permissions: ["camera"] });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => ok("errore JS " + e.message.slice(0, 120), false));
  await page.goto(B + "/login"); await page.fill("input[name=email]", "admin@e2e.test"); await page.fill("input[name=password]", "E2e-Password-1!");
  await page.click("form.admin-card button.inv-big"); await page.waitForURL((u) => !u.pathname.startsWith("/login"));

  // SCANNER: fotocamera finta (Chromium) → deve avviarsi senza errori e mostrare il video
  await page.goto(B + "/scansiona");
  await page.click('button:has-text("Apri la fotocamera")');
  await page.waitForSelector("video.inv-video", { state: "visible", timeout: 20000 }).catch(() => {});
  ok("fotocamera: video visibile, nessun errore", await page.locator("video.inv-video").isVisible() && !(await page.locator(".admin-card p[role=alert]").count()));
  await page.click('button:has-text("Ferma fotocamera")');
  ok("fotocamera: chiusura", await page.locator('button:has-text("Apri la fotocamera")').isVisible());
  await page.click('button:has-text("Apri la fotocamera")');
  await page.waitForSelector("video.inv-video", { state: "visible", timeout: 20000 }).catch(() => {});
  ok("fotocamera: riapertura dopo chiusura", await page.locator("video.inv-video").isVisible());
  await page.click('button:has-text("Ferma fotocamera")');

  // SCANNER: galleria con QR reale dell'etichetta
  const token = sql(`select \\"qrToken\\" from manager.\\"InvSku\\" where id='${bustaId}'`);
  await QR.toFile(process.env.S + "/qr-busta.png", `http://localhost:3200/q/${token}`, { width: 500, margin: 4 });
  await page.setInputFiles('label:has-text("Foto dalla galleria") input', process.env.S + "/qr-busta.png");
  await page.waitForSelector("text=E2E Busta Astri Lucenti", { timeout: 8000 }).catch(() => {});
  ok("galleria: QR riconosciuto → scheda", await page.locator("text=E2E Busta Astri Lucenti").first().isVisible());
  // scansione da foto scattata (capture)
  await page.reload();
  await page.setInputFiles('label:has-text("Scatta foto") input', process.env.S + "/qr-busta.png");
  await page.waitForSelector("text=E2E Busta Astri Lucenti", { timeout: 8000 }).catch(() => {});
  ok("scatta foto: QR riconosciuto", await page.locator("text=E2E Busta Astri Lucenti").first().isVisible());

  // Apertura scheda dal QR (come da camera nativa)
  await page.goto(B + "/q/" + token);
  ok("/q/token apre la scheda", await page.locator("text=E2E Busta Astri Lucenti").first().isVisible());

  // CARICO RAPIDO +12 con doppio tocco
  await page.click('.inv-actions button:has-text("Carica")');
  await page.click('button:has-text("+12")');
  await page.dblclick('button.inv-big:has-text("Conferma")');
  await page.waitForSelector(".inv-msg.ok", { timeout: 8000 });
  await page.waitForTimeout(800);
  ok("carico +12 con doppio tocco = un solo movimento", sql(`select count(*) from manager.\\"InvMovement\\" where \\"skuId\\"='${bustaId}' and type='RECEIVE'`) === "1" && sql(`select \\"onHand\\" from manager.\\"InvBalance\\" where \\"skuId\\"='${bustaId}'`) === "12");

  // SCORPORA 1 box → 36 buste
  await page.goto(B + "/prodotti/" + boxId);
  await page.click('.inv-actions button:has-text("Scorpora")');
  await page.click('button.inv-big:has-text("Conferma")');
  await page.waitForSelector(".inv-msg.ok", { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(600);
  const bal = (id) => sql(`select \\"onHand\\"||'/'||reserved||'/'||blocked from manager.\\"InvBalance\\" where \\"skuId\\"='${id}'`);
  ok("scorporo: box 2, buste 48", bal(boxId) === "2/0/0" && bal(bustaId) === "48/0/0", `${bal(boxId)} ${bal(bustaId)}`);
  const lotCost = sql(`select sum(\\"totalCostCents\\") from manager.\\"InvLot\\" where \\"skuId\\"='${bustaId}' and \\"parentLotId\\" is not null`);
  ok("scorporo: costo ripartito = 380,00 € esatti", lotCost === "38000", lotCost);

  // RESO: i campi non si mescolano
  await page.goto(B + "/prodotti/" + bustaId);
  await page.click('.inv-actions button:has-text("Diretta"), .inv-actions button:has-text("Vendita diretta")');
  await page.fill('input[name=prezzo]', "16,50");
  await page.click('button.inv-big:has-text("Conferma")'); await page.waitForSelector(".inv-msg.ok"); await page.waitForTimeout(500);
  await page.click('.inv-actions button:has-text("Reso")');
  ok("reso: nessun valore residuo di altri moduli", (await page.locator('input[name=nota]').inputValue()) === "" );
  await page.fill('input[name=nota]', "Cliente: busta aperta per errore");
  await page.selectOption('select[name=motivo]', "Errore di spedizione");
  await page.selectOption('label:has-text("Esito controllo") select', "RESTOCK");
  await page.click('button.inv-big:has-text("Conferma")'); await page.waitForSelector(".inv-msg.ok"); await page.waitForTimeout(500);
  const ret = sql(`select reason||'|'||coalesce(\\"revenueCents\\"::text,'')||'|'||quantity from manager.\\"InvMovement\\" where type='RETURN' and \\"skuId\\"='${bustaId}'`);
  ok("reso: motivo+nota nel motivo, nessun prezzo, qty 1", ret === "Errore di spedizione: Cliente: busta aperta per errore||1", ret);
  ok("giacenza dopo vendita + reso = 48", bal(bustaId) === "48/0/0", bal(bustaId));
  const sale = sql(`select \\"revenueCents\\" from manager.\\"InvMovement\\" where type='SELL_DIRECT' and \\"skuId\\"='${bustaId}'`);
  ok("vendita diretta: prezzo 1650 cent", sale === "1650", sale);

  // LIVE: avvio, riserva esemplare con QR (URL completo), chiusura
  await page.goto(B + "/ordini");
  await page.fill('input[placeholder="Nome LIVE"]', "LIVE e2e"); await page.fill('input[placeholder^="room_id"]', "room-e2e");
  await page.click('button:has-text("Avvia LIVE")'); await page.waitForSelector("text=LIVE e2e");
  await page.fill('input[placeholder="QR o codice articolo"] >> nth=0', "http://localhost:3200/q/" + token);
  await page.click('button:has-text("Riserva")'); await page.waitForTimeout(1200);
  ok("LIVE: QR/URL accettato, 1 busta riservata", bal(bustaId) === "48/1/0", bal(bustaId));
  page.once("dialog", (d) => d.accept());
  await page.click('button:has-text("Chiudi LIVE")'); await page.waitForTimeout(1200);
  ok("LIVE chiusa: riserva rilasciata", bal(bustaId) === "48/0/0" && sql(`select count(*) from manager.\\"LiveSession\\" where \\"endedAt\\" is not null`) === "1", bal(bustaId));

  // movimenti & dashboard coerenti
  await page.goto(B + "/movimenti"); const mv = await page.textContent("body");
  ok("storico movimenti popolato", /Carico|RECEIVE/i.test(mv) && /Scorporo|OPEN_BOX|Vendita/i.test(mv));
  await page.goto(B + "/"); const d = await page.textContent("body");
  ok("dashboard: busta 48 fisico", /E2E Busta Astri Lucenti48/.test(d.replace(/\s+/g, "")) || /E2E Busta Astri Lucenti\s*48/.test(d));
  await page.screenshot({ path: process.env.S + "/dash.png", fullPage: true });
  await browser.close();
})().catch((e) => { console.error("ERRORE SCRIPT", e.message.slice(0, 400)); process.exit(1); });
