// Riffs (app/modules/riff-data.js) and the sound of a recorded one (app/core/riff-dsp.js). No browser needed.
import test from "node:test";
import assert from "node:assert/strict";
import { RIFFS, STRINGS, TECH, applyTaps, flipTech, formatNotes, notesAt, parseNotes, playedTaps, putNote, quantize, readTaps, riffFits, riffMeter, riffOk, riffTab, setLength, stepsOf, unquantize } from "../../app/modules/riff-data.js";
import { PRE, RATE, cut, decode, encode, lateBy, onsets, resample, stretch } from "../../app/core/riff-dsp.js";

const sine = (hz, secs, rate = RATE) => Float32Array.from({ length: Math.round(secs * rate) }, (_, i) => .5 * Math.sin(2 * Math.PI * hz * i / rate));
// how often it goes up through zero per second
const pitch = (x, rate = RATE) => { let n = 0, a = -1, b = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) { if (a < 0) a = i; else n++; b = i; } return n / ((b - a) / rate); };

test("every ready-made riff can be played, ends in time and has its own id", () => {
  assert.equal(new Set(RIFFS.map(r => r.id)).size, RIFFS.length);
  for (const r of RIFFS) {
    assert.ok(riffOk(r), r.name);
    const a = parseNotes(r.notes);
    assert.equal(formatNotes(a), r.notes, r.name + ": in order");
    for (const n of a) {
      assert.ok(n[0] + n[3] <= stepsOf(r), r.name + ": past the end");
      assert.ok(!a.some(m => m !== n && m[1] === n[1] && m[0] >= n[0] && m[0] < n[0] + n[3]), r.name + ": two notes on one string at " + n[0]);
    }
  }
});
test("which riffs fit", () => {
  assert.deepEqual(riffMeter({ bar: 2 }), { count: 4, unit: 4 });
  assert.equal(riffMeter({ bar: 2, triplets: "all" }), null);
  for (const m of [{ bar: 4 }, { bar: 3 }, { bar: 6, unit: 8 }]) for (const ins of ["bass", "guitar"]) assert.ok(RIFFS.some(r => r.ins === ins && riffFits(r, riffMeter(m))), JSON.stringify(m) + ins);
  assert.equal(riffFits(RIFFS[0], null), false);
});
test("beat by beat, and it repeats", () => {
  const r = { name: "x", ins: "bass", bars: 1, count: 4, unit: 4, notes: "0.3.0.4 6.2.2.2" };
  assert.deepEqual(notesAt(r, 0), [{ at: 0, midi: 28, len: 1 }]);
  assert.deepEqual(notesAt(r, 5), [{ at: .5, midi: 35, len: .5 }]);
  assert.deepEqual(notesAt(r, 4), notesAt(r, 0));
  assert.equal(riffOk({ ...r, notes: "16.3.0.4" }), false);
  assert.equal(riffOk({ ...r, notes: "" }), false);
});
test("writing: one line, chords, and what gives way", () => {
  let a = putNote([], [0, 3, 0, 4]);
  a = putNote(a, [2, 2, 2, 2]);
  assert.equal(formatNotes(a), "0.3.0.2 2.2.2.2");            // one note at a time: the first ends when the second starts
  a = putNote(a, [2, 1, 2, 2], true);
  assert.equal(formatNotes(a), "0.3.0.2 2.1.2.2 2.2.2.2");    // a chord
  assert.equal(formatNotes(putNote(a, [2, 3, 5, 2])), "0.3.0.2 2.3.5.2");
});
test("tab: a line per string, equally long", () => {
  for (const r of RIFFS) for (const block of riffTab(r).split("\n\n")) {
    const l = block.split("\n").filter(x => x.includes("|"));   // the m's of palm muting stand above
    assert.equal(l.length, STRINGS[r.ins].names.length);
    assert.equal(new Set(l.map(x => x.length)).size, 1, r.name);
  }
});
test("a recording keeps its sound in half a byte per sample", () => {
  const x = sine(110, 2), u = encode(x), y = decode(u);
  assert.equal(y.length, x.length);
  assert.ok(u.length <= x.length / 2 + 5);
  let err = 0, sig = 0; for (let i = 0; i < x.length; i++) { err += (x[i] - y[i]) ** 2; sig += x[i] ** 2; }
  assert.ok(10 * Math.log10(sig / err) > 25, "noise " + 10 * Math.log10(sig / err));
});
test("another tempo: exactly as long, same pitch, notes in the right place", () => {
  for (const hz of [41.2, 110, 440]) for (const k of [.8, 1.25]) {
    const y = stretch(sine(hz, 2), k);
    assert.equal(y.length, Math.round(2 * RATE * k));
    assert.ok(Math.abs(pitch(y.subarray(4000, y.length - 4000)) - hz) < hz * .012, hz + " × " + k + " → " + pitch(y));
  }
  const x = new Float32Array(RATE * 3);                       // plucks every half second
  for (let n = 1; n < 6; n++) for (let i = 0; i < 6000; i++) x[n * RATE / 2 + i] = Math.sin(i * .05) * Math.exp(-i / 1500);
  onsets(stretch(x, 1.2)).forEach((t, i) => assert.ok(Math.abs(t - (i + 1) * .6) < .03, "note " + i + " at " + t));
});
test("from the microphone's rate, and laid on the beat", () => {
  const y = resample(sine(220, 1, 48000), 48000);
  assert.equal(y.length, RATE); assert.ok(Math.abs(pitch(y) - 220) < 1);
  let p = 0; resample(sine(15000, .5, 48000), 48000).slice(100, -100).forEach(v => { p = Math.max(p, Math.abs(v)); });
  assert.ok(p < .03, "too high for the new rate is gone: " + p);
  const x = new Float32Array(RATE * 3), late = .03;           // first beat at .25 s, eighths at 90 bpm, 30 ms late
  for (let n = 0; n < 8; n++) for (let i = 0; i < 4000; i++) x[Math.round((.25 + late + n / 3) * RATE) + i] += Math.sin(i * .06) * Math.exp(-i / 900);
  assert.ok(Math.abs(lateBy(x, .25, 1 / 6) - late) < .008, String(lateBy(x, .25, 1 / 6)));
  assert.equal(lateBy(new Float32Array(RATE), .25, 1 / 6), 0);
  const c = cut(x, .25 + late, 2);
  assert.equal(c.length, Math.round((2 + 2 * PRE) * RATE));
  assert.ok(Math.abs(onsets(c)[0] - PRE) < .008);
  assert.ok(Math.abs(Math.max(...c) - .9) < .02);
});

