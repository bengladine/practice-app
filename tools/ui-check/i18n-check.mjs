// Untranslated texts: opens the app (without an account, everything in the browser) in English, French, Spanish, German,
// Portuguese, Italian, Polish, Russian and Arabic, walks the main screens and sheets for every instrument, and lists the Dutch texts that have no translation
// (core/i18n.js collects them in window.__i18nMissing). Exit code 1 when there are any.
// Run: cd tools/ui-check && npm i && npx playwright install chromium && node i18n-check.mjs [en fr …]
// Texts the app itself fell back to English for (fr/es/de) are listed too, as a warning only.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = fileURLToPath(new URL("../../app/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain" };
const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  if (p.endsWith("/")) p += "index.html";
  try { const body = await readFile(join(ROOT, p)); res.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" }); res.end(body); }
  catch (e) { res.writeHead(404); res.end("not found"); }
}).listen(0);
const BASE = "http://localhost:" + server.address().port + "/";
const LANGS = process.argv.slice(2).length ? process.argv.slice(2) : ["en", "fr", "es", "de", "pt", "it", "pl", "ru", "ar"];
// texts that are fine as they are (names, or the same in that language)
const OK = new Set(["Practime", "Drumsheet", "Groove Scribe", "bpm", "R", "L", "Beginner", "Flam", "Drag", "Flam tap", "Flam accent", "Double paradiddle",
  "Paradiddle-diddle", "Single stroke roll", "Double stroke roll", "Single stroke triplets", "Five stroke roll", "dim", "aug", "Rockbeat", "Rockbeat – Practime", "Single paradiddle – Practime", "Rockowy groove ósemkami", "Rock groove with eighth notes", "Rock-Groove mit Achteln", "Groove rock in ottavi",
  "Single paradiddle", "Practice doesn't make perfect. Perfect practice does.", "e"]);
