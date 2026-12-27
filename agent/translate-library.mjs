// Translations of the library's exercises (title and explanation) into the languages every exercise should have.
// A weekly Claude session writes them (agent/TRANSLATE.md is its instruction); this script says what's missing, checks
// the result and saves it:
//   node translate-library.mjs list            what still needs translating, as JSON (public library, no key needed)
//   node translate-library.mjs check           checks translations.json against the library, writes nothing
//   node translate-library.mjs apply           saves translations.json in Firestore; .github/workflows/library-translations.yml
//                                              runs this with FIREBASE_SERVICE_ACCOUNT (admin access, bypasses the rules)
//
// translations.json: [{ id, src, from, translations: [{ lang, title, desc }] }], id and src as `list` gave them.
// On library/<id> it writes
//   i18n.<lang>  { title, desc }   what the app and the public pages show (core/library.js, library/pages.js)
//   i18nAuto     { from, src, made: { <lang>: hash }, tries }
//                from = the language it was written in, src = hash of the words that were translated, made = which
//                translations are ours. Someone changed one by hand (🌐 Vertalingen)? Then its hash no longer matches
//                and it's never touched again. The maker changed the exercise? Then ours are made again.
// GitHub's logs are public: `apply` prints only counts.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { LANGS } from "./lib.mjs";

// the languages every exercise gets; add one here and the next run fills it in everywhere
export const TARGETS = ["nl", "en", "es", "pt", "fr", "de", "it"];
export const PER_RUN = 150;   // exercises in one `list`; the rest waits for the next week
export const TRIES = 3;       // an exercise whose translations keep being refused is left alone until it changes
const FILE = new URL("./translations.json", import.meta.url);

const hash = (...parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
export const srcHash = x => hash(x.title || "", x.desc || "");
export const madeHash = t => hash((t || {}).title || "", (t || {}).desc || "");

// which languages this exercise still needs ([] = nothing to do)
export function needs(x) {
  const i18n = x.i18n || {}, auto = x.i18nAuto || {}, same = auto.src === srcHash(x);
  if (!x.title || (same && (auto.tries || 0) >= TRIES)) return [];
  return TARGETS.filter(l => {
    if (same && l === auto.from) return false;                         // written in this language
    const t = i18n[l];
    if (!t || !(t.title || t.desc)) return true;
    return !same && (auto.made || {})[l] === madeHash(t);              // ours, of words that changed since
  });
}

// ---------- checks on the answer ----------
const LINK = /https?:|www\.|\b[\w-]+\.(com|net|org|io|app|ru|cn|me|link|xyz)\b/i;
// a usable translation, or null: the app's own limits, an explanation only (and always) if there is one, no new links
export function clean(t, x) {
  const title = String((t || {}).title || "").trim(), desc = String((t || {}).desc || "").trim();
  if (!title || title.length > 80 || desc.length > 1000 || !desc !== !String(x.desc || "").trim()) return null;
  if (LINK.test(title + " " + desc) && !LINK.test(x.title + " " + (x.desc || ""))) return null;
  return desc ? { title, desc } : { title };
}

// what to write on the exercise as it is now (cur), after an answer about the words with this hash (src). null = they
// changed meanwhile: next time. { set: { lang: {title, desc} }, drop: [lang], auto }
export function patchFor(cur, src, answer) {
  if (!cur || srcHash(cur) !== src) return null;
  const old = cur.i18nAuto || {}, made = Object.assign({}, old.made), want = needs(cur), set = {}, drop = [];
  const from = answer ? answer.from : old.src === src ? old.from : undefined;
  for (const t of (answer && answer.translations) || []) {
    if (!want.includes(t.lang) || t.lang === from) continue;
    const c = clean(t, cur);
    if (c) { set[t.lang] = c; made[t.lang] = madeHash(c); }
  }
  // rewritten in another language: our old translation into that language makes way for the maker's own words
  if (from && want.includes(from) && (cur.i18n || {})[from]) { drop.push(from); delete made[from]; }
  const left = want.filter(l => l !== from && !set[l]);
  // still ours but out of date: gone, rather than words that no longer fit
  for (const l of left) if ((cur.i18n || {})[l]) { drop.push(l); delete made[l]; }
  const auto = { src, made, tries: left.length ? (old.src === src ? old.tries || 0 : 0) + 1 : 0 };
  if (from) auto.from = from;
  return { set, drop, auto, left };
}

// ---------- Firestore (admin) ----------
export async function firestoreDb() {
  const { initializeApp, cert } = await import("firebase-admin/app");
  const { getFirestore, FieldValue } = await import("firebase-admin/firestore");
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const fs = getFirestore();
  return {
    // reads it again and writes in one go, so an edit made meanwhile is never overwritten
    async save(id, make) {
      const ref = fs.collection("library").doc(id);
      return fs.runTransaction(async tx => {
        const d = await tx.get(ref), p = make(d.exists ? d.data() : null);
        if (!p) return null;
        const u = { i18nAuto: p.auto };
        for (const l in p.set) u["i18n." + l] = p.set[l];
        for (const l of p.drop) u["i18n." + l] = FieldValue.delete();
        tx.update(ref, u);
        return p;
      });
    }
  };
}

// ---------- the public library (what anyone can see; no key) ----------
export const fromFs = v => !v || "nullValue" in v ? null : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)]))
  : "arrayValue" in v ? (v.arrayValue.values || []).map(fromFs) : "integerValue" in v ? Number(v.integerValue) : Object.values(v)[0];
