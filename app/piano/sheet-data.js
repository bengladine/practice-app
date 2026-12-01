// Sheet music data, without the browser (the request agent and the tests use it too): generated sight-reading
// pieces, public-domain melodies with chord symbols, single notes for note reading, and a small reader for the
// ABC subset used here (so the app can play what it shows). Times are in quarter notes.

// ---- keys: [id, label, tonic letter index (C=0 … B=6), accidentals per letter (+1 sharp, -1 flat), minor] ----
const KEYS = [
  ["C", "C majeur", 0, {}], ["G", "G majeur", 4, { 3: 1 }], ["F", "F majeur", 3, { 6: -1 }],
  ["D", "D majeur", 1, { 3: 1, 0: 1 }], ["Bb", "Bes majeur", 6, { 6: -1, 2: -1 }], ["Am", "A mineur", 5, {}, true]
];
const keyOf = id => KEYS.find(k => k[0] === id) || KEYS[0];
const LETTERS = ["C", "D", "E", "F", "G", "A", "B"], SEMI = [0, 2, 4, 5, 7, 9, 11];
// a diatonic step number (0 = the C of middle C's octave, 7 = the C above) → MIDI in a key / → ABC text
const midiOf = (n, key) => { const l = ((n % 7) + 7) % 7; return 60 + 12 * Math.floor(n / 7) + SEMI[l] + (keyOf(key)[3][l] || 0); };
function abcNote(n) {
  const l = ((n % 7) + 7) % 7, oct = Math.floor(n / 7);
  if (oct >= 1) return LETTERS[l].toLowerCase() + "'".repeat(oct - 1);
  return LETTERS[l] + ",".repeat(-oct);
}
const abcLen = q => q === 1 ? "" : q === .5 ? "/" : q === .25 ? "/4" : q === 1.5 ? "3/2" : q === .75 ? "3/4" : String(q);

