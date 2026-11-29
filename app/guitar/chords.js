import { NOTES_F, NOTES_S, OPEN, mod12, pcOf } from "./theory.js";

// ---- chords ----
const CHORD_GROUPS = [
  ["Open majeur", { C: "x32010", D: "xx0232", E: "022100", G: "320003", A: "x02220" }],
  ["Open mineur", { Am: "x02210", Dm: "xx0231", Em: "022000" }],
  ["7-akkoorden", { A7: "x02020", B7: "x21202", C7: "x32310", D7: "xx0212", E7: "020100", G7: "320001" }],
  ["maj7 / m7", { Cmaj7: "x32000", Dmaj7: "xx0222", Fmaj7: "xx3210", Amaj7: "x02120", Am7: "x02010", Dm7: "xx0211", Em7: "022030" }],
  ["sus / add", { Asus2: "x02200", Asus4: "x02230", Dsus2: "xx0230", Dsus4: "xx0233", Esus4: "022200", Cadd9: "x32033", Csus2: "x30033", Gsus4: "3x0013", A7sus4: "x02030", E7sus4: "020200" }],
  ["Slash & meer", { "D/F#": "200232", "G/B": "x20003", "C/G": "332010", Bm7: "x20202", "F#m7": "242222" }],
  ["Barré", { F: "133211", Bb: "x13331", B: "x24442", Bm: "x24432", Cm: "x35543", "F#m": "244222", Gm: "355333", "C#m": "x46654" }],
  ["Powerchords", { E5: "022xxx", F5: "133xxx", G5: "355xxx", A5: "x022xx", C5: "x355xx", D5: "xx023x" }]
];
const CHORDS = Object.assign({}, ...CHORD_GROUPS.map(g => g[1]));
// ---- one chord in different places on the neck ----
const QUAL = {
  maj:  { name: "majeur", sym: "", iv: [0, 4, 7] },
  min:  { name: "mineur", sym: "m", iv: [0, 3, 7], minor: true },
  "7":  { name: "7", sym: "7", iv: [0, 4, 7, 10] },
  m7:   { name: "m7", sym: "m7", iv: [0, 3, 7, 10], minor: true },
  maj7: { name: "maj7", sym: "maj7", iv: [0, 4, 7, 11] },
  m7b5: { name: "halfverminderd (m7b5)", sym: "m7b5", iv: [0, 3, 6, 10], minor: true },
  dim:  { name: "verminderd", sym: "dim", iv: [0, 3, 6], minor: true },
  aug:  { name: "overmatig", sym: "aug", iv: [0, 4, 8] },
  sus2: { name: "sus2", sym: "sus2", iv: [0, 2, 7] },
  sus4: { name: "sus4", sym: "sus4", iv: [0, 5, 7] }
};
// CAGED: the open shapes, moved up so their root becomes the chosen root. [shape, open voicing, root of that open chord]
const CAGED = {
  maj:  [["C", "x32010", "C"], ["A", "x02220", "A"], ["G", "320003", "G"], ["E", "022100", "E"], ["D", "xx0232", "D"]],
  min:  [["C", "x3101x", "C"], ["A", "x02210", "A"], ["G", "310033", "G"], ["E", "022000", "E"], ["D", "xx0231", "D"]],
  "7":  [["C", "x32310", "C"], ["A", "x02020", "A"], ["G", "320001", "G"], ["E", "020100", "E"], ["D", "xx0212", "D"]],
  m7:   [["C", "x31313", "C"], ["A", "x02010", "A"], ["E", "020000", "E"], ["D", "xx0211", "D"]],
  maj7: [["C", "x32000", "C"], ["A", "x02120", "A"], ["G", "320002", "G"], ["E", "021100", "E"], ["D", "xx0222", "D"]],
  m7b5: [["A", "x0101x", "A"], ["D", "xx0111", "D"], ["E", "0x0333", "E"]]
};
const TRIAD_SETS = { gbe: [3, 4, 5], dgb: [2, 3, 4], adg: [1, 2, 3] };
const FAMILY = { caged: "CAGED-vormen", gbe: "drieklanken G-B-e", dgb: "drieklanken D-G-B", adg: "drieklanken A-D-G" };
const chordSym = (root, q) => root + QUAL[q].sym;
const chordLong = (root, q) => q === "maj" ? root + " majeur" : q === "min" ? root + " mineur" : chordSym(root, q);
const familyOk = (q, fam) => fam === "caged" ? !!CAGED[q] : QUAL[q].iv.length === 3;

