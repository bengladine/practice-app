import { prefs, savePrefs } from "./dom.js";
import { EN, EN_RULES } from "./i18n-en.js";
import { FR, FR_RULES } from "./i18n-fr.js";
import { ES, ES_RULES } from "./i18n-es.js";
import { DE, DE_RULES } from "./i18n-de.js";

// ================= language =================
// The app is written in Dutch. For English, French, Spanish and German, a layer on top of the page translates what is shown, using a
// dictionary per language (core/i18n-en.js, -fr, -es, -de: Dutch text → that language). French, Spanish and German fall back to
// English for a text that isn't in their dictionary yet (better than Dutch for them). Numbers in a text don't need their own entries:
// "Lukt op 80" is looked up as "Lukt op {#}" and the numbers go back in, in order.
// What you write yourself is never translated: inputs, textareas, tabs/lyrics (<pre>), and anything inside
// [data-notr]. Text that isn't in the dictionary stays Dutch (window.__i18nMissing collects it, for tests).
// prefs.lang: "nl" / "en" / "fr" / "es" / "de"; not set = from the browser (Dutch → nl, French → fr, …, anything else → en).
const LANGS = { nl: "Nederlands", en: "English", fr: "Français", es: "Español", de: "Deutsch" };
const browserLang = () => { const b = (navigator.language || "").slice(0, 2).toLowerCase(); return LANGS[b] ? b : "en"; };
const lang = () => LANGS[prefs.lang] ? prefs.lang : browserLang();
// for dates and numbers (toLocaleDateString): Belgian Dutch, French and German, British English, Spanish
const LOCALES = { nl: "nl-BE", en: "en-GB", fr: "fr-BE", es: "es-ES", de: "de-BE" };
const locale = l => LOCALES[l || lang()] || "nl-BE";
const NUM = /\d+(?:[.,]\d+)*/g;   // also 1.250,50
const SKIP = "pre, textarea, input, script, style, noscript, [data-notr], .lyrics-text";
const ATTRS = ["placeholder", "title", "aria-label"];

