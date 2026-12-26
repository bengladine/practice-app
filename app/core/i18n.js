import { prefs, savePrefs } from "./dom.js";

// ================= language =================
// The app is written in Dutch. For every other language in LANGS, a layer on top of the page translates what is shown, using a
// dictionary per language (core/i18n-en.js, -fr, …: Dutch text → that language). Only the dictionary of
// the language in use is loaded (loadLang; none for Dutch), so each one has to be complete: agent/test/i18n.test.mjs. Numbers in a text don't need their own entries:
// "Lukt op 80" is looked up as "Lukt op {#}" and the numbers go back in, in order.
// What you write yourself is never translated: inputs, textareas, tabs/lyrics (<pre>), and anything inside
// [data-notr]. Text that isn't in the dictionary stays Dutch (window.__i18nMissing collects it, for tests).
// prefs.lang: a key of LANGS; not set = from the browser (Dutch → nl, French → fr, …, a language the app doesn't have → en).
const LANGS = { nl: "Nederlands", en: "English", fr: "Français", es: "Español", de: "Deutsch", pt: "Português", it: "Italiano", pl: "Polski", ru: "Русский", ar: "العربية",
  tr: "Türkçe", id: "Bahasa Indonesia", uk: "Українська", ja: "日本語", ko: "한국어", zh: "简体中文", sv: "Svenska", da: "Dansk", no: "Norsk", fi: "Suomi", cs: "Čeština", ro: "Română", hu: "Magyar", el: "Ελληνικά" };
// the browser's language as one of these codes ("nb-NO" and "nn" are Norwegian: no)
const browserCode = () => (navigator.language || "").split("-")[0].toLowerCase().replace(/^n[bn]$/, "no");
const browserLang = () => LANGS[browserCode()] ? browserCode() : "en";
const lang = () => LANGS[prefs.lang] ? prefs.lang : browserLang();
// for dates and numbers (toLocaleDateString): Belgian Dutch, French and German, British English, Brazilian Portuguese; Arabic with 1 2 3
const LOCALES = { nl: "nl-BE", en: "en-GB", fr: "fr-BE", es: "es-ES", de: "de-BE", pt: "pt-BR", it: "it-IT", pl: "pl-PL", ru: "ru-RU", ar: "ar-EG-u-nu-latn",
  tr: "tr-TR", id: "id-ID", uk: "uk-UA", ja: "ja-JP", ko: "ko-KR", zh: "zh-CN", sv: "sv-SE", da: "da-DK", no: "nb-NO", fi: "fi-FI", cs: "cs-CZ", ro: "ro-RO", hu: "hu-HU", el: "el-GR" };
const locale = l => LOCALES[l || lang()] || "nl-BE";
// written from right to left: <html dir="rtl">, app.css mirrors the page; necks, staves, tabs and beats stay left to right
const rtl = () => lang() === "ar";
const NUM = /\d+(?:[.,]\d+)*/g;   // also 1.250,50
const SKIP = "pre, textarea, input, script, style, noscript, [data-notr], .lyrics-text";
const ATTRS = ["placeholder", "title", "aria-label"];

