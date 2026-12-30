import { TUNINGS, tuningsFor } from "../guitar/theory.js";

// ================= riffs: a bass or guitar line that plays along with an exercise =================
// No browser needed (agent/test/riff.test.mjs). A riff:
//   { id, name, ins: "bass" | "guitar", bars, count, unit, notes }  written: follows every tempo
//   { id, name, bars, count, unit, bpm, shown, fid }                recorded: the sound is the file `fid` (core/riff-audio.js);
//     bpm: beats of its own meter a minute (6/8: eighths), shown: the tempo as the exercise says it
// count / unit: the meter (4/4, 6/8). notes: "step.string.fret.length ..." in text, because Firestore has no lists in lists.
// Steps are sixteenths from the start; string 0 is the top line of the tab (the highest string); standard tuning.
const STRINGS = { bass: { open: [43, 38, 33, 28], names: ["G", "D", "A", "E"] }, guitar: { open: [64, 59, 55, 50, 45, 40], names: ["e", "B", "G", "D", "A", "E"] } };
// the strings of a riff, highest first: standard, or its own tuning (a key of TUNINGS in guitar/theory.js)
const tuningFits = r => !r.tuning || tuningsFor(r.ins).some(([k]) => k === r.tuning);
const riffStrings = r => r.tuning && tuningFits(r) ? { open: TUNINGS[r.tuning].open.slice().reverse(), names: TUNINGS[r.tuning].names.slice().reverse() } : STRINGS[r.ins];
const MAX_BARS = 32, MAX_FRET = 24;
const perBeat = r => r.unit === 8 ? 2 : 4;                  // steps in a beat
const stepsOf = r => r.bars * r.count * perBeat(r);
const parseNotes = s => String(s || "").split(" ").filter(Boolean).map(x => x.split(".").map(Number));
const formatNotes = a => a.slice().sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(n => n.join(".")).join(" ");
// is it a riff the app can play?
function riffOk(r) {
  if (!r || typeof r.name !== "string" || !(r.bars >= 1 && r.bars <= MAX_BARS) || !(r.count >= 1 && r.count <= 16) || ![4, 8].includes(r.unit)) return false;
  if (r.fid) return typeof r.fid === "string" && r.bpm >= 20 && r.bpm <= 700;
  if (!STRINGS[r.ins] || !tuningFits(r)) return false;
  const S = riffStrings(r), end = stepsOf(r), a = parseNotes(r.notes);
  return a.length > 0 && a.every(n => n.length === 4 && n.every(Number.isInteger) && n[0] >= 0 && n[0] < end && n[1] >= 0 && n[1] < S.open.length && n[2] >= 0 && n[2] <= MAX_FRET && n[3] >= 1);
}
// the meter riffs have on a screen with this meter (modules/index.js `meter`): chords per 1, 2 or 8 beats are still 4/4;
// null: none (6/8 counted in two big beats)
function riffMeter({ bar = 4, unit = 4, triplets } = {}) {
  if (triplets === "all") return null;
  return { count: unit === 4 && [1, 2, 8].includes(bar) ? 4 : bar, unit: unit === 8 ? 8 : 4 };
}
const riffFits = (r, m) => !!m && r.count === m.count && r.unit === m.unit;
// the notes that start in beat n (counting on: it repeats): [{ at (part of the beat), midi, len (beats) }]
function notesAt(r, n) {
  const p = perBeat(r), b = n % (r.bars * r.count);
  return parseNotes(r.notes).filter(x => Math.floor(x[0] / p) === b).map(x => ({ at: x[0] % p / p, midi: riffStrings(r).open[x[1]] + x[2], len: x[3] / p }));
}
// ---- writing ----
// another length for the notes that start at a step; at most until the next note on the same string, or the end
function setLength(list, step, len, end) {
  return list.map(n => {
    if (n[0] !== step) return n;
    const next = Math.min(end, ...list.filter(x => x[1] === n[1] && x[0] > step).map(x => x[0]));
    return [n[0], n[1], n[2], Math.max(1, Math.min(len, next - step))];
  });
}
// a note at a step: what was on that string gives way. chord: other strings keep theirs; else it is the only note there
function putNote(list, note, chord) {
  const [step, str, , len] = note, out = [];
  for (const n of list) {
    const same = n[1] === str, end = n[0] + n[3];
    if (n[0] === step && (same || !chord)) continue;
    if (same && n[0] > step && n[0] < step + len) continue;
    if (n[0] < step && end > step && (same || !chord)) out.push([n[0], n[1], n[2], step - n[0]]);
    else out.push(n);
  }
  return out.concat([note]);
}
// ---- on screen: tab ----
function riffTab(r, barsPerLine = 1) {
  const S = riffStrings(r), per = r.count * perBeat(r), notes = parseNotes(r.notes), out = [];
  for (let b = 0; b < r.bars; b += barsPerLine) {
    out.push(S.names.map((name, s) => name + "|" + Array.from({ length: Math.min(barsPerLine, r.bars - b) }, (_, k) => {
      let line = "";
      for (let i = 0; i < per; i++) {
        const at = (b + k) * per + i, here = notes.filter(n => n[0] === at), w = Math.max(1, ...here.map(n => String(n[2]).length)), n = here.find(x => x[1] === s);
        line += (n ? String(n[2]) : "").padEnd(w, "-") + (i % 2 ? "-" : "");
      }
      return line + "|";
    }).join("")).join("\n"));
  }
  return out.join("\n\n");
}
// ---- ready-made ones (our own) ----
const R = (id, name, ins, bars, notes, count = 4, unit = 4) => ({ id, name, ins, bars, count, unit, notes: formatNotes(parseNotes(notes)) });
const RIFFS = [
  R("eights-in-e", "Eights in E", "bass", 1, "0.3.0.2 2.3.0.2 4.3.0.2 6.3.0.2 8.3.0.2 10.3.0.2 12.3.3.2 14.3.2.2"),
  R("low-funk", "Low funk", "bass", 2, "0.3.0.2 3.3.0.1 6.3.3.2 8.2.0.2 10.2.2.2 14.1.0.2 16.1.2.2 19.1.0.1 22.2.2.2 24.2.0.2 26.3.3.2 30.3.0.2"),
  R("disco-octaves", "Disco octaves", "bass", 2, "0.2.0.2 2.0.2.2 4.2.0.2 6.0.2.2 8.2.0.2 10.0.2.2 12.2.0.2 14.0.2.2 16.3.5.2 18.1.7.2 20.3.5.2 22.1.7.2 24.3.3.2 26.1.5.2 28.3.3.2 30.1.5.2"),
  R("walking-blues", "Walking blues", "bass", 2, "0.2.0.4 4.1.2.4 8.1.4.4 12.1.5.4 16.1.4.4 20.1.2.4 24.2.4.4 28.2.2.4"),
  R("reggae-drop", "Reggae drop", "bass", 2, "0.2.0.3 6.2.0.2 8.1.2.3 12.2.3.2 14.2.0.2 20.3.3.2 22.3.3.2 24.2.0.4"),
  R("two-chord-rock", "Two-chord rock", "guitar", 2, "0.5.0.3 0.4.2.3 0.3.2.3 4.5.0.2 4.4.2.2 4.3.2.2 6.5.0.2 6.4.2.2 6.3.2.2 10.5.3.2 10.4.5.2 10.3.5.2 12.5.3.4 12.4.5.4 12.3.5.4 16.4.0.3 16.3.2.3 16.2.2.3 20.4.0.2 20.3.2.2 20.2.2.2 22.4.0.2 22.3.2.2 22.2.2.2 26.5.5.2 26.4.7.2 26.3.7.2 28.5.3.4 28.4.5.4 28.3.5.4"),
  R("tight-chop", "Tight chop", "guitar", 1, "2.2.9.1 2.1.8.1 2.0.7.1 6.2.9.1 6.1.8.1 6.0.7.1 7.2.9.1 7.1.8.1 7.0.7.1 10.2.9.1 10.1.8.1 10.0.7.1 14.2.7.1 14.1.8.1 14.0.7.1 15.2.9.1 15.1.8.1 15.0.7.1"),
  R("offbeat-skank", "Offbeat skank", "guitar", 2, "4.2.5.1 4.1.5.1 4.0.5.1 12.2.5.1 12.1.5.1 12.0.5.1 20.2.7.1 20.1.8.1 20.0.7.1 28.2.7.1 28.1.8.1 28.0.7.1"),
  R("slow-arpeggio", "Slow arpeggio", "guitar", 2, "0.4.0.2 2.3.2.2 4.2.2.2 6.1.1.2 8.0.0.2 10.1.1.2 12.2.2.2 14.3.2.2 16.5.3.2 18.3.0.2 20.2.0.2 22.1.0.2 24.0.3.2 26.1.0.2 28.2.0.2 30.3.0.2"),
  R("waltz-bass", "Waltz bass", "bass", 2, "0.2.3.4 4.1.2.4 8.1.2.4 12.3.3.4 16.2.2.4 20.2.2.4", 3),
  R("waltz-guitar", "Waltz guitar", "guitar", 2, "0.4.3.4 4.2.0.3 4.1.1.3 4.0.0.3 8.2.0.3 8.1.1.3 8.0.0.3 12.5.3.4 16.2.0.3 16.1.0.3 16.0.3.3 20.2.0.3 20.1.0.3 20.0.3.3", 3),
  R("six-eight-roll", "Six-eight roll", "bass", 2, "0.2.0.4 4.2.0.2 6.1.2.4 10.2.3.2 12.3.3.4 16.3.3.2 18.2.2.4 22.3.3.2", 6, 8),
  R("six-eight-arpeggio", "Six-eight arpeggio", "guitar", 2, "0.4.0.2 2.2.2.2 4.1.1.2 6.0.0.2 8.1.1.2 10.2.2.2 12.5.3.2 14.2.0.2 16.1.0.2 18.0.3.2 20.1.0.2 22.2.0.2", 6, 8)
];

export { MAX_BARS, MAX_FRET, RIFFS, STRINGS, formatNotes, notesAt, parseNotes, perBeat, putNote, riffFits, riffMeter, riffOk, riffStrings, riffTab, setLength, stepsOf };
