// "Wat speelt mee" (app/core/backing.js, app/core/metronome.js barPlan): which beats click, drum or stay quiet.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fakeBrowser } from "../../tools/check-i18n.mjs";

after(() => setTimeout(() => process.exit(), 200));

test("the metronome's options, bar by bar", async () => {
  if (!globalThis.document) fakeBrowser();
  await import("../../app/core/store.js");   // (the modules import each other: in the order the app loads them)
  const { barPlan } = await import("../../app/core/metronome.js");
  const run = (o, n) => { let bpm = 80; return Array.from({ length: n }, (_, i) => { const p = barPlan(o, i, 80, bpm); bpm = p.bpm; return p.silent ? "-" : bpm; }); };
  assert.deepEqual(run({}, 3), [80, 80, 80]);
  assert.deepEqual(run({ speed: true, step: 5, every: 2, upTo: 10 }, 8), [80, 80, 85, 85, 90, 90, 90, 90]);
  assert.deepEqual(run({ gap: true, on: 2, off: 1 }, 6), [80, 80, "-", 80, 80, "-"]);
});

test("the click and the exercise's own notes are separate switches", async () => {
  if (!globalThis.document) fakeBrowser();
  await import("../../app/core/store.js");   // (the modules import each other: in the order the app loads them)
  const { backingOn, ownOn, setBacking } = await import("../../app/core/backing.js");
  const { beatHook } = await import("../../app/core/metronome.js");
  assert.equal(beatHook.beat(1, .5), false, "no switches on this screen: it clicks");
  assert.equal(ownOn(), true);
  const node = { isConnected: true };
  setBacking(node, { click: true, own: false });
  assert.deepEqual([beatHook.beat(1, .5), ownOn()], [false, false]);
  setBacking(node, { click: false, own: true });
  assert.deepEqual([beatHook.beat(1, .5), ownOn()], [true, true]);
  node.isConnected = false;                                   // left the screen
  assert.deepEqual([beatHook.beat(1, .5), ownOn(), backingOn()], [false, true, false]);
});