// Plurals, in a dictionary or rule: "{#} [takt|takty|taktów]". The form goes with the last number before it (else the first after it):
//   Polish, Russian and Ukrainian: one | few | many (1 takt, 2 takty, 5 taktów); Czech and Romanian: one | few | the rest (1 takt, 2 takty, 5 taktů);
//   Arabic: 1 and 2 | 3 to 10 | the rest
const FORMS = /\[([^\[\]|]*)\|([^\[\]|]*)\|([^\[\]|]*)\]/g;
const pluralRules = {};
function formOf(n) {
  const l = lang();
  if (l === "ar") { const c = n % 100; return n === 1 || n === 2 ? 0 : c >= 3 && c <= 10 ? 1 : 2; }
  const c = (pluralRules[l] = pluralRules[l] || new Intl.PluralRules(l)).select(n);
  if (l === "cs" || l === "ro") return c === "one" ? 0 : c === "few" || c === "many" ? 1 : 2;   // ("many": 2,5 taktu; "other": 5 taktů)
  return c === "one" ? 0 : c === "few" || c === "other" ? 1 : 2;   // ("other": 2,5 taktu / такта)
}
const plurals = s => !s.includes("|") ? s : s.replace(FORMS, (m, a, b, c, i) => {
  const n = (s.slice(0, i).match(NUM) || []).pop() || (s.slice(i).match(NUM) || [])[0];
  return [a, b, c][n ? formOf(+n.replace(",", ".")) : 2];
});
// Arabic: a sharp or a plus sign next to a letter or number stays on the right side of it (invisible left-to-right marks)
// German, Polish, the Nordic languages and Hungarian: a key with a hyphen (C-Dur, A-moll, C-duuri, A-mollpentatonisk)
const KEY_HYPHEN = {}, hyphen = (r, ...ls) => ls.forEach(l => { KEY_HYPHEN[l] = new RegExp("(^|[^\\p{L}\\d])([A-H][#b]?) (?=" + r + ")", "gu"); });
hyphen("(?:Dur|Moll|dur|moll)(?!\\p{L})", "de", "pl"); hyphen("(?:dur|moll|mol|duuri|dúr)", "sv", "da", "no", "fi", "hu");
const marks = s => KEY_HYPHEN[lang()] ? s.replace(KEY_HYPHEN[lang()], "$1$2-") : !rtl() ? s : s.replace(/([A-G]#)(?!\u200e)/g, "$1\u200e").replace(/(^|[^\u200e\d\p{L}])([+−-])(?=\d)/gu, "$1\u200e$2");

// what tr() itself produced (e.g. by a rule): seen again when it's on screen, it isn't "missing"
const made = new Set();
// texts already in the language on screen (e.g. a French text the app wrote itself): not "missing"
const own = new Map();
const ownText = () => { const D = DICTS[lang()] && DICTS[lang()][0], demo = demoTexts(); if (!own.has(D)) own.set(D, new Set(D ? Object.values(D).concat(demo ? [demo.song, ...Object.values(demo.library)].flat(2) : []).flatMap(v => [0, 1, 2].map(i => v.replace(FORMS, (...m) => m[i + 1]))).map(marks) : [])); return own.get(D); };
// collects what isn't translated yet (for tests: window.__i18nMissing)
const miss = t => (window.__i18nMissing = window.__i18nMissing || new Set()).add(t.replace(NUM, "{#}"));
// one piece of text: the dictionary (numbers as {#}), then the rules for texts with your own content in them,
// then a leading note name ("A pentatonisch mineur", "F#-snaar") or emoji ("🎸 Toonladders…") kept as it is
// and the rest translated; null if unknown
// Leading emoji on buttons become line icons (core/dom.js), so "✏️ Bewerken" shows as [icon] "Bewerken": the
// dictionary's "✏️ Bewerken" → "✏️ Edit" also answers for "Bewerken" → "Edit"
// language → [dictionary, rules, the demo's own texts], once loaded. index.html already starts loading the right one, next to the app itself.
const DICTS = {};
async function loadLang(l = lang()) {
  if (l === "nl" || DICTS[l]) return;
  const m = await import("./i18n-" + l + ".js"), U = l.toUpperCase();
  DICTS[l] = [m[U], m[U + "_RULES"], m[U + "_DEMO"]];
}
// at the start: the language in use, else English (offline, and this language was never on this device), else Dutch
const langReady = async () => { try { await loadLang(); } catch (e) { try { await loadLang("en"); DICTS[lang()] = DICTS.en; } catch (x) {} } };
// the texts of the demo song and the demo library in this language (null for Dutch: those are in main.js and core/library.js)
const demoTexts = () => (DICTS[lang()] || [])[2] || null;
const bares = new Map();
function bareDict(D) {
  if (bares.has(D)) return bares.get(D);
  const bare = new Map();
  const re = /^[^\p{L}\d{]+\s+(.+)$/u;
  for (const [k, v] of Object.entries(D)) { const m = k.match(re), w = String(v).match(re); if (m && w && D[m[1]] == null && !bare.has(m[1])) bare.set(m[1], w[1]); }
  bares.set(D, bare);
  return bare;
}
function dict(k) {
  const D = DICTS[lang()] && DICTS[lang()][0];
  return !D ? null : D[k] != null ? D[k] : bareDict(D).get(k) ?? null;
}
const lookup = core => { const t = found(core); return t == null ? t : plurals(t); };
function found(core) {
  if (dict(core) != null) return dict(core);
  const nums = core.match(NUM);
  const t = nums && dict(core.replace(NUM, "{#}"));
  if (t != null) { let i = 0; return t.replace(/\{#\}/g, () => nums[i++]); }
  for (const [re, fn] of DICTS[lang()] ? DICTS[lang()][1] : []) { const m = core.match(re); if (m) return fn(m, x => translate(x) ?? x); }
  const n = core.match(/^([A-G][#b]?)( |-)(.+)$/);
  if (n) { const rest = lookup(n[3]); if (rest != null) return n[1] + n[2] + rest; }
  const e = core.match(/^([^\p{L}\d]+\s)(.+)$/u);
  if (e) { const rest = translate(e[2]); if (rest != null) return e[1] + rest; }
  return null;
}
// texts made of parts ("A pentatonisch mineur · positie 1 · Drop D", "Riff 1 – Song", "Scale → Opwarmen"):
// known parts are translated, the rest (your own titles) stays as it is; at least one part must be known
function translate(core) {
  const out = lookup(core);
  if (out != null) return out;
  // a text made of sentences, each in the dictionary ("Je ziet de naam van de noot. Speel hem …")
  if (/[.!?] \S/.test(core)) {
    const ss = core.split(/(?<=[.!?])\s+/).map(lookup);
    if (ss.every(x => x != null)) return ss.join(" ");
  }
  if (!/ [·–→] /.test(core)) return null;
  const parts = core.split(/( [·–→] )/);
  let known = 0;
  const done = parts.map((p, i) => { if (i % 2 || !/[a-zà-ü]{2}/i.test(p)) return p; const t = lookup(p); if (t != null) known++; return t == null ? p : t; });
  if (!known) return null;
  // (a part that is already English, from a text translated before, isn't missing)
  parts.forEach((p, i) => { if (!(i % 2) && /[a-zà-ü]{2}/i.test(p) && lookup(p) == null && !ownText().has(p) && !ownText().has(p.replace(NUM, "{#}"))) miss(p); });
  return done.join("").replace(/ → /g, rtl() ? " ← " : " → ");
}

// ================= note names: C D E, do ré mi or the German H =================
// prefs.notes: "abc" / "do" / "h" (H_LANGS only: B is written H, and Bb is written B); not set = by language: do ré mi for DO_LANGS,
// written as that language does (До Ре Ми, دو ري مي, Ντο Ρε Μι: DO_AS), letters for the others. Only what is on screen changes: items,
// titles and options keep their letters. Notes, strings and scales change; chord symbols (Am, G7), keys of a chord
// progression and tabs stay letters. Two ways in:
//   note("F#")   for a note name shown on its own ("Fa♯"); anything that isn't a note name comes back as it is
//   NOTE_SPOTS   where a (Dutch) sentence names a note: "op de A-snaar", "A pentatonisch mineur", "Noten: A (1) · …"
// (a "b" on its own is a flat, never a note: "b3".) A name written as do ré mi starts with an invisible sign (WJ), so tr() can turn it back into its letter, look the
// sentence up in the dictionaries (which know letters), and write do ré mi again.
const DO_LANGS = ["fr", "es", "it", "pt", "ru", "ro", "ca", "gl", "ar", "el", "tr", "uk"];
const doremiDefault = () => DO_LANGS.includes(prefs.lang || browserCode());
const H_LANGS = ["de", "pl", "cs", "hu", "sv", "da", "no", "fi"];
const noteStyle = () => prefs.notes === "abc" || prefs.notes === "do" || (prefs.notes === "h" && H_LANGS.includes(lang())) ? prefs.notes : doremiDefault() ? "do" : "abc";
const WJ = "\u2060", DO = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
const DO_AS = { fr: { D: "Ré" }, pt: { C: "Dó", D: "Ré", F: "Fá", A: "Lá" },
  ru: { C: "До", D: "Ре", E: "Ми", F: "Фа", G: "Соль", A: "Ля", B: "Си" }, ar: { C: "دو", D: "ري", E: "مي", F: "فا", G: "صول", A: "لا", B: "سي" },
  uk: { C: "До", D: "Ре", E: "Мі", F: "Фа", G: "Соль", A: "Ля", B: "Сі" }, el: { C: "Ντο", D: "Ρε", E: "Μι", F: "Φα", G: "Σολ", A: "Λα", B: "Σι" },
  ja: { C: "ド", D: "レ", E: "ミ", F: "ファ", G: "ソ", A: "ラ", B: "シ" }, ko: { C: "도", D: "레", E: "미", F: "파", G: "솔", A: "라", B: "시" } };   // written differently in these languages
const solfege = l => (DO_AS[lang()] || {})[l] || DO[l];
const LETTER = { do: "C", "dó": "C", re: "D", "ré": "D", mi: "E", fa: "F", "fá": "F", sol: "G", la: "A", "lá": "A", si: "B" };
for (const l in DO_AS) for (const k in DO_AS[l]) LETTER[DO_AS[l][k].toLowerCase()] = k;
const DO_NAMES = new RegExp("\u2060(" + Object.keys(LETTER).sort((a, b) => b.length - a.length).join("|") + ")([♯♭]?)", "gi");
const doName = n => {
  if (noteStyle() === "h") return n === "B" ? WJ + "H" : n === "b" ? WJ + "h" : n === "Bb" ? WJ + "B" : n === "B#" ? WJ + "H#" : n;
  const up = n[0].toUpperCase(), name = solfege(up);
  return WJ + (n[0] === up ? name : name.toLowerCase()) + (n[1] === "#" ? "♯" : n[1] === "b" ? "♭" : "");
};
const note = s => noteStyle() !== "abc" ? String(s).replace(/^([A-G][#b]?|[ac-g]b?)(-?\d+)?$/, (m, n, oct) => doName(n) + (oct || "")) : s;
const N = "[A-G][#b]?", END = "(?![\\w#])";
const NOTE_SPOTS = [
  "(?<![\\w#])" + N + "(?= (?:(?:pentatonisch |harmonisch |arpeggio )?(?:majeur|mineur)(?: 7)?|blues|dorisch|mixolydisch|frygisch \\(Kurd\\)|Hijaz|arpeggio dominant 7)(?:$|[),;.]| ·| en ))",   // A pentatonisch mineur
  "(?<![\\w#])[A-Ga-g][#b]?(?=-snaar)", N + "(?=- en " + N + "-snaar)",
  N + "(?= \\([b#]?\\d\\))", "^Noten: [^.]+\\.",                                                // A (1) · C (b3)
  "\\(" + N + "(?: " + N + "){3,}\\)", "alleen C D E F G A B",                                      // (G C E A)
  "(?:snaren|naar rechts:|^Speel deze noot op|na op) " + N + "(?:,? [A-Ga-g][#b]?)*(?=$|\\.| ·)",
  "(?<![\\w#])" + N + "(?='s(?:[ .]|$))", "(?:[Aa]lle|Record|Record voor|ligt)(?: \\d+)? " + N + END, "bv\\. ‘?" + N + "(?=\\)| op)",
  N + "\\d – " + N + "\\d", "(?:middelste|[Dd]e) [A-G](?= |,|\\.)", "\\(C4\\)", "onder G4", "C, D, G en F(?= majeur)"
].map(r => new RegExp(r, "g"));
const NAMES_IN = /(?<![\w#])(?:[A-G][#b]?|[ac-g]b?)(?=-|'|\d|[^\w#]|$)/g;
// text → its letters, and which of them are notes
function toLetters(text) {
  const set = new Set();
  const core = text.replace(DO_NAMES, (m, n, a) => {
    const l = LETTER[n.toLowerCase()], low = n[0] === n[0].toLowerCase() && n[0] !== n[0].toUpperCase(), x = (low ? l.toLowerCase() : l) + (a === "♯" ? "#" : a ? "b" : "");
    set.add(x); return x; })
    .replace(/\u2060([HhB])(#?)/g, (m, n, a) => { const x = n === "B" ? "Bb" : (n === "h" ? "b" : "B") + a; set.add(x); return x; });
  for (const r of NOTE_SPOTS) for (const m of core.match(r) || []) (m.match(NAMES_IN) || []).forEach(x => set.add(x));
  return { core, set };
}
// (Japanese, Korean and Chinese write a word right after the letter: "A弦")
const LETTERS_IN = /(?<!(?!و)\p{L}|[\d#♯♭])([A-Ga-g][#b]?)(?![\p{L}#])/gu, LETTERS_IN_CJK = /(?<![A-Za-z\d#♯♭])([A-Ga-g][#b]?)(?![A-Za-z#])/g;
const toDo = (text, set) => !set.size ? text : text.replace(["ja", "ko", "zh"].includes(lang()) ? LETTERS_IN_CJK : LETTERS_IN,
  (m, n, i) => set.has(n) && !(n[0] > "Z" && /['’]/.test(text[i + n.length] || "")) ? doName(n) : m);

function tr(text) {
  if (!text) return text;
  if (noteStyle() === "abc") return trText(text);
  const { core, set } = toLetters(String(text));
  return set.size ? toDo(trText(core), set) : trText(text);
}
function trText(text) {
  if (lang() === "nl" || !text) return text;
  const s = String(text), lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = s.trim();
  if (!core || !/[a-zà-ü]/i.test(core)) return text;
  const t = translate(core), out = t == null ? t : marks(t);
  if (out == null) { if (!ownText().has(core) && !ownText().has(core.replace(NUM, "{#}")) && !made.has(core)) miss(core); return text; }
  made.add(out);
  return lead + out + trail;
}
// the words next to a big number of days in a row, in the form that goes with it (27 "يومًا متتاليًا", 22 "дня подряд")
function daysInRow(n) {
  const nl = n === 1 ? "dag op rij" : "dagen op rij", full = tr(n + " " + nl);
  if (!full.startsWith(n + " ")) return nl;   // a language that says it in another order: translated on screen, as any text
  const word = full.slice(String(n).length + 1);
  made.add(word);
  return word;
}
const skip = node => { const e = node.nodeType === 1 ? node : node.parentElement; return !e || !!e.closest(SKIP); };
function translateNode(node) {
  if (node.nodeType === 3) {
    if (skip(node)) return;
    const t = tr(node.nodeValue);
    if (t !== node.nodeValue) node.nodeValue = t;
    return;
  }
  if (node.nodeType !== 1 || skip(node)) {
    // an <input>/<textarea> itself is skipped, but its placeholder is ours
    if (node.nodeType === 1 && node.matches("input, textarea") && node.placeholder) node.placeholder = tr(node.placeholder);
    return;
  }
  for (const a of ATTRS) if (node.hasAttribute(a)) { const v = node.getAttribute(a), t = tr(v); if (t !== v) node.setAttribute(a, t); }
  if (node.tagName === "OPTGROUP" && node.label) node.label = tr(node.label);
  for (const c of node.childNodes) translateNode(c);
}

let observer = null, titleProp = null;
// a browser-tab title made of your own names (a song and its part): not translated
const setRawTitle = v => titleProp ? titleProp.set.call(document, v) : (document.title = v);
function startI18n() {
  document.documentElement.lang = lang();
  document.documentElement.dir = rtl() ? "rtl" : "ltr";
  if ((lang() === "nl" && noteStyle() === "abc") || observer) return;
  translateNode(document.body);
  observer = new MutationObserver(list => {
    observer.disconnect();
    for (const m of list) {
      if (m.type === "characterData") translateNode(m.target);
      else if (m.type === "attributes") translateNode(m.target);
      else m.addedNodes.forEach(translateNode);
    }
    watch();
  });
  const watch = () => observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  watch();
  const t = titleProp = Object.getOwnPropertyDescriptor(Document.prototype, "title");
  Object.defineProperty(document, "title", { configurable: true, get: () => t.get.call(document), set: v => t.set.call(document, tr(v)) });
  document.title = document.title;
  // the page's description for sharing (what a browser or a link preview reads after the app started)
  document.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[property="og:title"]').forEach(m => {
    const v = m.getAttribute("content"), t = v && tr(v);
    if (t && t !== v) m.setAttribute("content", t);
  });
}
// (loaded first: offline it fails here, and the app stays in the language it has)
async function setLang(l) { await loadLang(l); prefs.lang = l; savePrefs(); location.reload(); }
function setNotes(k) { prefs.notes = k; savePrefs(); location.reload(); }

export { daysInRow, demoTexts, LANGS, langReady, lang, loadLang, locale, note, noteStyle, H_LANGS, rtl, setLang, setNotes, setRawTitle, solfege, startI18n, tr, translate };
