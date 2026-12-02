import { prefs, savePrefs } from "./dom.js";
import { EN, EN_RULES } from "./i18n-en.js";

// ================= language =================
// The app is written in Dutch. For English, a layer on top of the page translates what is shown, using one
// dictionary (core/i18n-en.js, Dutch text → English). Numbers in a text don't need their own entries:
// "Lukt op 80" is looked up as "Lukt op {#}" and the numbers go back in, in order.
// What you write yourself is never translated: inputs, textareas, tabs/lyrics (<pre>), and anything inside
// [data-notr]. Text that isn't in the dictionary stays Dutch (window.__i18nMissing collects it, for tests).
// prefs.lang: "nl" / "en"; not set = from the browser (Dutch → nl, anything else → en).
const LANGS = { nl: "Nederlands", en: "English" };
const lang = () => LANGS[prefs.lang] ? prefs.lang : /^nl\b/i.test(navigator.language || "") ? "nl" : "en";
const NUM = /\d+(?:[.,]\d+)?/g;
const SKIP = "pre, textarea, input, script, style, [data-notr], .lyrics-text";
const ATTRS = ["placeholder", "title", "aria-label"];

let englishSet = null;
const englishText = () => englishSet || (englishSet = new Set(Object.values(EN)));
// collects what isn't translated yet (for tests: window.__i18nMissing)
const miss = t => (window.__i18nMissing = window.__i18nMissing || new Set()).add(t.replace(NUM, "{#}"));
// one piece of text: the dictionary (numbers as {#}), then the rules for texts with your own content in them,
// then a leading note name ("A pentatonisch mineur", "F#-snaar") or emoji ("🎸 Toonladders…") kept as it is
// and the rest translated; null if unknown
// Leading emoji on buttons become line icons (core/dom.js), so "✏️ Bewerken" shows as [icon] "Bewerken": the
// dictionary's "✏️ Bewerken" → "✏️ Edit" also answers for "Bewerken" → "Edit"
let bare = null;
function bareDict() {
  if (bare) return bare;
  bare = new Map();
  const re = /^[^\p{L}\d{]+\s+(.+)$/u;
  for (const [k, v] of Object.entries(EN)) { const m = k.match(re), w = String(v).match(re); if (m && w && EN[m[1]] == null && !bare.has(m[1])) bare.set(m[1], w[1]); }
  return bare;
}
const dict = k => EN[k] != null ? EN[k] : bareDict().get(k);
function lookup(core) {
  if (dict(core) != null) return dict(core);
  const nums = core.match(NUM);
  const t = nums && dict(core.replace(NUM, "{#}"));
  if (t != null) { let i = 0; return t.replace(/\{#\}/g, () => nums[i++]); }
  for (const [re, fn] of EN_RULES) { const m = core.match(re); if (m) return fn(m, x => translate(x) ?? x); }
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
  parts.forEach((p, i) => { if (!(i % 2) && /[a-zà-ü]{2}/i.test(p) && lookup(p) == null) miss(p); });
  return done.join("");
}
function tr(text) {
  if (lang() === "nl" || !text) return text;
  const s = String(text), lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = s.trim();
  if (!core || !/[a-zà-ü]/i.test(core)) return text;
  const out = translate(core);
  if (out == null) { if (!englishText().has(core)) miss(core); return text; }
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
  if (lang() === "nl" || observer) return;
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
}
function setLang(l) { prefs.lang = l; savePrefs(); location.reload(); }

export { ATTRS, LANGS, NUM, SKIP, englishSet, englishText, lang, lookup, miss, observer, setLang, setRawTitle, skip, startI18n, titleProp, tr, translate, translateNode };
