// Every text in the app has a translation in English, French, Spanish, German, Portuguese and Italian (tools/check-i18n.mjs).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { collect, fakeBrowser, missing } from "../../tools/check-i18n.mjs";

// the app's modules leave timers running, which would keep this test file waiting forever
after(() => setTimeout(() => process.exit(), 200));

test("every text has a translation in every language", async () => {
  const { total, list } = await missing();
  assert.ok(total > 1500, "the check found only " + total + " texts: does it still read the code?");
  assert.deepEqual(list.map(x => x.at + " [" + x.langs + "] " + x.text), [], "add these with tools/add-i18n.mjs");
});

test("the check sees short labels, joined texts and module names", () => {
  const texts = [...collect().keys()];
  assert.ok(texts.includes("Opgeslagen ✓"));
  assert.ok(texts.includes("Nieuw: noten op de hals"));
  assert.ok(texts.some(t => /^Lesset ‘\u0001’ verwijderen\?/.test(t)));
});

// only the language in use is loaded, so there is no other language to fall back to
test("the six dictionaries have the same texts and rules", async () => {
  const D = {};
  for (const l of ["en", "fr", "es", "de", "pt", "it"]) { const m = await import("../../app/core/i18n-" + l + ".js"), U = l.toUpperCase(); D[l] = [Object.keys(m[U]), m[U + "_RULES"].map(r => String(r[0]))]; }
  for (const i of [0, 1]) {
    const all = new Set(Object.values(D).flatMap(d => d[i]));
    for (const l in D) { const has = new Set(D[l][i]); assert.deepEqual([...all].filter(k => !has.has(k)), [], "missing in " + l); }
  }
});

test("note names: H in German, on screen only", async () => {
  if (!globalThis.document) fakeBrowser();
  const { note, noteStyle, tr, loadLang } = await import("../../app/core/i18n.js"), { prefs } = await import("../../app/core/dom.js");
  await loadLang("de"); await loadLang("fr");
  const bare = s => s.replace(/\u2060/g, "");
  Object.assign(prefs, { lang: "de", notes: "h" });
  assert.deepEqual(["B", "Bb", "B3", "A", "F#", "Am"].map(n => bare(note(n))), ["H", "B", "H3", "A", "F#", "Am"]);
  assert.equal(bare(tr("B-snaar")), "H-Saite");
  assert.equal(bare(tr("Bb-snaar")), "B-Saite");
  assert.equal(bare(tr("B pentatonisch mineur")), "H Moll-Pentatonik");
  assert.equal(tr(tr("Bb-snaar")), tr("Bb-snaar"));   // what is on screen is read again: it stays the same
  assert.equal(tr("Bm"), "Bm");                         // chords stay as they are
  await loadLang("pt"); Object.assign(prefs, { lang: "pt", notes: undefined });   // Dó Ré Mi Fá Sol Lá Si
  assert.deepEqual(["C", "D", "E", "F#", "G", "A", "Bb"].map(n => bare(note(n))), ["Dó", "Ré", "Mi", "Fá♯", "Sol", "Lá", "Si♭"]);
  assert.equal(bare(tr("A-snaar")), "corda Lá");
  assert.equal(tr(tr("A-snaar")), tr("A-snaar"));
  Object.assign(prefs, { lang: "de", notes: undefined }); assert.equal(note("B"), "B");      // a choice, not the default
  Object.assign(prefs, { lang: "fr", notes: "h" }); assert.equal(noteStyle(), "do");   // only in German
});