export async function publicItems() {
  const cfg = readFileSync(new URL("../app/firebase-config.js", import.meta.url), "utf8"), of = k => cfg.match(new RegExp(k + ': "([^"]+)"'))[1];
  const r = await fetch("https://firestore.googleapis.com/v1/projects/" + of("projectId") + "/databases/(default)/documents:runQuery?key=" + of("apiKey"), {
    method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "library" }],
      where: { fieldFilter: { field: { fieldPath: "hidden" }, op: "EQUAL", value: { booleanValue: false } } } } }) });
  if (!r.ok) throw new Error("library query: " + r.status);
  return (await r.json()).filter(x => x.document).map(x => Object.assign(fromFs({ mapValue: x.document }), { id: x.document.name.split("/").pop() }));
}

// ---------- list, check, apply ----------
export function listOf(items) {
  const open = items.filter(x => (x.reports || 0) < 3 && needs(x).length);
  return { waiting: Math.max(0, open.length - PER_RUN), items: open.slice(0, PER_RUN).map(x =>
    ({ id: x.id, src: srcHash(x), instrument: x.instrument, title: x.title, desc: x.desc || "", into: needs(x) })) };
}

// the file in the right shape, or an error
export function readAnswers(text) {
  const list = JSON.parse(text);
  if (!Array.isArray(list) || list.length > 1000) throw new Error("translations.json: not a list");
  for (const a of list) if (!a || !/^[\w-]{1,60}$/.test(a.id) || !/^[0-9a-f]{16}$/.test(a.src) || ![...LANGS, "other"].includes(a.from) || !Array.isArray(a.translations))
    throw new Error("translations.json: an exercise without a good id, src, from or translations");
  return list;
}

export async function apply({ db, answers, log = console.log }) {
  const sum = { exercises: 0, translations: 0, incomplete: 0, changed: 0 };
  for (const a of answers) {
    const p = await db.save(a.id, cur => patchFor(cur, a.src, a));
    if (!p) { sum.changed++; continue; }
    const n = Object.keys(p.set).length;
    if (n) { sum.exercises++; sum.translations += n; }
    if (p.left.length) sum.incomplete++;
  }
  log("translated:", sum.exercises, "exercises,", sum.translations, "translations · incomplete:", sum.incomplete, "· changed or gone meanwhile:", sum.changed);
  return sum;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const what = process.argv[2];
  if (what === "list") console.log(JSON.stringify(listOf(await publicItems()), null, 1));
  else if (what === "check") {
    const now = Object.fromEntries((await publicItems()).map(x => [x.id, x])), answers = readAnswers(readFileSync(FILE, "utf8"));
    let bad = 0;
    for (const a of answers) {
      const p = patchFor(now[a.id], a.src, a);
      if (!p || p.left.length) { bad++; console.log(a.id, p ? "missing or refused: " + p.left.join(" ") : "changed or gone"); }
    }
    console.log(answers.length, "exercises checked,", bad, "with a problem");
    if (bad) process.exitCode = 1;
  } else if (what === "apply") await apply({ db: await firestoreDb(), answers: readAnswers(readFileSync(FILE, "utf8")) });
  else { console.error("list, check or apply"); process.exitCode = 1; }
}