function chordVoicings(d) {
  const r = pcOf(d.root), q = QUAL[d.qual], fam = d.family || "caged";
  if (!q || !familyOk(d.qual, fam)) return [];
  const out = [];
  if (fam === "caged") {
    CAGED[d.qual].forEach(([shape, open, oroot]) => {
      const base = open.split("").map(v => v === "x" ? "x" : +v);
      let shift = mod12(r - pcOf(oroot));
      const fr = base.map(v => v === "x" ? "x" : v + shift);
      if (Math.max(...fr.filter(v => v !== "x")) > 17) return;
      out.push({ name: shape + "-vorm", frets: fr });
    });
  } else {
    const strs = TRIAD_SETS[fam], want = q.iv.map(i => mod12(r + i)).sort().join();
    for (let a = 0; a <= 15; a++) for (let b = 0; b <= 15; b++) for (let c = 0; c <= 15; c++) {
      const fs = [a, b, c];
      if (Math.max(...fs) - Math.min(...fs) > 3) continue;
      const pcs = fs.map((f, i) => mod12(OPEN[strs[i]] + f));
      if (pcs.slice().sort().join() !== want) continue;
      const bass = mod12(pcs[0] - r);
      const inv = bass === 0 ? "Grondligging" : bass === q.iv[1] ? "1e omkering" : "2e omkering";
      const fr = ["x", "x", "x", "x", "x", "x"]; strs.forEach((s, i) => { fr[s] = fs[i]; });
      out.push({ name: inv, frets: fr });
    }
  }
  const low = v => Math.min(...v.frets.filter(f => f !== "x"));
  return out.sort((x, y) => low(x) - low(y) || Math.max(...x.frets.filter(f => f !== "x")) - Math.max(...y.frets.filter(f => f !== "x")));
}
// all chord tones on the neck (for the overview), only on the strings that the voicings use
function chordToneNotes(d) {
  const r = pcOf(d.root), iv = QUAL[d.qual].iv, strs = d.family && TRIAD_SETS[d.family] ? TRIAD_SETS[d.family] : [0, 1, 2, 3, 4, 5];
  const out = [];
  strs.forEach(s => { for (let f = 0; f <= 15; f++) { const dd = mod12(OPEN[s] + f - r); if (iv.includes(dd)) out.push({ s, f, p: OPEN[s] + f, d: dd }); } });
  return out;
}

