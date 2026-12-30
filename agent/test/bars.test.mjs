import { test } from "node:test";
import assert from "node:assert/strict";
import { barsOf, comesOut, fitOf, flipJoin, groupName, groupOk, groupsOf, hasChoice, isApart } from "../../app/modules/bars.js";

const five = { groove: "TimeSig=4/4&Measures=5&H=|" };
test("bars together or one by one: the teacher's choice, unless the student switched", () => {
  assert.equal(barsOf(five.groove), 5);
  assert.equal(isApart(five, {}), false);
  assert.equal(isApart({ ...five, apart: true }, {}), true);
  assert.equal(isApart({ ...five, apart: true }, { apart: false }), false);
  assert.equal(isApart({ ...five, apart: true }, { apart: null }), true);
  assert.equal(isApart({ groove: "Measures=1", apart: true }, { apart: true }), false);
});
test("one beat repeats under whole riffs", () => {
  const f = fitOf({ apart: true, bars: [3], riff: 2, at: 6 });
  assert.deepEqual(f.drums.map(d => d.n), [3, 3, 3, 3]);
  assert.deepEqual(f.riff.map(r => [r.bars, r.whole, r.on]), [[2, true, false], [2, true, true]]);
  for (const riff of [1, 2, 3, 4, 8]) assert.ok(fitOf({ apart: true, bars: [1], riff }).riff.every(r => r.whole));
});
test("five bars and a riff of two: the second round starts halfway the riff", () => {
  const bars = [1, 2, 3, 4, 5], w = at => fitOf({ bars, riff: 2, at }).riff.map(r => r.bars);
  assert.deepEqual(w(0), [2, 2, 1]);
  assert.deepEqual(w(5), [1, 2, 2]);
  assert.equal(fitOf({ bars, riff: 2 }).again, 10);
  assert.ok(fitOf({ bars: [1, 2, 3, 4], riff: 2 }).riff.every(r => r.whole));
  assert.deepEqual(fitOf({ bars: [1, 2], riff: 4, at: 2 }).drums.map(d => d.n + (d.on ? "*" : "")), ["1", "2", "1*", "2"]);
});
test("bars in groups: 1 to 3 together, 4 and 5 on their own", () => {
  assert.deepEqual(groupsOf(5, true), [[1], [2], [3], [4], [5]]);
  assert.deepEqual(groupsOf(5, "1,4,5"), [[1, 2, 3], [4], [5]]);
  assert.deepEqual(groupsOf(3, false), [[1, 2, 3]]);
  let v = flipJoin(5, true, 2);
  assert.equal(v, "1,3,4,5");
  v = flipJoin(5, v, 3);
  assert.deepEqual(groupsOf(5, v).map(groupName), ["1–3", "4", "5"]);
  assert.equal(flipJoin(5, flipJoin(5, v, 2), 3), true);
  assert.ok(isApart({ groove: "Measures=5", apart: v }, {}));
  assert.equal(groupOk([1, 2, 3], [1, 2]), false);
  assert.equal(groupOk([1, 2, 3], [3, 1, 2]), true);
});
test("a riff comes out with the bars, or not", () => {
  const n = k => ({ bars: Array.from({ length: k }, (_, i) => i + 1) });
  assert.ok(comesOut(n(4), 2) && comesOut(n(4), 8) && comesOut(n(1), 3));
  assert.ok(!comesOut(n(5), 2) && !comesOut(n(3), 4));
  assert.ok(comesOut({ apart: true, bars: [4] }, 3));
});
test("an exercise from before the choice stays one groove", () => {
  const old = { groove: "Measures=5" };
  assert.equal(hasChoice(old), false);
  assert.equal(isApart(old, { apart: true }), false);
  assert.ok(hasChoice({ ...old, apart: false }));
  assert.ok(isApart({ ...old, apart: false }, { apart: true }));
});
