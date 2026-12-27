// Tests for the library translations, with fakes: no network, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PER_RUN, TARGETS, TRIES, apply, clean, listOf, needs, readAnswers, srcHash } from "../translate-library.mjs";
import { hasPage } from "../../app/library/pages.js";

function fakeDb(...items) {
  const docs = Object.fromEntries(items.map(x => [x.id, structuredClone(x)]));
  return { docs, save: async (id, make) => {
    const d = docs[id], p = make(d ? structuredClone(d) : null);
    if (!p) return null;
    d.i18n = Object.assign({}, d.i18n, p.set); p.drop.forEach(l => delete d.i18n[l]); d.i18nAuto = p.auto;
    return p;
  } };
}
// answers for what's on the list: "<lang>:<title>"
const answers = (db, from) => readAnswers(JSON.stringify(listOf(Object.values(db.docs)).items.map(x => ({ id: x.id, src: x.src, from,
  translations: x.into.filter(l => l !== from).map(l => ({ lang: l, title: l + ":" + x.title, desc: x.desc && l + ":" + x.desc })) }))));
const go = (db, from, list = answers(db, from)) => apply({ db, answers: list, log: () => {} });

test("a new exercise gets every language but its own, once", async () => {
  const db = fakeDb({ id: "a", title: "Double bass groove", desc: "Slowly" });
  assert.equal((await go(db, "en")).translations, TARGETS.length - 1);
  assert.equal(db.docs.a.i18n.en, undefined);
  assert.equal(db.docs.a.title, "Double bass groove");
  assert.ok(hasPage(db.docs.a, "en") && hasPage(db.docs.a, "pt") && !hasPage(db.docs.a, "ja"));
  assert.deepEqual(listOf(Object.values(db.docs)).items, []);
});

test("translations by hand stay, only the missing ones are asked", async () => {
  const hand = { title: "By hand", desc: "x" };
  const db = fakeDb({ id: "a", title: "Rockbeat", desc: "Langzaam", i18n: { en: hand, de: hand, es: hand, fr: hand } });
  assert.deepEqual(needs(db.docs.a), ["nl", "pt", "it"]);
  const list = answers(db, "nl");
  list[0].translations.push({ lang: "en", title: "Not asked", desc: "x" });
  await go(db, "nl", list);
  assert.deepEqual(db.docs.a.i18n.en, hand);
  assert.equal(db.docs.a.i18n.nl, undefined);
  assert.equal(db.docs.a.i18n.pt.title, "pt:Rockbeat");
});

test("the maker changes it: ours are made again, a corrected one isn't", async () => {
  const db = fakeDb({ id: "a", title: "Old", desc: "" });
  await go(db, "en");
  db.docs.a.i18n.fr = { title: "Corrected" };
  assert.deepEqual(needs(db.docs.a), []);
  db.docs.a.title = "New";
  await go(db, "en");
  assert.equal(db.docs.a.i18n.pt.title, "pt:New");
  assert.equal(db.docs.a.i18n.fr.title, "Corrected");
  // rewritten in Dutch: the old Dutch translation goes
  db.docs.a.title = "Nieuw";
  await go(db, "nl");
  assert.equal(db.docs.a.i18n.nl, undefined);
  assert.equal(db.docs.a.i18n.en.title, "en:Nieuw");
});

test("changed or deleted meanwhile: nothing is written", async () => {
  const db = fakeDb({ id: "a", title: "One", desc: "" }), list = answers(db, "en");
  db.docs.a.title = "Two";
  assert.equal((await go(db, "en", [...list, { ...list[0], id: "gone" }])).changed, 2);
  assert.equal(db.docs.a.i18n, undefined);
});

test("bad translations are refused and not asked for ever", async () => {
  const x = { id: "a", title: "Fill", desc: "Slow" }, db = fakeDb(x);
  assert.equal(clean({ title: "x".repeat(81), desc: "a" }, x), null);
  assert.equal(clean({ title: "a", desc: "" }, x), null);
  assert.equal(clean({ title: "a", desc: "see evil.com" }, x), null);
  assert.deepEqual(clean({ title: " a ", desc: "b" }, x), { title: "a", desc: "b" });
  assert.deepEqual(clean({ title: "a", desc: "" }, { title: "Fill", desc: "" }), { title: "a" });
  const bad = [{ id: "a", src: srcHash(x), from: "en", translations: [{ lang: "pt", title: "", desc: "" }] }];
  for (let i = 0; i < TRIES; i++) { assert.ok(needs(db.docs.a).length); await go(db, "en", bad); }
  assert.deepEqual(needs(db.docs.a), []);
  db.docs.a.title = "Another fill";
  assert.ok(needs(db.docs.a).length, "changed: a new chance");
});

test("the list: not reported away, not too many at once; the file must have the right shape", () => {
  const many = Array.from({ length: PER_RUN + 5 }, (_, i) => ({ id: "x" + i, title: "Groove " + i, desc: "" }));
  assert.equal(listOf(many).items.length, PER_RUN);
  assert.equal(listOf(many).waiting, 5);
  assert.equal(listOf([{ id: "a", title: "Bad", reports: 3 }]).items.length, 0);
  for (const b of ["{}", '[{"id":"a/b","src":"0123456789abcdef","from":"en","translations":[]}]', '[{"id":"a","src":"x","from":"en","translations":[]}]',
    '[{"id":"a","src":"0123456789abcdef","from":"xx","translations":[]}]']) assert.throws(() => readAnswers(b));
});