// ---- chord progressions (roman numerals → chords in a key) ----
const PROGS = [   // [id, numerals, name, group]
  ["pop", "I V vi IV", "Pop-schema (Let It Be, With or Without You)", "Pop & rock"],
  ["fifties", "I vi IV V", "Jaren '50 (Stand By Me)", "Pop & rock"],
  ["vi-IV", "vi IV I V", "vi – IV – I – V (Zombie)", "Pop & rock"],
  ["I-IV-vi-V", "I IV vi V", "I – IV – vi – V", "Pop & rock"],
  ["royal", "IV V iii vi", "IV – V – iii – vi", "Pop & rock"],
  ["canon", "I V vi iii IV I IV V", "Canon van Pachelbel (8 akkoorden)", "Pop & rock"],
  ["creep", "I III IV iv", "I – III – IV – iv (Creep)", "Pop & rock"],
  ["mixo", "I bVII IV I", "I – bVII – IV (Sweet Home Alabama)", "Pop & rock"],
  ["bamba", "I IV V IV", "I – IV – V – IV (La Bamba, Twist and Shout)", "Pop & rock"],
  ["epic", "I bVI bVII I", "I – bVI – bVII – I (episch)", "Pop & rock"],
  ["vamp2", "I IV", "Twee akkoorden: I – IV", "Pop & rock"],
  ["blues12", "I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7", "12-maten blues", "Blues"],
  ["quick", "I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7", "12-maten blues, quick change", "Blues"],
  ["blues8", "I7 V7 IV7 IV7 I7 V7 I7 V7", "8-maten blues (Key to the Highway)", "Blues"],
  ["minblues", "i7 i7 i7 i7 iv7 iv7 i7 i7 bVI7 V7 i7 V7", "Mineur blues (The Thrill Is Gone)", "Blues"],
  ["jazz", "ii7 V7 Imaj7", "ii – V – I", "Jazz"],
  ["turn", "Imaj7 vi7 ii7 V7", "Turnaround I – vi – ii – V", "Jazz"],
  ["long251", "iii7 vi7 ii7 V7 Imaj7", "iii – vi – ii – V – I", "Jazz"],
  ["min251", "iiø V7 i7", "Mineur ii – V – i", "Jazz"],
  ["circle", "i7 iv7 bVII7 bIIImaj7 bVImaj7 iiø V7 i7", "Kwintencirkel in mineur (Autumn Leaves)", "Jazz"],
  ["andalus", "i bVII bVI V", "Andalusisch (Hit the Road Jack)", "Mineur"],
  ["minrock", "i bVI bIII bVII", "i – bVI – bIII – bVII", "Mineur"],
  ["watch", "i bVII bVI bVII", "i – bVII – bVI – bVII (All Along the Watchtower)", "Mineur"],
  ["minor", "i iv v i", "i – iv – v – i", "Mineur"],
  ["minV", "i iv V i", "i – iv – V – i (met majeur V)", "Mineur"],
  ["three", "I IV V", "Drie akkoorden: I – IV – V", "Folk & country"],
  ["folk", "I IV I V", "I – IV – I – V", "Folk & country"],
  ["country", "I I IV IV I I V V", "Country (2 maten per akkoord)", "Folk & country"],
  ["funk", "I7 IV7", "Funk-vamp I7 – IV7", "Soul & funk"],
  ["dorian", "i7 IV7", "Dorische vamp (Oye Como Va)", "Soul & funk"],
  ["soul", "Imaj7 IVmaj7", "Soul-vamp Imaj7 – IVmaj7", "Soul & funk"],
  ["vamp25", "ii7 V7", "ii7 – V7 vamp", "Soul & funk"]
];
const DEG = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };
// "bVII" → { semis: 10, qual: "maj", roman: "bVII" }; lowercase = minor, ° = dim, 7 / maj7 / m7 suffixes
function parseRoman(tok) {
  const m = String(tok).trim().match(/^([b#♭♯]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(ø|m7b5|°|o|dim|\+|aug|maj7|m7|7|sus2|sus4)?$/);
  if (!m) return null;
  const up = m[2] === m[2].toUpperCase(), suf = m[3] || "";
  let semis = DEG[m[2].toUpperCase()] + (/[b♭]/.test(m[1]) ? -1 : /[#♯]/.test(m[1]) ? 1 : 0);
  let qual = up ? "maj" : "min";
  if (suf === "ø" || suf === "m7b5") qual = "m7b5";
  else if (/^(°|o|dim)$/.test(suf)) qual = "dim";
  else if (/^(\+|aug)$/.test(suf)) qual = "aug";
  else if (suf === "maj7") qual = "maj7";
  else if (suf === "7") qual = up ? "7" : "m7";
  else if (suf === "m7") qual = "m7";
  else if (suf === "sus2" || suf === "sus4") qual = suf;
  return { semis: mod12(semis), qual, roman: m[1].replace("♭", "b").replace("♯", "#") + m[2] + (suf === "o" ? "°" : suf) };
}
const progTokens = d => String(d.prog || "").split(/[\s,–\-|]+/).filter(Boolean);
// a playable shape for chord <root><qual>: open from the list, else an E- or A-shape barre, else a triad
function shapeFor(rootName, qual, style, near) {
  const name = chordSym(rootName, qual);
  const alt = name.replace(/^([A-G])#/, (x, l) => NOTES_F[mod12(pcOf(l) + 1)]).replace(/^([A-G])b/, (x, l) => NOTES_S[mod12(pcOf(l) - 1)]);
  if (style === "drieklank") {
    const q3 = { "7": "maj", maj7: "maj", m7: "min", m7b5: "dim" }[qual] || qual;
    const vs = chordVoicings({ root: rootName, qual: q3, family: "gbe" });
    if (vs.length) {
      const pos = v => v.frets.filter(f => f !== "x").reduce((a, b) => a + b, 0) / 3;
      const best = vs.slice().sort((a, b) => Math.abs(pos(a) - near) - Math.abs(pos(b) - near))[0];
      return { name, frets: best.frets };
    }
  }
  if (style === "open") { const c = chordOf(name) || chordOf(alt); if (c) return { name, frets: c.frets }; }
  if (CAGED[qual]) {
    const opts = chordVoicings({ root: rootName, qual, family: "caged" }).filter(v => /^[EA]-/.test(v.name));
    if (opts.length) {
      const low = v => Math.min(...v.frets.filter(f => f !== "x"));
      return { name, frets: opts.slice().sort((a, b) => low(a) - low(b))[0].frets };
    }
  }
  const vs = chordVoicings({ root: rootName, qual, family: "dgb" });
  return vs.length ? { name, frets: vs[0].frets } : null;
}
function progressionChords(d) {
  const toks = progTokens(d).map(parseRoman);
  if (!toks.length || toks.some(t => !t)) return [];
  const minorKey = toks[0].qual === "min" || toks[0].qual === "m7";
  const flat = /b/.test(d.root) || (minorKey ? ["D", "G", "C", "F"] : ["F"]).includes(d.root);
  const names = flat ? NOTES_F : NOTES_S;
  let near = 6;
  return toks.map(t => {
    const r = names[mod12(pcOf(d.root) + t.semis)];
    const sh = shapeFor(r, t.qual, d.style || "open", near);
    if (sh && d.style === "drieklank") near = sh.frets.filter(f => f !== "x").reduce((a, b) => a + b, 0) / 3;
    return sh ? Object.assign(sh, { roman: t.roman }) : null;
  }).filter(Boolean);
}
const progName = d => (PROGS.find(p => p[1] === d.prog) || [])[2];
const progShort = d => { const n = progName(d); return n ? n.replace(/\s*\(.*\)$/, "") : null; };

// "C" or a custom "Hendrix=x76780" → { name, frets: ["x",3,2,0,1,0] }
function chordOf(c) {
  const [name, shape] = c.includes("=") ? c.split("=") : [c, CHORDS[c]];
  if (!shape) return null;
  const frets = (shape.length === 6 ? shape.split("") : shape.split(/[\s,.-]+/)).map(v => /x/i.test(v) ? "x" : +v);
  return frets.length === 6 && frets.every(v => v === "x" || v >= 0) ? { name, frets } : null;
}

export { CAGED, CHORDS, CHORD_GROUPS, DEG, FAMILY, PROGS, QUAL, TRIAD_SETS, chordLong, chordOf, chordSym, chordToneNotes, chordVoicings, familyOk, parseRoman, progName, progShort, progTokens, progressionChords, shapeFor };
