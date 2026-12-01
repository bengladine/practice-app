// Organ pedal lines, without the browser (the request agent and the tests use it too).
import { PROGS, QUAL } from "../guitar/chords.js";
import { ROOTS, SCALES, mod12, pcOf } from "../guitar/theory.js";
import { progressionVoicings } from "./voicing.js";

const PATTERNS = [["steps", "Stappen door de toonladder"], ["root5", "Grondtoon en kwint per akkoord"], ["octave", "Octaafsprongen per akkoord"],
  ["walk", "Wandelende bas"], ["root", "Alleen de grondtoon, het manuaal speelt mee"]];
const CHORD_PATTERNS = ["root5", "octave", "walk", "root"];
const defaults = s => ({ pattern: PATTERNS.some(p => p[0] === s.pattern) ? s.pattern : "steps", root: ROOTS.includes(s.root) ? s.root : "C",
  prog: PROGS.some(p => p[1] === s.prog) ? s.prog : PROGS[0][1], pedalOn: s.pedalOn !== false, bpm: +s.bpm || 60 });
const LO = 36, HI = 62;                                          // C2 … D4 on the board
// the lowest note of pitch class pc on the pedal, from C2 (and not above B2, so the line stays low)
const low = pc => LO + mod12(pc - LO);

// the line: [{ midi, foot, chord? }] one per beat; chord = the manual's chord on the first beat of each chord
function pedalLine(d) {
  const out = [];
  if (d.pattern === "steps") {
    const iv = SCALES.majeur.iv, r = low(pcOf(d.root)), up = iv.map(x => r + x).concat(r + 12);
    up.concat(up.slice(1, -1).reverse()).forEach((m, i) => out.push({ midi: m, foot: i % 2 ? "R" : "L" }));
    return out;
  }
  const chords = progressionVoicings(d);
  chords.forEach((c, i) => {
    const r = low(c.pc), fifth = r + 7, next = chords[(i + 1) % chords.length], third = r + QUAL[c.qual].iv[1];
    // root–fifth in half notes (hymn style): the root on 1 with the left foot, the fifth on 3 with the right
    const notes = d.pattern === "root5" ? [r, null, fifth, null] : d.pattern === "octave" ? [r, r + 12, r, r + 12]
      : d.pattern === "walk" ? [r, third, fifth, low(next.pc) + (low(next.pc) > fifth ? -1 : 1)] : [r, null, null, null];
    notes.forEach((m, b) => out.push({ midi: m, foot: m == null ? "" : d.pattern === "root5" ? (b === 0 ? "L" : "R") : b % 2 ? "R" : "L", chord: b === 0 ? c : null, name: c.name }));
  });
  return out;
}

export { CHORD_PATTERNS, HI, LO, PATTERNS, defaults, low, pedalLine };