test("a riff in another tuning sounds and reads that way; one that isn't for the instrument is refused", () => {
  const r = { id: "a", name: "x", ins: "bass", bars: 1, count: 4, unit: 4, notes: "0.3.0.4" };
  assert.equal(notesAt(r, 0)[0].midi, 28);
  assert.equal(notesAt(Object.assign({}, r, { tuning: "basdropd" }), 0)[0].midi, 26);
  const five = Object.assign({}, r, { tuning: "bas5", notes: "0.4.0.4" });
  assert.ok(riffOk(five)); assert.equal(notesAt(five, 0)[0].midi, 23); assert.equal(riffTab(five).split("\n").length, 5);
  assert.ok(!riffOk(Object.assign({}, r, { notes: "0.4.0.4" })));
  assert.ok(!riffOk(Object.assign({}, r, { tuning: "dadgad" })));
});
test("the length of a written note changes, up to the next note on its string or the end", () => {
  const a = parseNotes("0.3.0.2 0.2.2.2 4.3.3.2 14.3.0.1");
  assert.equal(formatNotes(setLength(a, 0, 8, 16)), "0.2.2.8 0.3.0.4 4.3.3.2 14.3.0.1");
  assert.equal(formatNotes(setLength(a, 14, 8, 16)), "0.2.2.2 0.3.0.2 4.3.3.2 14.3.0.2");
  assert.equal(formatNotes(setLength(a, 4, 1, 16)), "0.2.2.2 0.3.0.2 4.3.3.1 14.3.0.1");
});
test("a late microphone: the recording still starts on the first beat, so the loop has no hole", () => {
  for (const [name, steps] of [["eighths", [0, 2, 4, 6, 8, 10, 12, 14]], ["quarters", [0, 4, 8, 12]], ["funk", [0, 1, 3, 6, 8, 10, 11, 14]]])
    for (const bpm of [80, 150]) for (const late of [-.02, 0, .06, .09, .12]) {
      const step = 15 / bpm, x = new Float32Array(Math.round((32 * step + .9) * RATE));
      for (let b = 0; b < 2; b++) for (const s of steps) { const a = Math.round((.3 + late + (b * 16 + s) * step) * RATE); for (let i = 0; i < 2000; i++) x[a + i] += .5 * Math.sin(i * .06) * Math.exp(-i / 500); }
      const got = lateBy(x, .3, step);
      assert.ok(Math.abs(got - late) < .01, name + " " + bpm + " bpm, late " + late + ": " + got);
    }
});
test("how a note is played: kept, read, and heard", () => {
  const T = TECH, r = { id: "x", name: "x", ins: "guitar", sound: "drive", bars: 1, count: 4, unit: 4, notes: "0.2.5.2." + T.slide + " 2.2.7.2 4.2.7.2." + T.legato + " 6.2.5.2 8.2.7.4." + (T.full | T.vib) + " 12.5.0.2." + T.mute + " 14.4.3.2." + T.slide };
  assert.ok(riffOk(r)); assert.equal(formatNotes(parseNotes(r.notes)), r.notes);
  assert.ok(!riffOk({ ...r, sound: "banjo" })); assert.ok(!riffOk({ ...r, notes: "0.2.5.2.4096" })); assert.ok(!riffOk({ ...r, notes: "0.2.5.2.1.1" }));
  assert.equal(notesAt(r, 0)[0].to, 2); assert.equal(notesAt(r, 0)[1].soft, true); assert.equal(notesAt(r, 0)[1].fx, undefined);
  assert.equal(notesAt(r, 1)[1].soft, true); assert.equal(notesAt(r, 1)[0].to, undefined);
  assert.equal(notesAt(r, 3)[1].to, -3);                        // nothing to slide to: down and away
  const tab = riffTab(r).split("\n");
  assert.equal(tab.length, 7); assert.ok(tab[0].includes("m")); assert.ok(tab[3].includes("5/") && tab[3].includes("7p") && tab[3].includes("7b~"));
  // a slide from the last note into the first: only once it has gone round
  const loop = { ...r, notes: "0.2.7.4 12.2.5.4." + T.slide };
  assert.equal(notesAt(loop, 0)[0].soft, undefined); assert.equal(notesAt(loop, 4)[0].soft, true); assert.equal(notesAt(loop, 3)[0].to, 2);
  // shorter, or something else on that spot: the rest keeps how it is played
  assert.equal(formatNotes(setLength([[0, 2, 5, 4, T.vib]], 0, 2, 16)), "0.2.5.2." + T.vib);
  assert.equal(formatNotes(putNote([[0, 2, 5, 4, T.vib]], [2, 2, 7, 2])), "0.2.5.2." + T.vib + " 2.2.7.2");
});
test("ways of playing that don't go together", () => {
  const T = TECH, on = (...a) => a.reduce(flipTech, 0);
  assert.equal(on("half", "full"), T.full); assert.equal(on("full", "vib"), T.full | T.vib); assert.equal(on("back"), T.full | T.back);
  assert.equal(on("full", "back", "full"), 0); assert.equal(on("half", "back", "slide"), T.slide);
  assert.equal(on("mute", "accent", "dead"), T.dead | T.accent); assert.equal(on("dead", "vib"), T.vib);
  for (const a of Object.keys(T)) for (const b of Object.keys(T)) assert.ok(on(a, b) <= 2047);
});
test("a riff is 1 to 32 bars long", () => {
  const r = { id: "x", name: "Long", ins: "bass", bars: 32, count: 4, unit: 4, notes: "0.3.0.2 511.3.3.1" };
  assert.ok(riffOk(r));
  assert.ok(!riffOk({ ...r, bars: 33 }));
  assert.equal(notesAt(r, 127).length, 1);
  assert.equal(notesAt(r, 128)[0].at, 0);
});
test("a tapped rhythm: short, held, a bit late, and two taps too close", () => {
  const T = (...a) => a.map(([on, len]) => ({ on, off: on + len })), read = (t, total = 16, sec = .15) => readTaps(t, total, sec).map(x => x.at + "+" + x.len).join(" ");
  assert.equal(read(T([0, .6], [4, .6], [8, .6], [12, .6])), "0+2 4+2 8+2 12+2");              // short: eighths
  assert.equal(read(T([0, 3.4], [4, 3.6], [8, 7])), "0+4 4+4 8+8");                              // held: until the next one
  assert.equal(read(T([0, 5.8], [8, 2.1])), "0+6 8+2");                                          // held, then a rest
  assert.equal(read(T([0, .5], [1, .5], [2, .5], [3, .5])), "0+1 1+1 2+1 3+2");                  // sixteenths
  for (const late of [-.28, .35]) assert.equal(read(T([late, .6], [3 + late, .6], [6 + late + .1, .6], [8 + late - .1, .6], [11 + late, .6])), "0+2 3+2 6+2 8+2 11+2", "late " + late);
  assert.equal(read(T([-.4, .5], [4, .5])), "0+2 4+2"); assert.equal(read(T([-3, .5], [4, .5], [16.2, .5])), "4+2");
  assert.deepEqual(readTaps(T([0, .6], [8, 7.3]), 64, .15, 16), [{ at: 0, on: 0, len: 2 }, { at: 8, on: 8, len: 8 }]);   // the last one: up to the bar line
  assert.deepEqual(playedTaps(T([4, .1], [4.2, .5]), 16, .15).map(x => x.at), [4]);                                              // a finger that bounced
  // just before the beat is the beat, also with one tap, and so is the 1 of the next bar; a real sixteenth stays one
  for (const d of [-.6, -.3, .3, .6]) assert.equal(read(T([4 + d, .5]), 32), "4+2", "off " + d);
  assert.equal(read(T([0, .6], [4.1, .6], [8, .6], [15.4, .6]), 32), "0+2 4+2 8+2 16+2");
  assert.equal(read(T([0, .6], [3, .6], [4, .6], [7.1, .6], [8, .6])), "0+2 3+1 4+2 7+1 8+2");
  assert.equal(read(T(...Array.from({ length: 16 }, (_, i) => [i + [.2, -.3, .3, -.2][i % 4], .5]))), Array.from({ length: 16 }, (_, i) => i + "+" + 1).join(" "));
  // fast (a sixteenth of 75 ms) and 50 ms early all the time; 90 ms before the very first beat
  assert.equal(read(T([-1.2, .5], [3.3, .5], [7.4, .5], [11.3, .5]), 16, .075), "0+2 4+2 8+2 12+2");
});
test("a tapped rhythm goes to the notes that are there", () => {
  const a = parseNotes("0.3.0.2 2.3.3.2.1 4.2.2.2 4.1.2.2 16.3.5.4"), taps = [{ at: 0, len: 6 }, { at: 6, len: 2 }, { at: 8, len: 4 }];
  let x = applyTaps(a, taps, 0, 16, [3, 0]);
  assert.equal(formatNotes(x.notes), "0.3.0.6 6.3.3.2.1 8.1.2.4 8.2.2.4 16.3.5.4"); assert.equal(x.lost, 0);
  x = applyTaps(a, taps.slice(0, 1), 0, 16, [3, 0]); assert.equal(formatNotes(x.notes), "0.3.0.6 16.3.5.4"); assert.equal(x.lost, 2);
  x = applyTaps(a, taps, 16, 32, [3, 0]); assert.equal(formatNotes(x.notes.filter(n => n[0] >= 16)), "16.3.5.6 22.3.5.2 24.3.5.4");
  assert.equal(formatNotes(applyTaps([], taps, 0, 16, [2, 0]).notes), "0.2.0.6 6.2.0.2 8.2.0.4");
});
test("tapped notes stay as they were played; the quantizer is a choice, and can go back", () => {
  const T = (...a) => a.map(([on, len]) => ({ on, off: on + len })), base = { ins: "bass", name: "x", bars: 1, count: 4, unit: 4 };
  const got = playedTaps(T([-.4, 2.5], [3.2, .2], [4.313, 3], [15.7, 9]), 16, .15);
  assert.deepEqual(got, [{ at: 0, len: 2.1 }, { at: 3.2, len: 1 }, { at: 4.31, len: 3 }, { at: 15.7, len: .3 }]);
  const a = applyTaps([], got, 0, 16, [3, 0]).notes, text = formatNotes(a);
  assert.equal(text, "0.3.0.2_1 3_2.3.0.1 4_31.3.0.3 15_7.3.0.0_3");
  assert.deepEqual(parseNotes(text), a); assert.ok(riffOk({ ...base, notes: text }));
  assert.equal(riffOk({ ...base, notes: "0.3_5.0.2" }), false); assert.equal(riffOk({ ...base, notes: "x.3.0.2" }), false); assert.equal(riffOk({ ...base, notes: "0.3.0.0" }), false);
  assert.ok(Math.abs(notesAt({ ...base, notes: text }, 1)[0].at - .0775) < 1e-9);
  const o = { total: 16, sec: .15, bar: 16, beat: 4 }, q = quantize(a, 1, o);
  assert.deepEqual(q.notes.map(n => n[0]), [0, 3, 4, 15]); assert.ok(q.notes.every(n => Number.isInteger(n[3])));
  assert.deepEqual(unquantize(q.notes, q.was), a);
  // other frets and strings in the meantime: the timing still goes back
  assert.deepEqual(unquantize(q.notes.map(n => [n[0], 2, 5, n[3]]), q.was).map(n => n[0]), a.map(n => n[0]));
  // eighths, and never two notes on one spot
  assert.deepEqual(quantize(parseNotes("0_3.3.0.1 2_7.3.0.1 5_2.3.0.1 6_4.3.0.1"), 2, o).notes.map(n => n[0]), [0, 2, 4, 6]);
  assert.equal(new Set(quantize(parseNotes("0.3.0.1 1.3.0.1 2.3.0.1 3.3.0.1"), 2, o).notes.map(n => n[0])).size, 4);
  // what is straight already stays, chords stay together, and the text tab has room for everything
  for (const r of RIFFS) { const x = parseNotes(r.notes); assert.deepEqual(quantize(x, 1, { total: stepsOf(r), sec: .12, bar: r.count * (r.unit === 8 ? 2 : 4), beat: r.unit === 8 ? 2 : 4 }).notes, x, r.id); }
  assert.equal(riffTab({ ...base, notes: "3_6.3.5.1 4_4.3.7.1 15_9.3.3.0_1" }).split("\n")[3].replace(/[^0-9]/g, ""), "573");
});
