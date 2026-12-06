import { NOTES_F, NOTES_S, SCALES, mod12, pcOf } from "../guitar/theory.js";

// ================= cello: strings, fingering, notes on the staff =================
// Strings low → high: C2 G2 D3 A3 (MIDI 36 43 50 57). In the first position the fingers lie a half step apart:
// open, 1 = a whole step up (a half step: the 1st finger stretched back), 2, 3, 4 = up to a fourth above the open
// string. Above the A string's 4th finger (D4) the hand goes to the 4th position on the A string (1 = E4 … 4 = G4).
const CELLO = [36, 43, 50, 57], STRINGS = ["C", "G", "D", "A"];
const FINGER = [0, 1, 1, 2, 3, 4];           // half steps above the open string → finger, first position
const HIGH = { 7: 1, 8: 2, 9: 3, 10: 4 };     // on the A string, 4th position
const LOWEST = 36, HIGHEST = 67;              // C2 … G4: what the scales here can reach

// where a note is played: { s (string 0–3), finger, pos ("1" / "4"), back (1st finger stretched back), ext (forward) }
// the highest string that has it in the first position (open strings where they can be), else the A string higher up
function placeOf(m) {
  for (let s = 3; s >= 0; s--) {
    const off = m - CELLO[s];
    if (off >= 0 && off <= 5) return { s, finger: FINGER[off], pos: "1", back: off === 1 };
  }
  // a half step more: the 4th finger with the hand stretched forward (extended position), e.g. F# on the C string
  for (let s = 3; s >= 0; s--) if (m - CELLO[s] === 6) return { s, finger: 4, pos: "1", ext: true };
  const off = m - CELLO[3];
  if (HIGH[off] != null) return { s: 3, finger: HIGH[off], pos: "4" };
  return null;
}

// spelled notes of a scale: [{ midi, letter (0–6, C…B), acc (−1, 0, 1) }], up (and down if both)
const LET = "CDEFGAB", NAT = [0, 2, 4, 5, 7, 9, 11];
// half steps above the root → letters above it (b3 = a third, #4 / b5 = a fifth's letter for the blue note…)
const STEP = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
function spell(rootName, type, octaves, startMidi) {
  const iv = SCALES[type].iv, l0 = LET.indexOf(rootName[0]), out = [];
  for (let o = 0; o < octaves; o++) iv.forEach((x, i) => {
    const midi = startMidi + 12 * o + x, letter = (l0 + STEP[x]) % 7;
    // the accidental that makes this letter that pitch
    let acc = mod12(midi) - NAT[letter]; if (acc > 6) acc -= 12; if (acc < -6) acc += 12;
    out.push({ midi, letter, acc });
  });
  out.push({ midi: startMidi + 12 * octaves, letter: l0, acc: out[0].acc });
  return out;
}
// the key signature: which letters are sharp or flat (major key, or the natural minor for minor scales)
function keySig(rootName, minor) {
  const sig = {}, base = spell(rootName, minor ? "mineur" : "majeur", 1, 48 + pcOf(rootName));
  base.forEach(n => { sig[n.letter] = n.acc; });
  return sig;
}
// one note in abc: accidental only where it differs from the key, octave marks (C, = C3, C,, = C2)
function abcNote(n, sig) {
  const oct = Math.floor((n.midi - n.acc) / 12) - 1, L = LET[n.letter];
  const acc = n.acc === (sig[n.letter] || 0) ? "" : n.acc === 1 ? "^" : n.acc === -1 ? "_" : n.acc === 0 ? "=" : n.acc === 2 ? "^^" : "__";
  return acc + (oct >= 5 ? L.toLowerCase() + "'".repeat(oct - 5) : L + ",".repeat(Math.max(0, 4 - oct)));
}
// abc key name: "Bb", "F#m"
const abcKey = (root, minor) => root + (minor ? "m" : "");
// the lowest root from C2 up, and how many octaves fit below G4
function scaleRange(root, octaves) {
  const start = LOWEST + mod12(pcOf(root) - LOWEST);
  const fit = Math.max(1, Math.min(octaves, Math.floor((HIGHEST - start) / 12)));
  return { start, octaves: fit };
}
const noteName = (m, flat) => (flat ? NOTES_F : NOTES_S)[mod12(m)] + (Math.floor(m / 12) - 1);

export { CELLO, HIGHEST, LOWEST, STRINGS, abcKey, abcNote, keySig, noteName, placeOf, scaleRange, spell };