// ---- sight-reading: a short piece at a level ----
// level 1: right hand, five notes (tonic … fifth), quarters and halves; 2: an octave, eighths, left hand a whole
// note per bar; 3: dotted rhythms, left hand halves (root, fifth); 4: wider range, more eighths, every key.
const LEVELS = [["1", "Niveau 1: vijf noten, rechterhand"], ["2", "Niveau 2: een octaaf, linkerhand erbij"], ["3", "Niveau 3: gepunteerd, linkerhand in halven"], ["4", "Niveau 4: groter bereik, meer achtsten"]];
const RHYTHMS = {
  1: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [2, 2], [1, 1, 1, 1], [4]],
  2: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [.5, .5, 1, 1, 1], [1, .5, .5, 2], [1, 1, .5, .5, 1], [2, 2]],
  3: [[1, 1, 1, 1], [1.5, .5, 1, 1], [1, 1, 1.5, .5], [.5, .5, 1, .5, .5, 1], [2, 1.5, .5], [1, .5, .5, 2]],
  4: [[.5, .5, .5, .5, 1, 1], [1.5, .5, .5, .5, 1], [1, .5, .5, .5, .5, 1], [.5, .5, 1, 1.5, .5], [1, 1, .5, .5, .5, .5]]
};
// a small seeded random (the same seed = the same piece, so it survives a reload)
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function sightPiece({ level = "1", key = "C", seed = 1, bars = 8 } = {}) {
  const r = rng(seed || 1), pick = a => a[Math.floor(r() * a.length)], k = keyOf(key), lv = +level || 1;
  const t = k[2] + (k[2] > 4 ? -7 : 0);                    // the tonic as a step number near middle C
  const [lo, hi] = lv === 1 ? [t, t + 4] : lv === 2 ? [t - 1, t + 7] : lv === 3 ? [t - 2, t + 8] : [t - 3, t + 10];
  // the harmony: I IV V I, twice (minor: i iv V i); chord = scale degrees from the tonic
  const plan = [0, 3, 4, 0, 0, 3, 4, 0].slice(0, bars), tones = d => [d, d + 2, d + 4];
  const mel = [], lh = [];
  let cur = t, time = 0;
  plan.forEach((deg, b) => {
    const last = b === bars - 1;
    const rhythm = last ? (lv === 1 ? [4] : [2, 2]) : pick(RHYTHMS[Math.min(lv, 4)]);
    rhythm.forEach((len, i) => {
      let n;
      if (last && i === rhythm.length - 1) n = t + (lv >= 2 && t + 7 <= hi && r() < .3 ? 7 : 0);      // end on the tonic
      else if (i === 0) {                                     // the first note of a bar: a chord tone near where we are
        const opts = tones(deg).flatMap(x => [t + x - 7, t + x, t + x + 7]).filter(x => x >= lo && x <= hi);
        n = opts.sort((a, b2) => Math.abs(a - cur) - Math.abs(b2 - cur))[0] ?? cur;
      } else {                                                // then mostly steps, sometimes a skip of a third
        const step = r() < .75 ? (r() < .5 ? 1 : -1) : (r() < .5 ? 2 : -2);
        n = Math.max(lo, Math.min(hi, cur + step));
        if (n === cur) n = cur + (cur + 1 <= hi ? 1 : -1);
      }
      mel.push({ t: time, d: len, n }); cur = n; time += len;
    });
    // the left hand: level 2 a whole note (the root), level 3+ root and fifth in halves, an octave or two lower
    const base = t + deg - 7;                                // an octave below the tonic: C3, F3, G3 in C
    if (lv === 2) lh.push({ t: b * 4, d: 4, n: base });
    if (lv >= 3) { lh.push({ t: b * 4, d: 2, n: base }); lh.push({ t: b * 4 + 2, d: 2, n: last ? base : base + 4 }); }
  });
  // ABC: a voice per hand; bars every 4 quarters
  const voice = (notes, clef) => {
    let s = "", tt = 0;
    notes.forEach(x => { s += abcNote(x.n) + abcLen(x.d) + " "; tt += x.d; if (Math.abs(tt % 4) < 1e-9) s += "| "; });
    return "[V:" + clef + "] " + s.replace(/\| $/, "|]");
  };
  const abc = ["X:1", "M:4/4", "L:1/4", "K:" + (k[4] ? "Am" : k[0]),
    lh.length ? "%%score {R L}" : "", lh.length ? "V:R clef=treble" : "", lh.length ? "V:L clef=bass" : "",
    lh.length ? voice(mel, "R") : voice(mel, "R").replace("[V:R] ", ""), lh.length ? voice(lh, "L") : ""].filter(Boolean).join("\n");
  const events = mel.map(x => ({ t: x.t, d: x.d, midi: midiOf(x.n, key), hand: "r" })).concat(lh.map(x => ({ t: x.t, d: x.d, midi: midiOf(x.n, key), hand: "l" })));
  return { abc, events: events.sort((a, b) => a.t - b.t), bars, length: bars * 4 };
}

// ---- melodies to accompany: public domain, with a suggested harmonisation (chord symbols in quotes) ----
// [id, title, ABC body (L:1/4), meter, key]
const TUNES = [
  ["twinkle", "Altijd is Kortjakje ziek (Twinkle Twinkle)", '"C"C C G G | "F"A A "C"G2 | "F"F F "C"E E | "G"D D "C"C2 | "C"G G "F"F F | "C"E E "G"D2 | "C"G G "F"F F | "C"E E "G"D2 | "C"C C G G | "F"A A "C"G2 | "F"F F "C"E E | "G"D D "C"C2 |]', "4/4", "C"],
  ["ode", "Ode an die Freude (Beethoven)", '"C"E E F G | "G"G F E D | "C"C C D E | "G"E3/2 D/ D2 | "C"E E F G | "G"G F E D | "C"C C D E | "G"D3/2 C/ "C"C2 |]', "4/4", "C"],
  ["jacques", "Vader Jacob (Frère Jacques)", '"C"C D E C | C D E C | "C"E F G2 | E F G2 | "C"G/A/G/F/ E C | G/A/G/F/ E C | "C"C "G"G, "C"C2 | C "G"G, "C"C2 |]', "4/4", "C"],
  ["jingle", "Jingle Bells (refrein)", '"C"E E E2 | E E E2 | E G C3/2 D/ | E4 | "F"F F F3/2 F/ | "C"F E E E/E/ | "D7"E D D E | "G7"D2 G2 | "C"E E E2 | E E E2 | E G C3/2 D/ | E4 | "F"F F F F | "C"F E E E/E/ | "G7"G G F D | "C"C4 |]', "4/4", "C"],
  ["grace", "Amazing Grace", 'D | "G"G2 B/G/ | B2 A | "C"G2 E | "G"D2 D | G2 B/G/ | B2 A/B/ | "D"d3- | d2 B | "G"d2 B/G/ | B2 A | "C"G2 E | "G"D2 D | G2 B/G/ | "D"B2 A | "G"G3- | G2 |]', "3/4", "G"]
];

