// Every text in the app has a translation in every other language of the app (tools/check-i18n.mjs).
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
test("the dictionaries have the same texts and rules", async () => {
  const D = {};
  for (const l of ["en", "fr", "es", "de", "pt", "it", "pl", "ru", "ar", "tr", "id", "uk", "ja", "ko", "zh", "sv", "da", "no", "fi", "cs", "ro", "hu", "el"]) { const m = await import("../../app/core/i18n-" + l + ".js"), U = l.toUpperCase(); D[l] = [Object.keys(m[U]), m[U + "_RULES"].map(r => String(r[0]))];
    // no empty text, no more numbers than the Dutch, and plurals with three forms: [takt|takty|taktów]
    for (const [k, v] of Object.entries(m[U])) {
      assert.ok(v && v.trim(), l + " is empty: " + k);
      if (["pl", "ru", "ar", "uk", "cs", "ro"].includes(l)) assert.ok(!v.replace(/\[[^\[\]|]+\|[^\[\]|]+\|[^\[\]|]+\]/g, "").includes("|") || k.includes("|"), l + ": " + v);
      assert.ok(v.split("{#}").length <= k.split("{#}").length, l + " has more numbers: " + v);
    } }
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
  assert.equal(bare(tr("B pentatonisch mineur")), "H-Moll-Pentatonik");
  assert.equal(tr(tr("Bb-snaar")), tr("Bb-snaar"));   // what is on screen is read again: it stays the same
  assert.equal(tr("Bm"), "Bm");                         // chords stay as they are
  await loadLang("pt"); Object.assign(prefs, { lang: "pt", notes: undefined });   // Dó Ré Mi Fá Sol Lá Si
  assert.deepEqual(["C", "D", "E", "F#", "G", "A", "Bb"].map(n => bare(note(n))), ["Dó", "Ré", "Mi", "Fá♯", "Sol", "Lá", "Si♭"]);
  assert.equal(bare(tr("A-snaar")), "corda Lá");
  assert.equal(tr(tr("A-snaar")), tr("A-snaar"));
  Object.assign(prefs, { lang: "de", notes: undefined }); assert.equal(note("B"), "B");      // a choice, not the default
  Object.assign(prefs, { lang: "fr", notes: "h" }); assert.equal(noteStyle(), "do");   // only in the languages of H_LANGS
});

test("note names: До Ре Ми, دو ري مي, and H in Polish", async () => {
  if (!globalThis.document) fakeBrowser();
  const { note, tr, loadLang } = await import("../../app/core/i18n.js"), { prefs } = await import("../../app/core/dom.js");
  const bare = s => s.replace(/[\u2060\u200e]/g, "");
  await loadLang("ru"); Object.assign(prefs, { lang: "ru", notes: undefined });
  assert.deepEqual(["C", "F#", "Bb"].map(n => bare(note(n))), ["До", "Фа♯", "Си♭"]);
  assert.equal(tr(tr("A-snaar")), tr("A-snaar"));
  await loadLang("ar"); prefs.lang = "ar";
  assert.deepEqual(["C", "F#", "Bb"].map(n => bare(note(n))), ["دو", "فا♯", "سي♭"]);
  assert.equal(tr(tr("A-snaar")), tr("A-snaar"));
  await loadLang("pl"); Object.assign(prefs, { lang: "pl", notes: "h" });
  assert.deepEqual(["B", "Bb"].map(n => bare(note(n))), ["H", "B"]);
  prefs.notes = undefined;
});

