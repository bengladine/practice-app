// Finds texts in the app's code that have no translation in one of the dictionaries (app/core/i18n-<language>.js).
// Usage: node tools/check-i18n.mjs   (also run by agent/test/i18n.test.mjs, so by GitHub on every change to app/)
// It reads the code itself, not the screen, so a text on a screen nobody opened is found too. (tools/ui-check/i18n-check.mjs
// does the opposite: it opens screens and sees what stayed Dutch.)
// A text put together from pieces ("Stap " + n + " van " + m) is tried with a few likely values in the holes: a number, a
// note, a title, a date… Missing? Add it with tools/add-i18n.mjs. Isn't it a text for the screen? Add it to IGNORE below.
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const acorn = createRequire(new URL("../agent/package.json", import.meta.url))("acorn");
const APP = new URL("../app/", import.meta.url), H = "\u0001";
const LANGS = ["en", "fr", "es", "de", "pt", "it", "pl", "ru", "ar", "tr", "id", "uk", "ja", "ko", "zh", "sv", "da", "no", "fi", "cs", "ro", "hu", "el"];
const DIRS = ["", "core/", "screens/", "modules/", "guitar/", "piano/", "cello/", "voice/", "library/"];

// code, not text: names inside the data, addresses, CSS classes
const CODE = new Set(["pa-leerling", "leerling", "leraar", "noten", "oefening", "tik", "huiswerk", "over", "les", "noot", "alle", "op", "op-neer", "geen", "eerste", "en", "de", "op het gehoor"]);
// the same in every language
const SAME = new Set(["Practime", "Practime · practime.app", "Nederlands", "English", "Français", "Español", "Deutsch", "Português", "Italiano", "Polski", "Русский", "العربية", "Türkçe", "Bahasa Indonesia", "Українська", "日本語", "한국어", "简体中文", "Svenska", "Dansk", "Norsk", "Suomi", "Čeština", "Română", "Magyar", "Ελληνικά", "⬇︎ CSV"]);
// what a helper or a name from another file puts in a text
const KNOWN = { APP_NAME: ["Practime"], APP_ICON: [""], eur: ["€25"], balanceText: ["€25"], tuningSuffix: ["", " · Drop D"], vName: ["Snare"], 
  pulseText: ["B (Snare) speelt op de tel, 3/4, 2× per maat."], anchorText: [""], primaries: ["in G: G, C, D"] };