let englishSet = null;
// what tr() itself produced (e.g. by a rule): seen again when it's on screen, it isn't "missing"
const made = new Set();
// texts already in the language on screen (e.g. a French text the app wrote itself): not "missing"
const englishText = () => englishSet || (englishSet = new Set([...Object.values(EN), ...(OWN[lang()] ? Object.values(OWN[lang()][0]) : [])]));
// collects what isn't translated yet (for tests: window.__i18nMissing)
const miss = t => (window.__i18nMissing = window.__i18nMissing || new Set()).add(t.replace(NUM, "{#}"));
// one piece of text: the dictionary (numbers as {#}), then the rules for texts with your own content in them,
// then a leading note name ("A pentatonisch mineur", "F#-snaar") or emoji ("🎸 Toonladders…") kept as it is
// and the rest translated; null if unknown
// Leading emoji on buttons become line icons (core/dom.js), so "✏️ Bewerken" shows as [icon] "Bewerken": the
// dictionary's "✏️ Bewerken" → "✏️ Edit" also answers for "Bewerken" → "Edit"
// per language: its dictionaries and rules, in order (French, Spanish, German: their own first, then English)
// (functions, not constants: i18n-en.js imports this file too, so EN may not exist yet when this file runs)
const OWN = { get fr() { return [FR, FR_RULES]; }, get es() { return [ES, ES_RULES]; }, get de() { return [DE, DE_RULES]; } };
const dicts = () => OWN[lang()] ? [OWN[lang()][0], EN] : [EN];
const rulesets = () => OWN[lang()] ? [OWN[lang()][1], EN_RULES] : [EN_RULES];
// French/Spanish/German texts that fell back to English (for tests: window.__i18nFallback)
const fellBack = t => (window.__i18nFallback = window.__i18nFallback || new Set()).add(t.replace(NUM, "{#}"));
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
  const ds = dicts();
  for (let i = 0; i < ds.length; i++) {
    const v = ds[i][k] != null ? ds[i][k] : bareDict(ds[i]).get(k);
    if (v != null) { if (i) fellBack(k); return v; }
  }
  return null;
}
function lookup(core) {
  if (dict(core) != null) return dict(core);
  const nums = core.match(NUM);
  const t = nums && dict(core.replace(NUM, "{#}"));
  if (t != null) { let i = 0; return t.replace(/\{#\}/g, () => nums[i++]); }
  for (const rules of rulesets()) for (const [re, fn] of rules) { const m = core.match(re); if (m) return fn(m, x => translate(x) ?? x); }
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
  parts.forEach((p, i) => { if (!(i % 2) && /[a-zà-ü]{2}/i.test(p) && lookup(p) == null && !englishText().has(p) && !englishText().has(p.replace(NUM, "{#}"))) miss(p); });
  return done.join("");
}

// ================= note names: C D E or do ré mi =================
// prefs.notes: "abc" / "do"; not set = by language: do ré mi for French and Spanish, and for a browser in Italian,
// Portuguese or another do-ré-mi language (the app itself is in English then). Only what is on screen changes: items,
// titles and options keep their letters. Notes, strings and scales change; chord symbols (Am, G7), keys of a chord
// progression and tabs stay letters. Two ways in:
//   note("F#")   for a note name shown on its own ("Fa♯"); anything that isn't a note name comes back as it is
//   NOTE_SPOTS   where a (Dutch) sentence names a note: "op de A-snaar", "A pentatonisch mineur", "Noten: A (1) · …"
// (a "b" on its own is a flat, never a note: "b3".) A name written as do ré mi starts with an invisible sign (WJ), so tr() can turn it back into its letter, look the
// sentence up in the dictionaries (which know letters), and write do ré mi again.
const DO_LANGS = ["fr", "es", "it", "pt", "ro", "ca", "gl", "ar", "el", "tr"];
const doremiDefault = () => DO_LANGS.includes(prefs.lang || (navigator.language || "").slice(0, 2).toLowerCase());
const doremi = () => prefs.notes ? prefs.notes === "do" : doremiDefault();
const WJ = "\u2060", DO = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
const LETTER = { do: "C", re: "D", "ré": "D", mi: "E", fa: "F", sol: "G", la: "A", si: "B" };
const doName = n => {
  const up = n[0].toUpperCase(), name = up === "D" && lang() === "fr" ? "Ré" : DO[up];
  return WJ + (n[0] === up ? name : name.toLowerCase()) + (n[1] === "#" ? "♯" : n[1] === "b" ? "♭" : "");
};
const note = s => doremi() ? String(s).replace(/^([A-G][#b]?|[ac-g]b?)(-?\d+)?$/, (m, n, oct) => doName(n) + (oct || "")) : s;
const N = "[A-G][#b]?", END = "(?![\\w#])";
const NOTE_SPOTS = [
  "(?<![\\w#])" + N + "(?= (?:(?:pentatonisch |harmonisch |arpeggio )?(?:majeur|mineur)(?: 7)?|blues|dorisch|mixolydisch|arpeggio dominant 7)(?:$|[),;.]| ·| en ))",   // A pentatonisch mineur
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
  const core = text.replace(/\u2060(Do|R[eé]|Mi|Fa|Sol|La|Si)([♯♭]?)/gi, (m, n, a) => {
    const l = LETTER[n.toLowerCase()], x = (n[0] === n[0].toLowerCase() ? l.toLowerCase() : l) + (a === "♯" ? "#" : a ? "b" : "");
    set.add(x); return x; });
  for (const r of NOTE_SPOTS) for (const m of core.match(r) || []) (m.match(NAMES_IN) || []).forEach(x => set.add(x));
  return { core, set };
}
const toDo = (text, set) => !set.size ? text : text.replace(/(?<![\p{L}\d#♯♭])([A-Ga-g][#b]?)(?![\p{L}#])/gu,
  (m, n, i) => set.has(n) && !(n[0] > "Z" && /['’]/.test(text[i + n.length] || "")) ? doName(n) : m);

function tr(text) {
  if (!text) return text;
  if (!doremi()) return trText(text);
  const { core, set } = toLetters(String(text));
  return set.size ? toDo(trText(core), set) : trText(text);
}
function trText(text) {
  if (lang() === "nl" || !text) return text;
  const s = String(text), lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = s.trim();
  if (!core || !/[a-zà-ü]/i.test(core)) return text;
  const out = translate(core);
  if (out == null) { if (!englishText().has(core) && !englishText().has(core.replace(NUM, "{#}")) && !made.has(core)) miss(core); return text; }
  made.add(out);
  return lead + out + trail;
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
  if ((lang() === "nl" && !doremi()) || observer) return;
  const nativeConfirm = window.confirm.bind(window), nativeAlert = window.alert.bind(window);
  window.confirm = m => nativeConfirm(tr(m));
  window.alert = m => nativeAlert(tr(m));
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
function setLang(l) { prefs.lang = l; savePrefs(); location.reload(); }
function setNotes(k) { prefs.notes = k; savePrefs(); location.reload(); }

export { ATTRS, LANGS, LOCALES, NUM, locale, SKIP, englishSet, englishText, lang, lookup, miss, note, doremi, observer, setLang, setNotes, setRawTitle, skip, startI18n, titleProp, tr, translate, translateNode };
