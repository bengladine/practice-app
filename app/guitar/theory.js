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
// Tunings: open strings low → high (MIDI) and their names (highest string in lower case, like tab).
// Drills store the key ("dropd"), songs free text ("Drop D"); tuningOf understands both. Unknown or empty = standard.
const TUNINGS = {
  standaard: { name: "Standaard", open: OPEN, names: STR },
  dropd:     { name: "Drop D", open: [38, 45, 50, 55, 59, 64], names: ["D", "A", "D", "G", "B", "e"] },
  halfdown:  { name: "Half lager (Eb)", open: [39, 44, 49, 54, 58, 63], names: ["Eb", "Ab", "Db", "Gb", "Bb", "eb"] },
  dropc:     { name: "Drop C", open: [36, 43, 48, 53, 57, 62], names: ["C", "G", "C", "F", "A", "d"] },
  openg:     { name: "Open G", open: [38, 43, 50, 55, 59, 62], names: ["D", "G", "D", "G", "B", "d"] },
  opend:     { name: "Open D", open: [38, 45, 50, 54, 57, 62], names: ["D", "A", "D", "F#", "A", "d"] },
  dadgad:    { name: "DADGAD", open: [38, 45, 50, 55, 57, 62], names: ["D", "A", "D", "G", "A", "d"] }
};
const tuningKey = t => {
  const k = String(t || "").toLowerCase().replace(/[^a-z0-9#]/g, "");
  if (TUNINGS[k]) return k;
  const alias = { standard: "standaard", eb: "halfdown", halfstepdown: "halfdown", halflager: "halfdown", eadgbe: "standaard" }[k];
  return alias || Object.keys(TUNINGS).find(x => TUNINGS[x].name.toLowerCase().replace(/[^a-z0-9#]/g, "") === k) || "standaard";
};
const tuningOf = item => TUNINGS[tuningKey(item && item.tuning)];
// " · Drop D" after a title, nothing for standard
const tuningSuffix = item => tuningKey(item && item.tuning) === "standaard" ? "" : " · " + tuningOf(item).name;
const noteName = (root, type, pc) => {
  const flat = /b/.test(root) || ((SCALES[type] || QUAL[type] || {}).minor ? ["D", "G", "C", "F"] : ["F"]).includes(root);
  return (flat ? NOTES_F : NOTES_S)[mod12(pc)];
};

export { IVNAME, NOTES_F, NOTES_S, OPEN, ROOTS, SCALES, STR, TUNINGS, mod12, noteName, pcOf, tuningKey, tuningOf, tuningSuffix };