// reads the ABC subset used above: chords in quotes, notes A–G/a–g with , and ' and ^ _ =, lengths (2, 3/2, /, /4),
// rests z, ties -, bars. Returns { notes: [{ t, d, midi }], chords: [{ t, name }], length }.
function readAbc(body, key = "C") {
  const notes = [], chords = [], bars = [0];
  const re = /"([^"]+)"|([_^=]?)([A-Ga-g])([,']*)(\d*\/?\d*)(-?)|z(\d*\/?\d*)|\|\]?|\s+/g;
  let m, t = 0, tieFrom = null;
  const len = s => { if (!s) return 1; if (s === "/") return .5; const [a, b] = s.split("/"); return (a ? +a : 1) / (s.includes("/") ? (b ? +b : 2) : 1); };
  while ((m = re.exec(body))) {
    if (m[1]) { chords.push({ t, name: m[1] }); continue; }
    if (m[3]) {
      const lower = m[3] === m[3].toLowerCase(), l = LETTERS.indexOf(m[3].toUpperCase());
      let n = l + (lower ? 7 : 0) + (m[4].match(/'/g) || []).length * 7 - (m[4].match(/,/g) || []).length * 7;
      let midi = midiOf(n, key);
      if (m[2]) midi = 60 + 12 * Math.floor(n / 7) + SEMI[((n % 7) + 7) % 7] + (m[2] === "^" ? 1 : m[2] === "_" ? -1 : 0);
      const d = len(m[5]);
      if (tieFrom && tieFrom.midi === midi) tieFrom.d += d; else notes.push({ t, d, midi });
      tieFrom = m[6] ? (tieFrom && tieFrom.midi === midi ? tieFrom : notes[notes.length - 1]) : null;
      t += d; continue;
    }
    if (m[7] !== undefined && m[0][0] === "z") { t += len(m[7]); tieFrom = null; continue; }
    if (m[0][0] === "|" && t > bars[bars.length - 1]) bars.push(t);
  }
  if (bars[bars.length - 1] >= t) bars.pop();
  return { notes, chords, length: t, bars };
}
const tuneAbc = (tune, showChords) => ["X:1", "T:" + tune[1], "M:" + tune[3], "L:1/4", "K:" + tune[4], showChords ? tune[2] : tune[2].replace(/"[^"]*"/g, "")].join("\n");

// ---- note reading: one note on a staff ----
// [id, label, clef, low step, high step, accidentals?]
const NOTE_SETS = [
  ["treble", "Vioolsleutel: C4 tot G5", "treble", 0, 11, false], ["bass", "Bassleutel: F2 tot C4", "bass", -11, 0, false],
  ["both", "Beide sleutels", "both", -11, 11, false], ["acc", "Beide sleutels, met kruizen en mollen", "both", -11, 11, true]
];
function readingNote(set, r = Math.random) {
  const s = NOTE_SETS.find(x => x[0] === set) || NOTE_SETS[0];
  const n = s[3] + Math.floor(r() * (s[4] - s[3] + 1));
  const acc = s[5] && r() < .35 ? (r() < .5 ? 1 : -1) : 0;
  const clef = s[2] === "both" ? (n < 0 ? "bass" : n > 0 ? "treble" : r() < .5 ? "bass" : "treble") : s[2];
  const midi = 60 + 12 * Math.floor(n / 7) + SEMI[((n % 7) + 7) % 7] + acc;
  return { n, acc, clef, midi, abc: "X:1\nL:1/1\nK:C clef=" + clef + "\n" + (acc ? (acc > 0 ? "^" : "_") : "") + abcNote(n) + "|" };
}

export { KEYS, LEVELS, NOTE_SETS, TUNES, abcLen, abcNote, keyOf, midiOf, readAbc, readingNote, sightPiece, tuneAbc };
