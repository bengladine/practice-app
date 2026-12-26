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
  harmmin: { name: "harmonisch mineur", iv: [0, 2, 3, 5, 7, 8, 11], minor: true, spell: true },
  dorisch: { name: "dorisch", iv: [0, 2, 3, 5, 7, 9, 10], minor: true },
  mixo:    { name: "mixolydisch", iv: [0, 2, 4, 5, 7, 9, 10] },
  // two Arabic maqamat that fit ordinary semitones (Kurd = phrygian, Hijaz = phrygian with a major third)
  frygisch: { name: "frygisch (Kurd)", iv: [0, 1, 3, 5, 7, 8, 10], minor: true, spell: true },
  hijaz:   { name: "Hijaz", iv: [0, 1, 4, 5, 7, 8, 10], spell: true },
  // arpeggios: the chord's notes (bass lines, solos)
  arpmaj:  { name: "arpeggio majeur", iv: [0, 4, 7] },
  arpmin:  { name: "arpeggio mineur", iv: [0, 3, 7], minor: true },
  arp7:    { name: "arpeggio dominant 7", iv: [0, 4, 7, 10] },
  arpm7:   { name: "arpeggio mineur 7", iv: [0, 3, 7, 10], minor: true },
  arpmaj7: { name: "arpeggio majeur 7", iv: [0, 4, 7, 11] }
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
  dadgad:    { name: "DADGAD", open: [38, 45, 50, 55, 57, 62], names: ["D", "A", "D", "G", "A", "d"] },
  // bass (an octave below the guitar's lowest four strings); bass: true = only offered for bass items
  bas:       { name: "Standaard (E A D G)", open: [28, 33, 38, 43], names: ["E", "A", "D", "G"], bass: true },
  bas5:      { name: "5 snaren (B E A D G)", open: [23, 28, 33, 38, 43], names: ["B", "E", "A", "D", "G"], bass: true },
  basdropd:  { name: "Drop D (D A D G)", open: [26, 33, 38, 43], names: ["D", "A", "D", "G"], bass: true },
  // ukulele (string 1 = the G nearest your chin; standard is re-entrant: that G is higher than the C next to it)
  uke:       { name: "Standaard (G C E A)", open: [67, 60, 64, 69], names: ["G", "C", "E", "A"], uke: true },
  ukelowg:   { name: "Lage G (G C E A)", open: [55, 60, 64, 69], names: ["G", "C", "E", "A"], uke: true },
  uked:      { name: "D-stemming (A D F# B)", open: [69, 62, 66, 71], names: ["A", "D", "F#", "B"], uke: true },
  ukebari:   { name: "Bariton (D G B E)", open: [50, 55, 59, 64], names: ["D", "G", "B", "E"], uke: true }
};
// which instruments a tuning is for: guitar (no flag), bass, ukulele
const famOf = ins => ins === "bass" ? "bass" : ins === "ukulele" ? "uke" : "guitar";
const famOfTuning = k => TUNINGS[k].bass ? "bass" : TUNINGS[k].uke ? "uke" : "guitar";
const tuningKey = t => {
  const k = String(t || "").toLowerCase().replace(/[^a-z0-9#]/g, "");
  if (TUNINGS[k]) return k;
  const alias = { standard: "standaard", eb: "halfdown", halfstepdown: "halfdown", halflager: "halfdown", eadgbe: "standaard" }[k];
  return alias || Object.keys(TUNINGS).find(x => TUNINGS[x].name.toLowerCase().replace(/[^a-z0-9#]/g, "") === k) || "standaard";
};
// An item that says its instrument gets a tuning of that instrument (a bass item without one: standard bass);
// one that doesn't (a preview, an older guitar item) gets what its tuning says.
const tuningKeyOf = item => {
  const k = tuningKey(item && item.tuning);
  if (!item || !item.instrument) return k;
  const fam = famOf(item.instrument);
  return famOfTuning(k) === fam ? k : defaultTuning(item.instrument);
};
const tuningOf = item => TUNINGS[tuningKeyOf(item)];
// the tunings to choose from for an instrument
const tuningsFor = ins => Object.entries(TUNINGS).filter(([k]) => famOfTuning(k) === famOf(ins));
function defaultTuning(ins) { return ins === "bass" ? "bas" : ins === "ukulele" ? "uke" : "standaard"; }
// " · Drop D" after a title, nothing for standard
const tuningSuffix = item => ["standaard", "bas", "uke"].includes(tuningKeyOf(item)) ? "" : " · " + tuningOf(item).name;
// Re-entrant tunings (ukulele G C E A): a string lower in the list sounds higher than the next. For positions and
// shapes, work as if that string were an octave lower (frets stay the same), then give its notes their real pitch.
const reentrant = open => open.length > 1 && open[0] > open[1];
const linearOpen = open => reentrant(open) ? [open[0] - 12].concat(open.slice(1)) : open;
// scales with both sharps and flats (spell: true): one letter per note, D Eb F# G A Bb C. Null when that takes a double flat.
function spelled(root, iv) {
  const L = "CDEFGAB", out = {};
  for (let i = 0; i < iv.length; i++) {
    const l = L[(L.indexOf(root[0]) + i) % 7], pc = mod12(pcOf(root) + iv[i]), acc = ["", "#", "b"][[0, 1, 11].indexOf(mod12(pc - pcOf(l)))];
    if (acc == null) return null;
    out[pc] = l + acc;
  }
  return out;
}
const noteName = (root, type, pc) => {
  const own = (SCALES[type] || {}).spell && spelled(root, SCALES[type].iv);
  if (own && own[mod12(pc)]) return own[mod12(pc)];
  const flat = /b/.test(root) || ((SCALES[type] || QUAL[type] || {}).minor ? ["D", "G", "C", "F"] : ["F"]).includes(root);
  return (flat ? NOTES_F : NOTES_S)[mod12(pc)];
};

export { IVNAME, NOTES_F, NOTES_S, OPEN, ROOTS, SCALES, STR, TUNINGS, defaultTuning, famOf, linearOpen, reentrant, mod12, noteName, pcOf, tuningKey, tuningKeyOf, tuningOf, tuningSuffix, tuningsFor };
