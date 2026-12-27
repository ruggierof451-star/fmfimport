const { chromium, devices } = require("playwright");
const fs = require("fs");
const B = "http://localhost:3200";
const results = [];
const ok = (n, c, extra = "") => { results.push([c ? "OK " : "KO ", n, extra]); console.log((c ? "OK  " : "FAIL"), n, extra); };

(async () => {
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  const ctx = await browser.newContext({ ...devices["iPhone 13"], permissions: ["camera"], acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => ok("nessun errore JS: " + e.message.slice(0, 100), false));
  const login = async (email, pw) => {
    await page.goto(B + "/login");
    await page.fill('input[name=email]', email); await page.fill('input[name=password]', pw);
    await page.click("form.admin-card button.inv-big"); await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15000 });
  };
  await login("admin@e2e.test", "E2e-Password-1!");
  ok("login admin", await page.locator("text=Admin").first().isVisible());

  // 1. crea prodotti
  const mk = async (code, name, kind, extra = {}) => {
    await page.goto(B + "/prodotti/nuovo");
    await page.fill('label:has-text("Codice interno") input', code);
    await page.fill('label:has-text("Nome") input >> nth=0', name);
    await page.selectOption('label:has-text("Tipo") select', kind);
    if (extra.child) { const v = await page.locator('label:has-text("Scheda delle unità") select option', { hasText: extra.child }).first().getAttribute('value'); await page.selectOption('label:has-text("Scheda delle unità") select', v); }
    await page.click("button.inv-big"); await page.waitForURL((u) => /^\/prodotti\/(?!nuovo)[a-z0-9]+$/.test(u.pathname), { timeout: 15000 });
    return page.url().split("/").pop();
  };
  const bustaId = await mk("E2E-BST", "E2E Busta Astri Lucenti", "PACK");
  const boxId = await mk("E2E-BOX", "E2E Box 36 Astri Lucenti", "BOX", { child: "E2E Busta Astri Lucenti" });
  ok("prodotti creati", !!bustaId && !!boxId, `${bustaId} ${boxId}`);

  // 2. carico dal modulo Carichi (box 3 × 380 €)
  await page.goto(B + "/carichi");
  await page.selectOption('label:has-text("Prodotto") select >> nth=0', boxId);
  await page.fill('label:has-text("Quantità") input >> nth=0', "3");
  await page.fill('label:has-text("Costo unit.") input >> nth=0', "380,00");
  await page.click('button:has-text("Conferma carico")');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: process.env.S + "/carico.png" });
  const body = await page.textContent("body");
  ok("carico registrato (compare tra gli ultimi carichi)", /3× E2E Box/.test(body), "");

  // 3. dashboard
  await page.goto(B + "/");
  const dash = await page.textContent("body");
  ok("dashboard mostra 3 box fisici", /E2E Box 36[^]*?3/.test(dash));
  ok("dashboard valore scorte 1.140,00 €", /1\.?140,00/.test(dash), (dash.match(/Valore scorte[^€]*€/) || [""])[0]);
  ok("dashboard acquisti 24h = 3", /Acquisti 24h \(pezzi\)3/.test(dash.replace(/\s+/g, "")) || /Acquisti 24h \(pezzi\)\s*3/.test(dash));

  fs.writeFileSync(process.env.S + "/ids.json", JSON.stringify({ bustaId, boxId }));
  await browser.close();
})().catch((e) => { console.error("ERRORE SCRIPT", e); process.exit(1); });