test("plurals in Polish, Russian and Arabic", async () => {
  if (!globalThis.document) fakeBrowser();
  const { tr, loadLang } = await import("../../app/core/i18n.js"), { prefs } = await import("../../app/core/dom.js");
  const at = async (l, ns) => { await loadLang(l); prefs.lang = l; return ns.map(n => tr("✓ " + n + " oefeningen toegevoegd aan ‘Nu oefenen’")); };
  const has = (list, words) => list.forEach((t, i) => assert.ok(t.includes(words[i] + " ") && !/[[|]/.test(t), t + " should say " + words[i]));
  has(await at("pl", [1, 3, 5, 12, 22]), ["1 ćwiczenie", "3 ćwiczenia", "5 ćwiczeń", "12 ćwiczeń", "22 ćwiczenia"]);
  has(await at("ru", [1, 3, 5, 11, 21]), ["1 упражнение", "3 упражнения", "5 упражнений", "11 упражнений", "21 упражнение"]);
  has(await at("ar", [2, 5, 10, 11]), ["2 تمرين", "5 تمارين", "10 تمارين", "11 تمرينًا"]);
});

test("note names in the other languages: Ντο Ρε Μι, ドレミ, H in Czech", async () => {
  if (!globalThis.document) fakeBrowser();
  const { note, tr, loadLang } = await import("../../app/core/i18n.js"), { prefs } = await import("../../app/core/dom.js");
  const bare = s => s.replace(/\u2060/g, "");
  const names = async (l, notes) => { await loadLang(l); Object.assign(prefs, { lang: l, notes }); return ["C", "F#", "Bb"].map(n => bare(note(n))); };
  const stable = () => assert.equal(tr(tr("A-snaar")), tr("A-snaar"));   // what is on screen is read again
  assert.deepEqual(await names("el"), ["Ντο", "Φα♯", "Σι♭"]); stable(); assert.ok(bare(tr("A-snaar")).includes("Λα"));
  assert.deepEqual(await names("uk"), ["До", "Фа♯", "Сі♭"]); stable();
  assert.deepEqual(await names("tr"), ["Do", "Fa♯", "Si♭"]); stable();
  assert.deepEqual(await names("ro"), ["Do", "Fa♯", "Si♭"]); stable();
  assert.deepEqual(await names("ja"), ["C", "F#", "Bb"]);   // letters, unless chosen
  assert.deepEqual(await names("ja", "do"), ["ド", "ファ♯", "シ♭"]); stable(); assert.ok(bare(tr("A-snaar")).includes("ラ"));
  assert.deepEqual(await names("ko", "do"), ["도", "파♯", "시♭"]); stable(); assert.ok(bare(tr("A-snaar")).includes("라"));
  for (const l of ["cs", "hu", "sv", "da", "no", "fi"]) { assert.deepEqual(await names(l, "h"), ["C", "F#", "B"]); assert.equal(bare(note("B")), "H"); stable(); }
  prefs.notes = undefined;
});

test("a key with a hyphen: A-moll, C-duuri", async () => {
  if (!globalThis.document) fakeBrowser();
  const { tr, loadLang } = await import("../../app/core/i18n.js"), { prefs } = await import("../../app/core/dom.js");
  for (const [l, want] of [["sv", "C-dur"], ["da", "C-dur"], ["no", "C-dur"], ["fi", "C-duuri"], ["hu", "C-dúr"], ["cs", "C dur"]]) { await loadLang(l); prefs.lang = l; assert.equal(tr("C majeur"), want); }
});

test("plurals in Ukrainian, Czech and Romanian", async () => {
  if (!globalThis.document) fakeBrowser();
  const { tr, loadLang } = await import("../../app/core/i18n.js"), { prefs } = await import("../../app/core/dom.js");
  const at = async (l, ns) => { await loadLang(l); prefs.lang = l; return ns.map(n => tr(n + " maten")); };
  assert.deepEqual(await at("uk", [3, 5, 21]), ["3 такти", "5 тактів", "21 такт"]);
  assert.deepEqual(await at("cs", [3, 5, 22]), ["3 takty", "5 taktů", "22 taktů"]);
  assert.deepEqual(await at("ro", [3, 19, 20, 101]), ["3 măsuri", "19 măsuri", "20 de măsuri", "101 măsuri"]);
});