// chord names, roman numerals, tunings and links: the same in every language
const NEUTRAL = [/^Demo\. /, /^[A-G][#b]?[\w#/{}°ø+]*$/, /^\{#\}fr$/, /^[ivIV#b{}–\- ]+$/, /^In [A-G][#b]?m?: /, /^(Drop [A-G]|DADGAD|Open [A-G])( \(.+\))?$/, /^https?:/, /^\[[^\]]+\]/, /\|-{3,}/, /^m\{#\}b\{#\}$/, /^[>RL\- ]+$/];
const isOk = t => OK.has(t) || NEUTRAL.some(r => r.test(t));

const browser = await chromium.launch();
const missing = {};
const wait = (p, ms = 250) => p.waitForTimeout(ms);
for (const lang of LANGS) {
  const ctx = await browser.newContext({ locale: lang, viewport: { width: 1100, height: 900 }, serviceWorkers: "block" });
  // only this site: no Firebase, no fonts or APIs from elsewhere (the app runs without an account)
  await ctx.route(u => !String(u).startsWith(BASE), r => r.abort());
  await ctx.addInitScript(l => { try { if (!localStorage.getItem("pa-seen")) { localStorage.clear(); localStorage.setItem("pa-seen", "1"); localStorage.setItem("pa-local", "1"); localStorage.setItem("gitaar-prefs", JSON.stringify({ lang: l })); } } catch (e) {} }, lang);
  const p = await ctx.newPage(); p.setDefaultTimeout(2000);
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  p.on("dialog", d => d.dismiss());
  await p.goto(BASE, { timeout: 15000 }); await p.waitForSelector(".top", { timeout: 15000 }); await wait(p, 600);
  // every instrument, so every instrument's starters and add buttons are there
  // (not by tapping the chips: each tap draws them again, in another order)
  await p.evaluate(async () => {
    const m = await import("./core/instruments.js"); await m.setInstruments(Object.keys(m.INSTRUMENTS));
    // and one exercise of every other kind, made with its own form's defaults
    const { MODULES, drillTitle } = await import("./modules/index.js"), s = await import("./core/state.js"), { store } = await import("./core/store.js");
    for (const x of MODULES) if (!s.songs.some(y => y.kind === x.kind)) {
      let d = null; try { d = x.form({}, document.createElement("div")).read(); } catch (e) {}
      if (d) { const it = Object.assign({ kind: x.kind, created: Date.now(), updated: Date.now(), sections: {} }, d); it.title = drillTitle(it); await store.saveSong("check-" + x.kind, it); }
    }
    await s.reload();
  }); await wait(p, 1500);
  const closeAll = () => p.evaluate(() => document.querySelectorAll(".overlay, .pop-layer").forEach(o => o.remove()));
  // the menus in the header (Account, Tools) and every item in them; Instellingen and each of its pages
  for (const sel of [".top .acct-btn", '.top button.hbtn[aria-haspopup="menu"]:not(.acct-btn)']) {
    const n = await p.evaluate(sel => { const b = document.querySelector(sel); if (!b) return 0; b.click(); return document.querySelectorAll(".pop-menu .pop-item").length; }, sel);
    await closeAll();
    for (let i = 0; i < n; i++) {
      await p.evaluate(() => { location.hash = "#/"; }); await wait(p, 250);   // (the tuner and the metronome have no menus)
      await p.evaluate(([sel, i]) => { document.querySelector(sel).click(); const it = document.querySelectorAll(".pop-menu .pop-item")[i]; it && it.click(); }, [sel, i]); await wait(p, 300);
      const rows = await p.locator(".overlay .set-list > button.set-row").count();
      for (let r = 0; r < rows; r++) {
        await p.evaluate(r => { const x = document.querySelectorAll(".overlay .set-list > button.set-row")[r]; x && x.click(); }, r); await wait(p, 200);
        await p.evaluate(() => document.querySelectorAll(".overlay .set-info, .overlay .instr-pick button[aria-expanded=\"false\"], .overlay .set-list .mtr-sw").forEach(x => x.click())); await wait(p, 200);
        await p.evaluate(() => { const x = document.querySelector(".overlay .set-back"); x && x.click(); }); await wait(p, 150);
      }
      await closeAll();
    }
  }
  await p.evaluate(() => { location.hash = "#/"; }); await wait(p, 300);
  await p.evaluate(() => document.querySelector(".add-btn") && document.querySelector(".add-btn").click()); await wait(p);
  const addButtons = await p.locator(".overlay .module-btns button").count();
  await closeAll();
  for (let i = 0; i < addButtons; i++) {
    await p.evaluate(() => document.querySelector(".add-btn").click()); await wait(p, 150);
    await p.locator(".overlay .module-btns button").nth(i).click().catch(() => {}); await wait(p, 400); await closeAll();
  }
  for (const txt of ["🎵", "🎯", "⏱"]) {
    await p.evaluate(() => document.querySelector(".add-btn").click()); await wait(p, 150);
    await p.locator(".overlay button", { hasText: txt }).first().click().catch(() => {}); await wait(p, 400); await closeAll();
  }
  // every exercise's practice screen, and its settings
  const hrefs = await p.evaluate(async () => { const s = await import("./core/state.js"), { partsOf } = await import("./guitar/tab.js"); return s.songs.flatMap(x => partsOf(x).slice(0, 1).map(sec => s.practiceHref(x, sec))); });
  for (const h of hrefs) {
    await p.evaluate(h => { location.hash = h; }, h); await wait(p, 500);
    const set = p.locator('button[title="Instellen"], button:has-text("Instellen"), button[aria-label="Instellen"]').first();
    if (await set.count()) { await set.click().catch(() => {}); await wait(p); await closeAll(); }
  }
  // the metronome, playing for a moment (count-in, bars, a silent bar, the speed goal)
  await p.evaluate(() => { location.hash = "#/metronoom"; }); await wait(p, 600);
  await p.evaluate(() => document.querySelectorAll(".mtr-sw").forEach(sw => { if (!sw.checked) sw.click(); })); await wait(p, 300);
  await p.evaluate(() => { const b = [...document.querySelectorAll(".mtr-more .mtr-chips button")].pop(); b && b.click(); }); await wait(p, 300);
  await p.locator(".mtr-play").click().catch(() => {}); await wait(p, 2500);
  await p.locator(".mtr-play").click().catch(() => {}); await wait(p, 300);
  for (const h of ["#/stemmen", "#/bibliotheek", "#/ideeen", "#/"]) { await p.evaluate(h => { location.hash = h; }, h); await wait(p, 700); }
  const libItem = await p.evaluate(() => { const a = document.querySelector('a[href^="#/bibliotheek/"]'); return a && a.getAttribute("href"); });
  if (libItem) { await p.evaluate(h => { location.hash = h; }, libItem); await wait(p, 700); }
  const res = await p.evaluate(() => ({ miss: [...(window.__i18nMissing || [])] }));
  missing[lang] = res.miss.filter(t => !isOk(t));
  if (errors.length) console.log(`[${lang}] page errors:\n  ` + errors.join("\n  "));
  await ctx.close();
}
await browser.close(); server.close();
let bad = 0;
for (const l of LANGS) {
  if (missing[l].length) { bad += missing[l].length; console.log(`\n[${l}] ${missing[l].length} untranslated:\n  ` + missing[l].join("\n  ")); }
}
console.log(bad ? `\n${bad} untranslated texts` : "\nNo untranslated texts.");
process.exit(bad ? 1 : 0);
