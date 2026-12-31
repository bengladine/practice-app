import { TUNINGS, tuningsFor } from "../guitar/theory.js";

// ================= riffs: a bass or guitar line that plays along with an exercise =================
// No browser needed (agent/test/riff.test.mjs). A riff:
//   { id, name, ins: "bass" | "guitar", bars, count, unit, notes }  written: follows every tempo
//   { id, name, bars, count, unit, bpm, shown, fid }                recorded: the sound is the file `fid` (core/riff-audio.js);
//     bpm: beats of its own meter a minute (6/8: eighths), shown: the tempo as the exercise says it
// count / unit: the meter (4/4, 6/8). notes: "step.string.fret.length ..." in text, because Firestore has no lists in lists.
// A note can have a fifth number: how it is played (TECH, added up), e.g. 0.3.7.4.136 = a full bend with vibrato.
// sound (guitar): "clean" or "drive" is an electric one through an amplifier (core/amp.js); without it the acoustic one.
// Steps are sixteenths from the start. A tapped note can lie in between, as it was played: 4_27.3.0.1_5 (to a hundredth). String 0 is the top line of the tab (the highest string); standard tuning.
const STRINGS = { bass: { open: [43, 38, 33, 28], names: ["G", "D", "A", "E"] }, guitar: { open: [64, 59, 55, 50, 45, 40], names: ["e", "B", "G", "D", "A", "E"] } };
// the strings of a riff, highest first: standard, or its own tuning (a key of TUNINGS in guitar/theory.js)
const tuningFits = r => !r.tuning || tuningsFor(r.ins).some(([k]) => k === r.tuning);
const riffStrings = r => r.tuning && tuningFits(r) ? { open: TUNINGS[r.tuning].open.slice().reverse(), names: TUNINGS[r.tuning].names.slice().reverse() } : STRINGS[r.ins];
const TECH = { mute: 1, dead: 2, half: 4, full: 8, back: 16, slide: 32, legato: 64, vib: 128, harm: 256, trem: 512, accent: 1024 };
const TECH_ALL = 2047, SOUNDS = ["clean", "drive"];
// switch one on or off: a string bends, slides or is hammered on, not all at once; a dead note has no pitch to do anything with
const APART = [["half", "full", "slide", "legato"], ["mute", "vib"], ["harm", "half", "full"], ["harm", "mute"], ["trem", "half", "full", "slide", "legato"]];
function flipTech(fx, name) {
  const bit = TECH[name];
  if (fx & bit) fx &= ~bit;
  else {
    if (name === "dead") fx &= TECH.accent; else fx &= ~TECH.dead;
    APART.filter(g => g.includes(name)).forEach(g => g.forEach(x => { fx &= ~TECH[x]; }));
    if (name === "back" && !(fx & (TECH.half | TECH.full))) fx = flipTech(fx, "full");
    fx |= bit;
  }
  return fx & (TECH.half | TECH.full) ? fx : fx & ~TECH.back;
}
const MAX_BARS = 32, MAX_FRET = 24;
const perBeat = r => r.unit === 8 ? 2 : 4;                  // steps in a beat
const stepsOf = r => r.bars * r.count * perBeat(r);
const cent = x => Math.round(x * 100) / 100, near = (a, b) => Math.abs(a - b) < .015;
const parseNotes = s => String(s || "").split(" ").filter(Boolean).map(x => x.split(".").map(v => Number(v.replace("_", "."))));
const formatNotes = a => a.slice().sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(n => (n[4] ? n : n.slice(0, 4)).map(v => String(cent(v)).replace(".", "_")).join(".")).join(" ");
// the same note, another length
const withLen = (n, len) => [n[0], n[1], n[2], len, ...n.slice(4)];
// is it a riff the app can play?
function riffOk(r) {
  if (!r || typeof r.name !== "string" || !(r.bars >= 1 && r.bars <= MAX_BARS) || !(r.count >= 1 && r.count <= 16) || ![4, 8].includes(r.unit)) return false;
  if (r.fid) return typeof r.fid === "string" && r.bpm >= 20 && r.bpm <= 700;
  if (!STRINGS[r.ins] || !tuningFits(r) || (r.sound && !SOUNDS.includes(r.sound))) return false;
  const S = riffStrings(r), end = stepsOf(r), a = parseNotes(r.notes);
  return a.length > 0 && a.every(n => (n.length === 4 || (n.length === 5 && n[4] >= 0 && n[4] <= TECH_ALL)) && n.every((v, i) => i === 0 || i === 3 ? Number.isFinite(v) : Number.isInteger(v)) && n[0] >= 0 && n[0] < end && n[1] >= 0 && n[1] < S.open.length && n[2] >= 0 && n[2] <= MAX_FRET && n[3] > 0);
}
// the meter riffs have on a screen with this meter (modules/index.js `meter`): chords per 1, 2 or 8 beats are still 4/4;
// null: none (6/8 counted in two big beats)
function riffMeter({ bar = 4, unit = 4, triplets } = {}) {
  if (triplets === "all") return null;
  return { count: unit === 4 && [1, 2, 8].includes(bar) ? 4 : bar, unit: unit === 8 ? 8 : 4 };
}
const riffFits = (r, m) => !!m && r.count === m.count && r.unit === m.unit;
// the notes that start in beat n (counting on: it repeats): [{ at (part of the beat), midi, len (beats) }]. And only if there is
// something special: fx (TECH), to: how many semitones it slides, soft: it isn't picked (hammered on, or slid into), open: its open string
function notesAt(r, n) {
  const p = perBeat(r), b = n % (r.bars * r.count), all = parseNotes(r.notes), end = stepsOf(r), open = riffStrings(r).open;
  const joins = x => (x[4] || 0) & (TECH.slide | TECH.legato), dead = x => (x[4] || 0) & TECH.dead;
  return all.filter(x => Math.floor(x[0] / p) === b).map(x => {
    const o = { at: x[0] % p / p, midi: open[x[1]] + x[2], len: x[3] / p }, stop = x[0] + x[3];
    if (x[4]) { o.fx = x[4]; o.open = open[x[1]]; }
    if (joins(x) & TECH.slide) {
      const next = all.find(y => y[1] === x[1] && near(y[0], stop >= end - .015 ? Math.max(0, stop - end) : stop) && !dead(y));
      o.to = next && next[2] !== x[2] ? next[2] - x[2] : -Math.min(5, x[2]);      // nothing to slide to: down and away
    }
    if (!dead(x) && all.some(y => y !== x && y[1] === x[1] && joins(y) && y[2] !== x[2] && (near(y[0] + y[3], x[0]) || (x[0] === 0 && near(y[0] + y[3], end) && n > 0)))) o.soft = true;
    return o;
  });
}
// ---- writing ----
// another length for the notes that start at a step; at most until the next note on the same string, or the end
function setLength(list, step, len, end) {
  return list.map(n => {
    if (n[0] !== step) return n;
    const next = Math.min(end, ...list.filter(x => x[1] === n[1] && x[0] > step).map(x => x[0]));
    return withLen(n, Math.min(len, next - step));
  });
}
// a note at a step: what was on that string gives way. chord: other strings keep theirs; else it is the only note there
function putNote(list, note, chord) {
  const [step, str, , len] = note, out = [];
  for (const n of list) {
    const same = n[1] === str, end = n[0] + n[3];
    if (n[0] === step && (same || !chord)) continue;
    if (same && n[0] > step && n[0] < step + len) continue;
    if (n[0] < step && end > step && (same || !chord)) out.push(withLen(n, step - n[0]));
    else out.push(n);
  }
  return out.concat([note]);
}
// ---- tapping a rhythm ----
// as it was played: nothing moved. Only a finger that bounced isn't a second note, and a very short tap can still be heard
function playedTaps(taps, total, sec) {
  const list = [];
  taps.slice().sort((a, b) => a.on - b.on).forEach(t => { if (!list.length || (t.on - list[list.length - 1].on) * sec >= .05) list.push(t); });
  return list.map(t => ({ at: cent(Math.max(0, t.on)), off: t.off })).filter((t, i, a) => t.at < total && (!i || t.at > a[i - 1].at))
    .map((t, i, a) => ({ at: t.at, len: cent(Math.min((i + 1 < a.length ? a[i + 1].at : total) - t.at, Math.max(.15 / sec, t.off - t.at))) }));
}
// ---- the quantizer: every note on a sixteenth (grid 1) or an eighth (2) ----
// → { notes, was: Map(new step → { at, lens: Map(new length → old length) }) }, to go back with (unquantize)
function quantize(notes, grid, { total, sec, bar, beat }) {
  const starts = [...new Set(notes.map(n => n[0]))].sort((a, b) => a - b), was = new Map(), to = new Map();
  const taps = starts.map(on => ({ on, off: on + Math.max(...notes.filter(n => n[0] === on).map(n => n[3])) }));
  readTaps(taps, total, sec, bar, beat, grid).forEach(t => to.set(t.on, t));
  const list = notes.map(n => {
    const t = to.get(n[0]);
    if (!t) return n;
    // a length that was exact already stays
    const len = Number.isInteger(n[0]) && Number.isInteger(n[3]) && n[3] % grid === 0 ? Math.min(n[3], total - t.at) : t.len;
    if (!was.has(t.at)) was.set(t.at, { at: n[0], lens: new Map() });
    was.get(t.at).lens.set(len, n[3]);
    return [t.at, n[1], n[2], len, ...n.slice(4)];
  });
  return { notes: list, was };
}
const unquantize = (notes, was) => notes.map(n => { const w = was.get(n[0]); return w ? [w.at, n[1], n[2], w.lens.get(n[3]) || n[3], ...n.slice(4)] : n; });
// taps: [{ on, off }] in steps from the start (not rounded, in order), sec: how long a step lasts → [{ at, on, len }] in whole steps, before `total`.
// Tapped shortly: an eighth at most. Held: as long as you held it, and up to the next one if you let go just before it
// (the last one: up to the bar line; bar: steps in a bar)
// Where a tap belongs: the nearest step, but a beat pulls harder than an eighth, and an eighth harder than a sixteenth: just before
// the 1 is the 1, not the last sixteenth of the bar before. beat: steps in a beat
// grid: 1 = sixteenths, 2 = eighths (then a sixteenth only if two notes would end up on the same spot)
const pull = (at, beat, grid = 1) => at % grid ? 2 : at % beat === 0 ? 0 : beat % 2 === 0 && at % (beat / 2) === 0 ? .15 : .3;
const early = sec => -Math.max(1, .15 / sec);          // this much before the start still counts as the first step
function nearStep(x, beat, grid) {
  let best = 0, cost = Infinity;
  for (let a = Math.max(0, Math.floor(x) - 1); a <= Math.max(0, Math.floor(x) + 2); a++) { const c = Math.abs(x - a) + pull(a, beat, grid); if (c < cost) { cost = c; best = a; } }
  return best;
}
function readTaps(taps, total, sec, bar = total, beat = 4, grid = 1) {
  const list = taps.filter(t => t.on < total);
  // someone who taps a bit early or late does so all the time (and a screen is a bit late too): take that out first
  let shift = 0, best = Infinity;
  const most = Math.min(.7, .1 / sec);
  if (list.length > 3) for (let k = -20; k <= 20; k++) {
    const o = k / 20 * most, off = list.reduce((a, t) => { const x = t.on - o, n = nearStep(x, beat, grid); return a + Math.abs(x - n) + pull(n, beat, grid); }, 0) / list.length + Math.abs(o) * .15;
    if (off < best) { best = off; shift = o; }
  }
  // every tap its own step, one after the other, with as little moving as possible all together
  let rows = [{ at: -1, cost: 0, prev: null }];
  list.forEach(t => {
    const x = t.on - shift, next = [];
    if (x < early(sec)) return;
    for (let a = Math.max(0, Math.floor(x) - 1); a <= Math.min(total - 1, Math.max(0, Math.floor(x) + 2)); a++) {
      const from = rows.filter(r => r.at < a).sort((p, q) => p.cost - q.cost)[0];
      if (from) next.push({ at: a, cost: from.cost + Math.abs(x - a) + pull(a, beat, grid), prev: from, t });
    }
    if (next.length) rows = next;
  });
  const out = [];
  for (let r = rows.sort((p, q) => p.cost - q.cost)[0]; r.prev; r = r.prev) out.unshift({ at: r.at, on: r.t.on, dur: r.t.off - r.t.on });
  return out.map((t, i) => {
    const line = Math.min(total, Math.ceil((t.at + t.dur) / bar) * bar), gap = (i + 1 < out.length ? out[i + 1].at : total - line < bar || line - t.at - t.dur >= 1.25 ? total : line) - t.at, held = Math.max(grid, Math.round(t.dur / grid) * grid);
    return { at: t.at, on: t.on, len: Math.min(gap, t.dur * sec < .2 ? 2 : gap - t.dur < 1.25 ? gap : held) };
  });
}
// the notes from step `from` on get the tapped rhythm, in their order (a chord is one); more taps than notes: the last one again, or
// `blank` [string, fret] when there are none. What wasn't tapped goes, unless it comes after `to` → { notes, lost }
function applyTaps(notes, taps, from, to, blank) {
  const pool = [...new Set(notes.filter(n => n[0] >= from).map(n => n[0]))].sort((a, b) => a - b).map(s => notes.filter(n => n[0] === s));
  const left = pool.slice(taps.length), stay = left.filter(g => g[0][0] >= to);
  return {
    notes: notes.filter(n => n[0] < from).map(n => withLen(n, Math.min(n[3], from - n[0])))
      .concat(taps.flatMap((t, i) => (pool[i] || pool[pool.length - 1] || [[0, ...blank, 1]]).map(n => [from + t.at, n[1], n[2], t.len, ...n.slice(4)])), stay.flat()),
    lost: left.length - stay.length
  };
}
// ---- on screen: tab ----
// how a note reads: 7b½ and 7b bend (r: and back), 5h7, 7p5, 5/7, 7~, x, <12>, 5tr
function noteText(n, all) {
  const fx = n[4] || 0, next = () => all.find(y => y[1] === n[1] && y[0] === n[0] + n[3]);
  if (fx & TECH.dead) return "x";
  let t = fx & TECH.harm ? "<" + n[2] + ">" : String(n[2]);
  if (fx & TECH.half) t += "b½"; if (fx & TECH.full) t += "b"; if (fx & TECH.back) t += "r";
  if (fx & TECH.legato) t += next() && next()[2] < n[2] ? "p" : "h";
  if (fx & TECH.slide) t += next() && next()[2] > n[2] ? "/" : "\\";
  return t + (fx & TECH.vib ? "~" : "") + (fx & TECH.trem ? "tr" : "") + (fx & TECH.accent ? "'" : "");
}
// a tab has a place for every sixteenth: a note in between goes to the nearest one that is free
function tabNotes(r) {
  const end = stepsOf(r), out = [];
  parseNotes(r.notes).forEach(n => {
    let at = Math.min(end - 1, Math.round(n[0]));
    if (at !== n[0] && at + 1 < end && out.some(x => x[1] === n[1] && x[0] === at)) at++;
    out.push([at, n[1], n[2], Math.max(1, Math.round(n[0] + n[3]) - at), ...n.slice(4)]);
  });
  return out;
}
function riffTab(r, barsPerLine = 1) {
  const S = riffStrings(r), per = r.count * perBeat(r), notes = tabNotes(r), out = [];
  for (let b = 0; b < r.bars; b += barsPerLine) {
    const some = Array.from({ length: Math.min(barsPerLine, r.bars - b) * per }, (_, i) => notes.filter(n => n[0] === b * per + i));
    const wide = i => Math.max(1, ...some[i].map(n => noteText(n, notes).length)), gap = i => i % 2 ? "-" : "";
    // palm muting: a line above, as in printed tab
    const muted = some.map(l => l.some(n => n[4] & TECH.mute));
    const over = muted.includes(true) ? " ".repeat(S.names[0].length + 1) + muted.map((m, i) => (m ? "m" : " ").padEnd(wide(i)) + (i % 2 ? " " : "") + ((i + 1) % per ? "" : " ")).join("").trimEnd() + "\n" : "";
    out.push(over + S.names.map((name, s) => name + "|" + Array.from({ length: Math.min(barsPerLine, r.bars - b) }, (_, k) => {
      let line = "";
      for (let i = 0; i < per; i++) {
        const n = some[k * per + i].find(x => x[1] === s);
        line += (n ? noteText(n, notes) : "").padEnd(wide(k * per + i), "-") + gap(i);
      }
      return line + "|";
    }).join("")).join("\n"));
  }
  return out.join("\n\n");
}
// ---- ready-made ones (our own) ----
const R = (id, name, ins, bars, notes, count = 4, unit = 4) => ({ id, name, ins, bars, count, unit, notes: formatNotes(parseNotes(notes)) });
const E = (id, name, sound, bars, notes) => Object.assign(R(id, name, "guitar", bars, notes), { sound });
const RIFFS = [
  R("eights-in-e", "Eights in E", "bass", 1, "0.3.0.2 2.3.0.2 4.3.0.2 6.3.0.2 8.3.0.2 10.3.0.2 12.3.3.2 14.3.2.2"),
  R("low-funk", "Low funk", "bass", 2, "0.3.0.2 3.3.0.1 6.3.3.2 8.2.0.2 10.2.2.2 14.1.0.2 16.1.2.2 19.1.0.1 22.2.2.2 24.2.0.2 26.3.3.2 30.3.0.2"),
  R("disco-octaves", "Disco octaves", "bass", 2, "0.2.0.2 2.0.2.2 4.2.0.2 6.0.2.2 8.2.0.2 10.0.2.2 12.2.0.2 14.0.2.2 16.3.5.2 18.1.7.2 20.3.5.2 22.1.7.2 24.3.3.2 26.1.5.2 28.3.3.2 30.1.5.2"),
  R("walking-blues", "Walking blues", "bass", 2, "0.2.0.4 4.1.2.4 8.1.4.4 12.1.5.4 16.1.4.4 20.1.2.4 24.2.4.4 28.2.2.4"),
  R("reggae-drop", "Reggae drop", "bass", 2, "0.2.0.3 6.2.0.2 8.1.2.3 12.2.3.2 14.2.0.2 20.3.3.2 22.3.3.2 24.2.0.4"),
  E("two-chord-rock", "Two-chord rock", "drive", 2, "0.5.0.3 0.4.2.3 0.3.2.3 4.5.0.2 4.4.2.2 4.3.2.2 6.5.0.2 6.4.2.2 6.3.2.2 10.5.3.2 10.4.5.2 10.3.5.2 12.5.3.4 12.4.5.4 12.3.5.4 16.4.0.3 16.3.2.3 16.2.2.3 20.4.0.2 20.3.2.2 20.2.2.2 22.4.0.2 22.3.2.2 22.2.2.2 26.5.5.2 26.4.7.2 26.3.7.2 28.5.3.4 28.4.5.4 28.3.5.4"),
  E("palm-mute-drive", "Palm-mute drive", "drive", 2, "0.5.0.2.1 2.5.0.1.1 3.5.0.1.1 4.5.0.2.1 6.5.3.2 6.4.5.2 8.5.0.2.1 10.5.0.1.1 11.5.0.1.1 12.5.5.4.1024 12.4.7.4.1024 16.5.0.2.1 18.5.0.1.1 19.5.0.1.1 20.5.0.2.1 22.5.6.2 22.4.8.2 24.5.5.4 24.4.7.4 28.5.3.4.128 28.4.5.4.128"),
  E("dead-note-funk", "Dead-note funk", "clean", 1, "0.2.9.2 0.1.8.2 0.0.7.2 2.2.0.1.2 2.1.0.1.2 3.2.0.1.2 3.1.0.1.2 4.2.9.1 4.1.8.1 4.0.7.1 5.2.0.1.2 5.1.0.1.2 6.2.0.1.2 6.1.0.1.2 7.2.9.1 7.1.8.1 7.0.7.1 9.2.0.1.2 9.1.0.1.2 10.2.9.2 10.1.8.2 10.0.7.2 12.2.0.1.2 12.1.0.1.2 13.2.0.1.2 13.1.0.1.2 14.2.9.2 14.1.8.2 14.0.7.2"),
  E("bend-and-answer", "Bend and answer", "drive", 2, "0.2.7.4.24 4.2.5.2.64 6.2.7.2 8.3.7.4.128 12.3.5.2.32 14.3.7.2 16.2.7.6.136 22.1.8.2.64 24.1.5.2 26.2.7.2 28.3.7.4.128"),
  E("tight-chop", "Tight chop", "clean", 1, "2.2.9.1 2.1.8.1 2.0.7.1 6.2.9.1 6.1.8.1 6.0.7.1 7.2.9.1 7.1.8.1 7.0.7.1 10.2.9.1 10.1.8.1 10.0.7.1 14.2.7.1 14.1.8.1 14.0.7.1 15.2.9.1 15.1.8.1 15.0.7.1"),
  E("offbeat-skank", "Offbeat skank", "clean", 2, "4.2.5.1 4.1.5.1 4.0.5.1 12.2.5.1 12.1.5.1 12.0.5.1 20.2.7.1 20.1.8.1 20.0.7.1 28.2.7.1 28.1.8.1 28.0.7.1"),
  R("slow-arpeggio", "Slow arpeggio", "guitar", 2, "0.4.0.2 2.3.2.2 4.2.2.2 6.1.1.2 8.0.0.2 10.1.1.2 12.2.2.2 14.3.2.2 16.5.3.2 18.3.0.2 20.2.0.2 22.1.0.2 24.0.3.2 26.1.0.2 28.2.0.2 30.3.0.2"),
  R("waltz-bass", "Waltz bass", "bass", 2, "0.2.3.4 4.1.2.4 8.1.2.4 12.3.3.4 16.2.2.4 20.2.2.4", 3),
  R("waltz-guitar", "Waltz guitar", "guitar", 2, "0.4.3.4 4.2.0.3 4.1.1.3 4.0.0.3 8.2.0.3 8.1.1.3 8.0.0.3 12.5.3.4 16.2.0.3 16.1.0.3 16.0.3.3 20.2.0.3 20.1.0.3 20.0.3.3", 3),
  R("six-eight-roll", "Six-eight roll", "bass", 2, "0.2.0.4 4.2.0.2 6.1.2.4 10.2.3.2 12.3.3.4 16.3.3.2 18.2.2.4 22.3.3.2", 6, 8),
  R("six-eight-arpeggio", "Six-eight arpeggio", "guitar", 2, "0.4.0.2 2.2.2.2 4.1.1.2 6.0.0.2 8.1.1.2 10.2.2.2 12.5.3.2 14.2.0.2 16.1.0.2 18.0.3.2 20.1.0.2 22.2.0.2", 6, 8)
];

export { MAX_BARS, MAX_FRET, RIFFS, STRINGS, TECH, applyTaps, flipTech, formatNotes, noteText, notesAt, parseNotes, perBeat, playedTaps, putNote, quantize, readTaps, riffFits, riffMeter, riffOk, riffStrings, riffTab, setLength, stepsOf, unquantize, withLen };
