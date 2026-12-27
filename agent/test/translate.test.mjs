// Tests for the library translations, with fakes: no network, no database, no Claude calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIMITS, TARGETS, batches, claudeTranslator, clean, costOf, needs, run } from "../translate-library.mjs";
import { hasPage } from "../../app/library/pages.js";

const NOW = Date.UTC(2027, 0, 4), quiet = () => {};
const others = from => TARGETS.filter(l => l !== from);
function fakeDb(items, spent = 0) {
  const docs = Object.fromEntries(items.map(x => [x.id, structuredClone(x)]));
  return {
    docs, spentNow: () => spent,
    items: async () => structuredClone(Object.values(docs)),
    spent: async () => spent, addSpent: async (m, usd) => { spent += usd; },
    save: async (id, make) => {
      const d = docs[id], p = make(d ? structuredClone(d) : null);
      if (!p) return null;
      d.i18n = Object.assign({}, d.i18n, p.set); p.drop.forEach(l => delete d.i18n[l]); d.i18nAuto = p.auto;
      return p;
    }
  };
}
// a Claude that writes "<lang>:<title>"
const fake = (from = "en", usd = 0.01) => {
  const f = async list => { f.calls.push(list); return { usd, items: list.map(x => ({ n: x.n, from, translations: x.into.filter(l => l !== from).map(l => ({ lang: l, title: l + ":" + x.title, desc: x.desc && l + ":" + x.desc })) })) }; };
  f.calls = [];
  return f;
};
const go = (db, translate, more) => run(Object.assign({ db, translate, now: NOW, log: quiet }, more));

test("a new exercise gets every language but its own, once", async () => {
  const db = fakeDb([{ id: "a", instrument: "drums", title: "Double bass groove", desc: "Slowly" }]), t = fake("en");
  const sum = await go(db, t);
  assert.equal(sum.translations, TARGETS.length - 1);
  assert.deepEqual(Object.keys(db.docs.a.i18n).sort(), others("en").sort());
  assert.equal(db.docs.a.title, "Double bass groove");
  assert.ok(hasPage(db.docs.a, "en") && hasPage(db.docs.a, "pt") && !hasPage(db.docs.a, "ja"));
  await go(db, t);
  assert.equal(t.calls.length, 1, "nothing new: no call, no cost");
});

test("existing translations by hand stay, only the missing ones are asked", async () => {
  const hand = { title: "By hand", desc: "x" };
  const db = fakeDb([{ id: "a", title: "Rockbeat", desc: "Langzaam", i18n: { en: hand, de: hand, es: hand, fr: hand } }]), t = fake("nl");
  await go(db, t);
  assert.deepEqual(t.calls[0][0].into, ["nl", "pt", "it"]);
  assert.deepEqual(db.docs.a.i18n.en, hand);
  assert.equal(db.docs.a.i18n.nl, undefined, "not into its own language");
  assert.equal(db.docs.a.i18n.pt.title, "pt:Rockbeat");
});

test("the maker changes it: ours are made again, a corrected one isn't", async () => {
  const db = fakeDb([{ id: "a", title: "Old", desc: "" }]);
  await go(db, fake("en"));
  db.docs.a.i18n.fr = { title: "Corrected" };
  assert.deepEqual(needs(db.docs.a), [], "a correction alone is nothing to do");
  db.docs.a.title = "New";
  await go(db, fake("en"));
  assert.equal(db.docs.a.i18n.pt.title, "pt:New");
  assert.equal(db.docs.a.i18n.fr.title, "Corrected");
  // rewritten in Dutch: the old Dutch translation goes
  db.docs.a.title = "Nieuw";
  await go(db, fake("nl"));
  assert.equal(db.docs.a.i18n.nl, undefined);
  assert.equal(db.docs.a.i18n.en.title, "en:Nieuw");
});

test("changed while Claude was busy: nothing is written", async () => {
  const db = fakeDb([{ id: "a", title: "One", desc: "" }]), t = fake("en");
  await go(db, async list => { db.docs.a.title = "Two"; return t(list); });
  assert.equal(db.docs.a.i18n, undefined);
  assert.ok(needs(db.docs.a).length);
});

test("bad answers are refused and not asked for ever", async () => {
  const x = { title: "Fill", desc: "Slow" };
  assert.equal(clean({ title: "x".repeat(81), desc: "a" }, x), null);
  assert.equal(clean({ title: "a", desc: "" }, x), null);
  assert.equal(clean({ title: "a", desc: "see evil.com" }, x), null);
  assert.deepEqual(clean({ title: " a ", desc: "b" }, x), { title: "a", desc: "b" });
  assert.deepEqual(clean({ title: "a", desc: "" }, { title: "Fill", desc: "" }), { title: "a" });
  const db = fakeDb([Object.assign({ id: "a" }, x)]);
  let calls = 0;
  const bad = async () => { calls++; return { items: null, usd: 0.01, why: "max_tokens" }; };
  for (let i = 0; i < 6; i++) await go(db, bad);
  assert.equal(calls, LIMITS.tries);
  db.docs.a.title = "Another fill";
  assert.ok(needs(db.docs.a).length, "changed: a new chance");
});

test("the monthly budget, the limit and a dry run", async () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ id: "x" + i, title: "Groove " + i, desc: "" }));
  const db = fakeDb(many, LIMITS.usdPerMonth - 1.5), t = fake("en", 1);
  const sum = await go(db, t);
  assert.equal(t.calls.length, 2, "stops once the budget is used");
  assert.equal(sum.waiting, 40 - 2 * LIMITS.perCall);
  const t2 = fake("en");
  await go(fakeDb(many), t2, { limit: 3 });
  assert.equal(t2.calls.flat().length, 3);
  const dry = fakeDb(many);
  assert.equal((await go(dry, null, { dry: true })).waiting, 40);
  assert.equal(dry.docs.x0.i18nAuto, undefined);
  assert.ok(batches([{ title: "a", desc: "x".repeat(900) }, { title: "b", desc: "x".repeat(900) }, { title: "c", desc: "x".repeat(900) }, { title: "d", desc: "x".repeat(900) }]).length === 2);
});

test("Claude out of reach: stops, counts nothing against the exercises", async () => {
  const db = fakeDb(Array.from({ length: 40 }, (_, i) => ({ id: "x" + i, title: "Groove " + i, desc: "" })));
  let calls = 0;
  const sum = await go(db, async () => { calls++; throw Object.assign(new Error("x"), { status: 529 }); });
  assert.equal(calls, 2);
  assert.ok(sum.error);
  assert.equal(db.docs.x0.i18nAuto, undefined);
});

test("the call to Claude: fixed answer shape, an answer cut off isn't used, the cost is counted", async () => {
  let sent;
  const client = r => ({ beta: { messages: { create: async p => { sent = p; return r; } } } });
  const usage = { input_tokens: 1000, output_tokens: 1000 };
  const ok = await claudeTranslator(client({ stop_reason: "end_turn", usage, content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"items":[]}' }] }))([{ n: 0 }]);
  assert.deepEqual(ok.items, []);
  assert.equal(sent.output_config.format.type, "json_schema");
  assert.equal(sent.tools, undefined);
  assert.equal(ok.usd.toFixed(3), "0.024");
  assert.equal(costOf({}), 0);
  assert.equal((await claudeTranslator(client({ stop_reason: "max_tokens", usage, content: [] }))([])).items, null);
});