// file → texts that stay as they are (true: the whole file or a function's texts are data, demo songs, or for the owner only)
const IGNORE = [
  [/^core\/library\.js$/, /^(?!Je |Deel).*/s, 170, 225],              // the demo library, written per language
  [/^core\/store\.js$/, /./s, 66, 76], [/^screens\/ideas\.js$/, /./s, 120, 140],   // demo ideas
  [/^main\.js$/, /./s, 110, 150],                                     // the demo song, per language
  [/^guitar\/sheets\.js$/, /./s, 200, 420],                           // song texts and titles
  [/^core\/store\.js$/, /^(Om de app te kunnen delen|.* voor leraren: )/s], [/^screens\/(teacher-invite|pilot)\.js$/, /./s],   // only the owner sees these
  [/^modules\/pitch-match\.js$/, /-snaar, /s], [/^voice\/data\.js$/, /^‘/s],   // only inside a longer sentence, which has its own rule
  [/^main\.js$/, /^(Firebase laden|je liedjes ophalen)$/],              // where the start-up is, for an error report
  [/^screens\/write\.js$/, /^Oefening[^ ]*( – maat .*)?$/s, 140, 155],   // a title in the student's language, picked there
  [/^modules\/scale\.js$/, /neer \(\u0001\)$/s], [/^piano\/abc\.js$/, /^(\u0001 (aan|uit)|🔊 Tik)$/s], [/^screens\/teacher\.js$/, /^\(ook uit/],   // the whole texts are in the dictionaries
  [/^screens\/forms\.js$/, /^\[Intro\]\ne\|/],                         // an example of a tab
  [/./, /^(Nieuw: \u0001|Sticking ·)$/s],                              // the names that follow are looked up whole
  [/^core\/homework\.js$/, /^(Lição de casa|Zadanie|Задание|واجب)$/],                        // a homework's title, in the student's language
  [/^screens\/teacher\.js$/, /^(Hoi|Hi|Hallo|Salut|Hola|Oi,|Ciao|Cześć|Привет|مرحبًا) .*(link|ссылку|الرابط)|^(en|de)$/is]   // the invite, written per language
];
const DUTCH = /(^|[^\p{L}])(de|het|een|je|jij|jouw|en|of|niet|geen|met|van|voor|op|is|zijn|wordt|kan|hier|deze|dit|nog|naar|bij|als|maar|ook|om|te|er|alle|elke|nieuwe|laden|zoek|kies|tik|speel|uit|aan|over|heb|hebt|noot|noten|snaar|goed|mis|dagen|dag|weken|week|maand|keer|minuten|leerling|leraar|les|huiswerk|oefening|gevonden|bewaard|verwijderd|mislukt|verstuurd|vandaag|gisteren|morgen|klaar|sluiten|opslaan|delen|laatste|eerste|volgende)(?![\p{L}])/iu;
const FILLS = ["7", "A", "Xyzzy", "3 jan", "7 dagen", "3:05", "2/4", "C2", "Practime", "snare", "B (Snare)"];

// just enough of a browser to load core/i18n.js
export function fakeBrowser() {
  const node = () => ({ setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, classList: { add() {}, remove() {}, toggle() {} }, append() {}, style: {} });
  const mem = {}, g = globalThis;
  g.localStorage = g.sessionStorage = { getItem: k => mem[k] ?? null, setItem(k, v) { mem[k] = v; }, removeItem(k) { delete mem[k]; } };
  g.location = { search: "", pathname: "/", href: "http://x/", hash: "" };
  Object.defineProperty(g, "navigator", { value: { language: "nl", userAgent: "" }, configurable: true });
  g.document = { getElementById: () => null, createElement: node, querySelector: () => null, querySelectorAll: () => [], documentElement: node(), addEventListener() {} };
  g.window = g; g.addEventListener = () => {}; g.matchMedia = () => ({ matches: false, addEventListener() {} });
}

// an expression → the texts it can become, with H for what isn't known (consts: the texts this file gave a name)
let consts = new Map(), depth = 0;
function texts(n) {
  if (!n) return [H];
  if (n.type === "Identifier") {
    if (KNOWN[n.name]) return KNOWN[n.name];
    const c = consts.get(n.name);
    if (!c || depth > 3) return [H];
    depth++; const out = texts(c); depth--; return out;
  }
  if (n.type === "CallExpression") {
    if (n.callee.property && n.callee.property.name === "toLowerCase") return texts(n.callee.object).map(x => x.toLowerCase());
    return KNOWN[n.callee.name] || [H];
  }
  if (n.type === "Literal") return [typeof n.value === "string" || typeof n.value === "number" ? String(n.value) : H];
  if (n.type === "TemplateLiteral") {
    let out = [""];
    n.quasis.forEach((q, i) => { out = out.map(x => x + q.value.cooked); if (n.expressions[i]) out = out.flatMap(x => texts(n.expressions[i]).map(y => x + y)).slice(0, 24); });
    return out;
  }
  if (n.type === "BinaryExpression" && n.operator === "+") return texts(n.left).flatMap(a => texts(n.right).map(b => a + b)).slice(0, 24);
  if (n.type === "ConditionalExpression") return [...texts(n.consequent), ...texts(n.alternate)];
  if (n.type === "LogicalExpression") return [...texts(n.left), ...texts(n.right)];
  return [H];
}
const isText = n => ["Literal", "TemplateLiteral", "ConditionalExpression", "LogicalExpression"].includes(n.type) || (n.type === "BinaryExpression" && n.operator === "+");

export function collect() {
  const found = new Map();
  for (const d of DIRS) for (const f of readdirSync(new URL(d || ".", APP))) {
    if (!f.endsWith(".js") || /^(i18n|sw|firebase|push|snow|jingle)/.test(f)) continue;
    const file = d + f;
    const add = (t, line, sure) => {
      const s = t.trim();
      if (!/\p{L}{2}/u.test(s) || found.has(s) || CODE.has(s) || SAME.has(s) || /^(#\/|\.\/|https?:)|\?\w+=/.test(s) || /[{}<>].*=/.test(s)) return;
      if (!sure && !DUTCH.test(s.replaceAll(H, " "))) return;
      if (IGNORE.some(([r, x, a, b]) => r.test(file) && x.test(s) && (a == null || (line >= a && line <= b)))) return;
      found.set(s, file + ":" + line);
    };
    const walk = (n, skip, sure) => {
      if (!n || typeof n.type !== "string" || /^(Import|Export)/.test(n.type)) return;
      const line = n.loc.start.line;
      // a text per language ({ en: "Homework ", fr: "Devoirs ", … }): written out, not looked up
      if (n.type === "ObjectExpression" && ["en", "fr", "de"].every(l => n.properties.some(p => p.key && p.key.name === l))) return;
      if (n.type === "CallExpression") {
        const name = n.callee.name || (n.callee.property && n.callee.property.name);
        // el(tag, attributes, ...what is on screen): not inside [data-notr]
        if (n.arguments.some(a => a.type === "ObjectExpression" && a.properties.some(p => p.key && p.key.value === "data-notr" && p.value.type === "Literal"))) skip = true;
        if (n.callee.property && /^(log|warn|error|querySelector|querySelectorAll|test|match|replace|includes|startsWith|setItem|getItem)$/.test(name)) {
          n.arguments.forEach(a => { if (!/Literal|Binary/.test(a.type)) walk(a, skip); });
          return walk(n.callee, skip);
        }
        walk(n.callee, skip);
        return n.arguments.forEach((a, i) => walk(a, skip, (n.callee.name === "el" && i >= 2) || (["toast", "ask", "askText", "showCopy", "overlay", "field"].includes(n.callee.name) && i === 0)));
      }
      if (n.type === "NewExpression" && /Error|RegExp/.test(n.callee.name || "")) return;
      if (n.type === "Property") {
        const key = n.key.name || n.key.value;
        if (["class", "style", "id", "href", "type"].includes(key)) return;
        // a module's name is shown as "Nieuw: …" and "Bewerken: …"
        if (key === "formName" && n.value.type === "Literal") return ["Nieuw: ", "Bewerken: "].forEach(p => add(p + n.value.value, line, true));
        return walk(n.value, skip, ["placeholder", "title", "aria-label", "addLabel", "yes", "no"].includes(key));
      }
      if (isText(n)) {
        if (!skip) for (const t of texts(n)) add(t, line, sure);
        // conditions and calls inside still hold texts of their own
        const inner = x => {
          if (!x || typeof x.type !== "string" || x.type === "Literal") return;
          if (x.type === "ConditionalExpression") { walk(x.test, skip); inner(x.consequent); inner(x.alternate); }
          else if (x.type === "BinaryExpression" || x.type === "LogicalExpression") { inner(x.left); inner(x.right); }
          else if (x.type === "TemplateLiteral") x.expressions.forEach(inner);
          else walk(x, skip);
        };
        return inner(n);
      }
      for (const k in n) {
        if (k === "loc" || k === "key") continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach(x => walk(x, skip)); else if (v && typeof v.type === "string") walk(v, skip);
      }
    };
    const tree = acorn.parse(readFileSync(new URL(file, APP), "utf8"), { ecmaVersion: "latest", sourceType: "module", locations: true });
    consts = new Map();
    const names = n => {   // const x = "text": only when the file has one x
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(names);
      if (n.type === "VariableDeclarator" && n.id.type === "Identifier") consts.set(n.id.name, !consts.has(n.id.name) && n.init && isText(n.init) ? n.init : null);
      for (const k in n) if (k !== "loc") names(n[k]);
    };
    names(tree);
    tree.body.forEach(n => walk(n, false));
  }
  return found;
}

// every way to fill the holes (many holes: the same value everywhere, or numbers with one title)
function* filled(s) {
  const n = s.split(H).length - 1;
  if (!n) return yield s;
  const put = v => { let i = 0; return s.replaceAll(H, () => v[i++]); };
  const total = FILLS.length ** Math.min(n, 3);
  for (let k = 0; k < total; k++) { const v = []; for (let i = 0, x = k; i < n; i++) { v.push(FILLS[x % FILLS.length]); if (i < 2) x = Math.floor(x / FILLS.length); } yield put(v); }
}

// [{ text, at, langs }]: the texts without a translation
export async function missing() {
  if (!globalThis.document) fakeBrowser();
  const { translate, loadLang } = await import(new URL("core/i18n.js", APP)), { prefs } = await import(new URL("core/dom.js", APP));
  for (const l of LANGS) await loadLang(l);
  const found = collect(), out = [], was = prefs.lang;
  const own = x => !FILLS.includes(x) && !FILLS.some(f => f.replace(/\d+/g, "{#}") === x);
  for (const [s, at] of found) {
    const langs = LANGS.filter(l => {
      prefs.lang = l;
      for (const t of filled(s)) {
        window.__i18nMissing = new Set();
        if (translate(t.trim()) != null && ![...window.__i18nMissing].some(own)) return false;
      }
      return true;
    });
    if (langs.length) out.push({ text: s.replaceAll(H, "…"), at, langs });
  }
  prefs.lang = was;
  return { total: found.size, list: out };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { total, list } = await missing();
  for (const x of list) console.log(x.at + (x.langs.length < LANGS.length ? " [" + x.langs + "]" : "") + "  " + JSON.stringify(x.text));
  console.log(list.length + " of " + total + " texts have no translation");
  process.exit(list.length ? 1 : 0);
}
