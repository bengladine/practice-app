// The guitar's scale positions and improvising (app/guitar/scales.js): no browser needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PROGS } from "../../app/guitar/chords.js";
import { isArp, keyScale, scaleNotes, upDown } from "../../app/guitar/scales.js";
import { ROOTS, SCALES, TUNINGS, mod12, pcOf } from "../../app/guitar/theory.js";
import { progressionVoicings } from "../../app/piano/voicing.js";
import { validateItem } from "../lib.mjs";

const arps = Object.keys(SCALES).filter(isArp);
const span = ns => Math.max(...ns.map(n => n.f)) - Math.min(...ns.map(n => n.f));

test("an arpeggio position stays under the hand and has every chord tone in order", () => {
  for (const [key, T] of Object.entries(TUNINGS)) for (const type of arps) for (const root of ROOTS) for (let pos = 1; pos <= SCALES[type].iv.length; pos++) {
    const ns = scaleNotes(root, type, String(pos), T.open), at = [key, root, type, pos].join(" ");
    const even = T.open.every((o, i) => !i || Math.abs(o - T.open[i - 1]) <= 5);
    assert.ok(span(ns) <= (even ? 4 : 6), at + ": span " + span(ns));
    assert.ok(ns.every(n => n.f >= 0 && n.p === T.open[n.s] + n.f), at);
    const r = pcOf(root), all = [];
    for (let p = ns[0].p; p <= ns.at(-1).p; p++) if (SCALES[type].iv.includes(mod12(p - r))) all.push(p);
    assert.deepEqual(ns.map(n => n.p), all, at);
    assert.ok(ns.at(-1).s >= T.open.length - (key === "openg" ? 2 : 1), at + ": reaches the highest string (open G: its B string has the same notes)");
  }
});

test("scales kept their positions: A minor pentatonic, box 1", () => {
  assert.equal(scaleNotes("A", "pentmin", "1").map(n => n.s + ":" + n.f).join(" "), "0:5 0:8 1:5 1:7 2:5 2:7 3:5 3:7 4:5 4:8 5:5 5:8");
});

test("orders: thirds and groups go up and come back the same way", () => {
  const n = [1, 2, 3, 4, 5];
  assert.deepEqual(upDown(n, "recht"), [1, 2, 3, 4, 5, 4, 3, 2, 1]);
  assert.deepEqual(upDown(n, "tertsen"), [1, 3, 2, 4, 3, 5, 3, 4, 2, 3, 1]);
  assert.deepEqual(upDown(n, "groep4"), [1, 2, 3, 4, 2, 3, 4, 5, 4, 3, 2, 4, 3, 2, 1]);
});

test("improvising: the scale follows the key, not the first chord", () => {
  const of = (prog, root = "C") => keyScale({ root }, progressionVoicings({ root, prog }), false);
  assert.equal(of("ii7 V7 Imaj7"), "majeur");
  assert.equal(of("vi IV I V"), "majeur");
  assert.equal(of("iii7 vi7 ii7 V7 Imaj7"), "majeur");
  assert.equal(of("I bVII IV I"), "mixo");
  assert.equal(of("i7 IV7"), "dorisch");
  assert.equal(of("i bVII bVI V"), "mineur");
  assert.equal(of("i iv V i"), "harmmin");
  for (const p of PROGS) for (const r of ROOTS) assert.equal(of(p[1], r), of(p[1]), p[0] + " is the same in every key");
});

test("the request agent can make the new guitar items", () => {
  const imp = { kind: "improviseren", instrument: "guitar", root: "A", prog: PROGS[0][1], show: "beide", beats: 4, bpm: 80 };
  assert.deepEqual([validateItem(imp).item.ladder, validateItem(imp).item.pos], ["pent", "1"]);
  assert.equal(validateItem({ ...imp, pos: "9" }).ok, false);
  const sc = { kind: "toonladder", root: "A", type: "majeur", pos: "1", order: "tertsen", sub: 3 };
  assert.equal(validateItem(sc).item.order, "tertsen");
  assert.equal(validateItem({ ...sc, order: "x" }).ok, false);
});
