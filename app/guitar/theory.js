import { QUAL } from "./chords.js";

// ================= scales & chords (generated, nothing to paste) =================
const NOTES_S = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOTES_F = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const pcOf = n => NOTES_S.includes(n) ? NOTES_S.indexOf(n) : NOTES_F.indexOf(n);
const mod12 = x => ((x % 12) + 12) % 12;
const SCALES = {
  majeur:  { name: "majeur", iv: [0, 2, 4, 5, 7, 9, 11] },
  mineur:  { name: "mineur", iv: [0, 2, 3, 5, 7, 8, 10], minor: true },
  pentmin: { name: "pentatonisch mineur", iv: [0, 3, 5, 7, 10], minor: true },
  pentmaj: { name: "pentatonisch majeur", iv: [0, 2, 4, 7, 9] },
  blues:   { name: "blues", iv: [0, 3, 5, 7, 10], blue: 6, minor: true },
  harmmin: { name: "harmonisch mineur", iv: [0, 2, 3, 5, 7, 8, 11], minor: true },
  dorisch: { name: "dorisch", iv: [0, 2, 3, 5, 7, 9, 10], minor: true },
  mixo:    { name: "mixolydisch", iv: [0, 2, 4, 5, 7, 9, 10] }
};
const IVNAME = ["1", "b2", "2", "b3", "3", "4", "b5", "5", "b6", "6", "b7", "7"];
const OPEN = [40, 45, 50, 55, 59, 64];
          // low E → high e (MIDI)
const STR = ["E", "A", "D", "G", "B", "e"];
const noteName = (root, type, pc) => {
  const flat = /b/.test(root) || ((SCALES[type] || QUAL[type] || {}).minor ? ["D", "G", "C", "F"] : ["F"]).includes(root);
  return (flat ? NOTES_F : NOTES_S)[mod12(pc)];
};

export { IVNAME, NOTES_F, NOTES_S, OPEN, ROOTS, SCALES, STR, mod12, noteName, pcOf };
