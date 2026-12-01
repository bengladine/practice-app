// Piano chords as MIDI notes, without the browser (the request agent and the tests use it too).
import { QUAL, parseRoman, progTokens } from "../guitar/chords.js";
import { NOTES_F, NOTES_S, mod12, pcOf } from "../guitar/theory.js";

// chord <rootPc><qual> in inversion inv (0 = root position), the lowest note at or above `from` (MIDI)
function chordMidis(rootPc, qual, inv, from = 60) {
  const iv = QUAL[qual].iv, n = iv.length;
  let notes = iv.map(x => rootPc + x);
  for (let i = 0; i < inv % n; i++) notes = notes.slice(1).concat(notes[0] + 12);
  const base = notes[0], low = from + mod12(base - from);       // first MIDI at or above `from` with that pitch class
  return notes.map(x => x - base + low);
}
const INV_NAMES = ["grondligging", "1e omkering", "2e omkering", "3e omkering"];

// a progression for the right hand with smooth voice leading: every chord takes the inversion (and octave) whose
// notes move least from the chord before; the left hand plays the root an octave or two lower.
function progressionVoicings(d) {
  const toks = progTokens(d).map(parseRoman);
  if (!toks.length || toks.some(t => !t)) return [];
  const minorKey = toks[0].qual === "min" || toks[0].qual === "m7";
  const flat = /b/.test(d.root) || (minorKey ? ["D", "G", "C", "F"] : ["F"]).includes(d.root);
  const names = flat ? NOTES_F : NOTES_S;
  let prev = null;
  return toks.map(t => {
    const pc = mod12(pcOf(d.root) + t.semis), n = QUAL[t.qual].iv.length;
    const options = [];
    for (let inv = 0; inv < n; inv++) for (const from of [55, 60, 65]) options.push(chordMidis(pc, t.qual, inv, from));
    const cost = c => prev ? c.reduce((a, x, i) => a + Math.abs(x - (prev[i] ?? prev[prev.length - 1])), 0) + (c.length !== prev.length ? 2 : 0)
      : Math.abs(c[0] - 60) + c.indexOf(c.find(x => mod12(x) === pc)) * 3;   // the first chord: near middle C, root position
    const rh = options.filter(c => c[0] >= 53 && c[c.length - 1] <= 79).sort((a, b) => cost(a) - cost(b))[0];
    prev = rh;
    const bass = 36 + mod12(pc - 0);                                 // C2 … B2
    const inv = rh.findIndex(x => mod12(x) === pc) === 0 ? 0 : n - rh.findIndex(x => mod12(x) === pc);
    return { name: names[pc] + QUAL[t.qual].sym, roman: t.roman, rh, lh: [bass], inv, pc, qual: t.qual };
  });
}

export { INV_NAMES, chordMidis, progressionVoicings };
