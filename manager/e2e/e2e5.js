// Vendite collegate al numero d'ordine, reso parziale, annullamento ordine non evaso.
const { chromium, devices } = require("playwright");
const { execSync } = require("child_process");
const B = "http://localhost:3200";
const ok = (n, c, extra = "") => console.log(c ? "OK  " : "FAIL", n, extra);
const sql = (q) => execSync(`psql -h /tmp -p 5433 -U postgres fmf_e2e -Atc "${q}"`).toString().trim();
(async () => {
  execSync("cp e2e/seed-site-order.ts scripts/_s2.ts && npx tsx scripts/_s2.ts; rm -f scripts/_s2.ts", { stdio: "pipe" });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
  page.on("pageerror", (e) => ok("errore JS " + e.message.slice(0, 150), false));
  await page.goto(B + "/login"); await page.fill("input[name=email]", "admin@e2e.test"); await page.fill("input[name=password]", "E2e-Password-1!");
  await page.click("form.admin-card button.inv-big"); await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto(B + "/vendite?q=FMF-7001");
  const t = await page.textContent("body");
  ok("vendita trovata per numero d'ordine, canale sito", /Ordine FMF-7001/.test(t) && /Sito fmfcards\.com/.test(t) && /Evasa/.test(t));
  ok("guadagno mostrato (incassato 7,00 € − costo)", /Incassato/.test(t) && /Guadagno/.test(t));
  const bust = () => sql(`select b.\\"onHand\\" from manager.\\"InvBalance\\" b join manager.\\"InvSku\\" s on s.id=b.\\"skuId\\" where s.code like 'BST-%'`);
  const before = Number(bust());
  await page.click('button:has-text("Reso / annulla vendita")');
  await page.fill('input[name=qty]', "1");
  await page.fill('input[name=nota]', "Busta arrivata rovinata ma integra");
  await page.click('button:has-text("Conferma reso")'); await page.waitForTimeout(2000);
  ok("reso parziale: +1 in magazzino", Number(bust()) === before + 1, `${before} → ${bust()}`);
  ok("reso parziale: riga 'Reso parziale', rimborso proporzionale 3,50 €", sql(`select status||'/'||\\"refundCents\\"||'/'||\\"returnedQty\\" from manager.\\"SaleLine\\" where \\"orderRef\\"='FMF-7001'`) === "PARTIAL_RETURN/350/1");
  await page.reload(); const t2 = await page.textContent("body");
  ok("storico reso visibile sull'ordine", /↩/.test(t2) && /Reso parziale/.test(t2));
  // annulla ordine TikTok non ancora evaso
  await page.goto(B + "/vendite?q=5764300999"); page.once("dialog", (d) => d.accept());
  const res0 = sql(`select reserved from manager.\\"InvBalance\\" b join manager.\\"InvSku\\" s on s.id=b.\\"skuId\\" where s.code like 'BST-%'`);
  await page.click('button:has-text("Annulla ordine")'); await page.waitForTimeout(1800);
  ok("annulla ordine TikTok: prenotazione liberata e riga Annullata", sql(`select status from manager.\\"SaleLine\\" where \\"orderRef\\"='5764300999'`) === "CANCELLED" && Number(sql(`select reserved from manager.\\"InvBalance\\" b join manager.\\"InvSku\\" s on s.id=b.\\"skuId\\" where s.code like 'BST-%'`)) === Number(res0) - 1);
  // operatore: nessun importo
  const op = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
  await op.goto(B + "/login"); await op.fill("input[name=email]", "op@e2e.test"); await op.fill("input[name=password]", "E2e-Password-2!");
  await op.click("form.admin-card button.inv-big"); await op.waitForURL((u) => !u.pathname.startsWith("/login"));
  await op.goto(B + "/vendite?q=FMF-7001"); const to = await op.textContent("body");
  ok("operatore: vede ordine e può rendere ma non vede incassi/costi", /Ordine FMF-7001/.test(to) && !/Incassato/.test(to));
  // costi standard: salva e compaiono come stima su una nuova vendita
  await page.goto(B + "/impostazioni"); await page.fill('input[name=feePct_TIKTOK]', "9"); await page.fill('input[name=packaging]', "0,30");
  await page.locator('button:has-text("Salva impostazioni")').dispatchEvent("click"); await page.waitForTimeout(1500);
  ok("impostazioni costi salvate", sql(`select count(*) from manager.\\"ManagerSetting\\" where key in ('feePct_TIKTOK','packaging')`) === "2");
  await page.goto(B + "/"); ok("Oggi: guadagno netto per periodo", /Guadagno netto · Oggi/.test(await page.textContent("body")));
  // carichi: modifica documento e annullamento con errore chiaro se la merce è già stata usata
  await page.goto(B + "/carichi");
  await page.click('button:has-text("Modifica")'); await page.fill('input[name=documento]', "DDT-E2E-5"); await page.locator('button.btn-dark:has-text("Salva")').dispatchEvent('click'); await page.waitForTimeout(1500);
  ok("carico modificato (documento)", sql(`select count(*) from manager.\\"InvReceipt\\" where reference='DDT-E2E-5'`) === "1");
  await page.reload();
  await page.click('button:has-text("Elimina / annulla")'); await page.fill('input[name=motivo-annullo]', "prova"); await page.locator('button:has-text("Conferma eliminazione")').dispatchEvent('click'); await page.waitForTimeout(1500);
  const tc = await page.textContent("body");
  ok("annullo carico: o riuscito (annullato) o rifiutato con messaggio chiaro", /Annullato: prova|già stata usata|riservata|non disponibile/.test(tc));
  const bad = execSync("psql -h /tmp -p 5433 -U postgres fmf_e2e -At -f e2e/coerenza.sql").toString().trim();
  ok("coerenza globale dopo resi e annullamenti", bad === "0", bad);
  await browser.close();
})().catch((e) => { console.error("ERRORE SCRIPT", e.message.slice(0, 500)); process.exit(1); });
