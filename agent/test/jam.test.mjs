// Jamming over a drum groove (app/modules/beat-data.js): the groove read from a Drumsheet link. No browser needed.
import test from "node:test";
import assert from "node:assert/strict";
import { BEATS, bassSpots, beatOf, fits, groovesFor, mainMeter, readBeat } from "../../app/modules/beat-data.js";
import { grooveOk, validateItem } from "../lib.mjs";

const at = (bar, v) => bar.hits.filter(h => h.v === v).map(h => +h.at.toFixed(3));

test("every ready-made groove is a valid groove and can be played", () => {
  assert.equal(new Set(BEATS.map(b => b.id)).size, BEATS.length);
  for (const b of BEATS) {
    assert.ok(grooveOk(b.groove.replace(/&Title=[^&]*/, "")), b.name);
    const bars = readBeat(b.groove);
    assert.equal(bars.length, 1, b.name);
    assert.ok(bars[0].hits.every(h => h.at >= 0 && h.at < bars[0].len), b.name);
    assert.equal(beatOf(b.groove), b);
  }
});

test("the notes land where they are written", () => {
  const [bar] = readBeat("TimeSig=4/4&Div=16&Tempo=90&Measures=1&H=|x-x-x-x-x-x-x-x-|&S=|----O--g----o---|&K=|o-------o-o-----|");
  assert.deepEqual([at(bar, "accent"), at(bar, "ghost"), at(bar, "snare"), at(bar, "kick")], [[1], [1.75], [3], [0, 2, 2.5]]);
  assert.equal(bar.triplets, false);
  const [tr] = readBeat("TimeSig=4/4&Div=12&Measures=1&H=|x-xx-xx-xx-x|");
  assert.deepEqual([at(tr, "hat").slice(0, 3), tr.triplets], [[0, .667, 1], true]);
});

test("more bars, other meters, swing, and what can't be read", () => {
  const two = readBeat("TimeSig=4/4&Div=8&Measures=2&Meters=4/4,3/4&H=|xxxxxxxx|xxxxxx|&K=|o-------|o-----|");
  assert.deepEqual(two.map(b => [b.len, b.count, b.hits.length]), [[4, 4, 9], [3, 3, 7]]);
  const [six] = readBeat("TimeSig=6/8&Div=16&Measures=1&H=|x-x-x-x-x-x-|");
  assert.deepEqual([six.len, six.count, six.unit], [3, 6, 8]);
  // without bar lines
  assert.deepEqual(readBeat("TimeSig=4/4&Measures=2&K=o---o---o---o---").map(b => at(b, "kick")), [[0, 2], [0, 2]]);
  assert.deepEqual(at(readBeat("TimeSig=4/4&Swing=33&Measures=1&H=|xxxxxxxx|")[0], "hat").slice(0, 2), [0, .665]);
  for (const q of ["", null, "x", "H=|----|", "TimeSig=4/4&Measures=1&S=|--------|"]) assert.deepEqual(readBeat(q), []);
});

test("an open hi-hat rings until the next hi-hat, also into the next time round", () => {
  const [bar] = readBeat("TimeSig=4/4&Div=8&Measures=1&H=|xo--x--o|");
  assert.deepEqual(bar.hits.filter(h => h.v === "open").map(h => h.dur), [1.5, .5]);
});

test("the bass goes with the bass drum, at least an eighth apart, and always on the first beat", () => {
  const [bar] = readBeat("TimeSig=4/4&Div=16&Measures=1&K=|--oo----o-oo----|");
  assert.deepEqual(bassSpots(bar, 0, 4), [0, .5, 2, 2.5]);
  assert.deepEqual(bassSpots(bar, 2, 4), [0, .5]);
  assert.deepEqual(bassSpots(null, 0, 4), [0]);
});

test("the request agent can make a jam", () => {
  const jam = { kind: "improviseren", instrument: "bass", root: "A", prog: "", show: "beide", beats: 4, click: true, beat: BEATS[0].groove, bpm: 100 };
  assert.deepEqual(validateItem(jam).item, { ...jam, ladder: "pent", pos: "1" });
  assert.equal(validateItem({ ...jam, beat: "" }).ok, false);
  assert.equal(validateItem({ ...jam, beat: "H=|x|" }).ok, false);
});

test("only grooves that fit the meter of the piece, and there is one for every meter of the metronome", () => {
  for (const sig of ["4/4", "3/4", "2/4", "6/8", "12/8", "9/8", "5/4", "7/8"]) {
    const [bar, d] = sig.split("/").map(Number), list = groovesFor({ bar, unit: d === 8 ? 8 : 4 });
    assert.ok(list.length, sig);
    if (sig !== "2/4") for (const b of list) assert.equal(readBeat(b.groove)[0].count + "/" + readBeat(b.groove)[0].unit, sig);
  }
  assert.equal(fits(BEATS[0].groove, { bar: 3 }), false);
  assert.equal(fits("", {}), false);
  // chords that change every beat, or every two bars, still go with 4/4
  assert.ok(fits(BEATS[0].groove, { bar: 1 }) && fits(BEATS[0].groove, { bar: 8 }));
  assert.equal(groovesFor({ bar: 2, triplets: "all" })[0].name, "Ballad 12/8");
  assert.equal(readBeat(groovesFor({ bar: 2, triplets: true })[0].groove)[0].triplets, true);
});

test("the meter of a groove for a riff: long songs, a few other bars, nothing to read", () => {
  const bars = (n, b) => "|" + Array(n).fill(b).join("|") + "|";
  const long = "TimeSig=4/4&Measures=40&H=" + bars(40, "x-x-x-x-") + "&S=" + bars(40, "--o---o-");
  assert.equal(readBeat(long).length, 40);
  assert.deepEqual(mainMeter(long), { count: 4, unit: 4, same: true });
  const song = "TimeSig=4/4&Meters=4/4,2/4,4/4&Measures=3&H=|x-x-x-x-|x-x-|x-x-x-x-|";
  assert.deepEqual(readBeat(song).map(b => b.count), [4, 2, 4]);
  assert.deepEqual(mainMeter(song), { count: 4, unit: 4, same: false });
  assert.deepEqual(mainMeter("TimeSig=6/8&Measures=1&H=|------|"), { count: 6, unit: 8, same: true });
  assert.deepEqual(mainMeter(""), { count: 4, unit: 4, same: true });
});
