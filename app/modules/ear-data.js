// Ear training data, without the browser (the request agent in agent/ uses it too).
// Intervals: [semitones, name]; chords: keys of QUAL in guitar/chords.js. Each level adds to the one before.
const INTERVALS = [[1, "kleine secunde"], [2, "grote secunde"], [3, "kleine terts"], [4, "grote terts"], [5, "reine kwart"], [6, "tritonus"],
  [7, "reine kwint"], [8, "kleine sext"], [9, "grote sext"], [10, "kleine septiem"], [11, "grote septiem"], [12, "octaaf"]];
const INT_LEVELS = [["1", "Kwart, kwint, octaaf", [5, 7, 12]], ["2", "Tertsen, kwart, kwint, octaaf", [3, 4, 5, 7, 12]],
  ["3", "Secunden tot sexten, octaaf", [1, 2, 3, 4, 5, 7, 8, 9, 12]], ["4", "Alle intervallen", INTERVALS.map(i => i[0])]];
const CHORD_LEVELS = [["1", "Majeur, mineur", ["maj", "min"]], ["2", "Majeur, mineur, verminderd, overmatig", ["maj", "min", "dim", "aug"]],
  ["3", "Majeur, mineur en septiemakkoorden", ["maj", "min", "7", "maj7", "m7"]], ["4", "Alles", ["maj", "min", "dim", "aug", "7", "maj7", "m7", "m7b5", "sus2", "sus4"]]];
const WHATS = [["int", "Intervallen"], ["akk", "Akkoorden"]];
const DIRS = [["op", "Stijgend"], ["neer", "Dalend"], ["samen", "Samen (tegelijk)"], ["mix", "Door elkaar"]];

const defaults = s => ({ what: s.what === "akk" ? "akk" : "int", level: ["1", "2", "3", "4"].includes(String(s.level)) ? String(s.level) : "1",
  dir: DIRS.some(x => x[0] === s.dir) ? s.dir : "op" });
// the answers for an item: interval semitones or chord keys
const answersOf = d => d.what === "akk" ? CHORD_LEVELS.find(l => l[0] === d.level)[2] : INT_LEVELS.find(l => l[0] === d.level)[2];

export { CHORD_LEVELS, DIRS, INTERVALS, INT_LEVELS, WHATS, answersOf, defaults };
