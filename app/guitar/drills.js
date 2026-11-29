import { el, pad, prefs, put, rid, savePrefs, slug, toast, todayKey } from "../core/dom.js";
import { audio, metro, setAudio, setMetro, startMetronome, stopMetronome, vizStart } from "../core/metronome.js";
import { practiceHref, reload, secState, setSec, temposOf } from "../core/state.js";
import { store } from "../core/store.js";
import { partsOf } from "./tab.js";
import { field, overlay } from "../screens/forms.js";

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
const OPEN = [40, 45, 50, 55, 59, 64];          // low E → high e (MIDI)
const STR = ["E", "A", "D", "G", "B", "e"];
const noteName = (root, type, pc) => {
  const flat = /b/.test(root) || ((SCALES[type] || QUAL[type] || {}).minor ? ["D", "G", "C", "F"] : ["F"]).includes(root);
  return (flat ? NOTES_F : NOTES_S)[mod12(pc)];
};

// One position = 2 notes per string (pentatonic/blues: the 5 standard boxes) or 3 per string (7-note scales),
// starting on scale degree <pos> on the low E string. "oct" = one octave from the root, "hals" = all notes, frets 0-15.
function scaleNotes(root, type, pos) {
  const sc = SCALES[type], r = pcOf(root), iv = sc.iv;
  const deg = p => mod12(p - r);
  if (pos === "hals") {
    const out = [];
    OPEN.forEach((o, s) => { for (let f = 0; f <= 15; f++) { const d = deg(o + f); if (iv.includes(d) || d === sc.blue) out.push({ s, f, p: o + f, d }); } });
    return out;
  }
  const k = iv.length >= 7 ? 3 : 2;
  const start = pos === "oct" ? 0 : (+pos - 1) % iv.length;
  for (const shift of [0, 12]) {
    let p = OPEN[0] + mod12(r + iv[start] - OPEN[0]) + shift, ok = true;
    const out = [];
    for (let s = 0; s < 6 && ok; s++) for (let j = 0; j < k; j++) {
      const f = p - OPEN[s];
      if (f < 0) { ok = false; break; }
      out.push({ s, f, p, d: deg(p) });
      do p++; while (!iv.includes(deg(p)));
    }
    if (!ok) continue;
    if (sc.blue != null) {           // blues: add the b5 wherever it falls inside the box
      const lo = Math.min(...out.map(n => n.f)), hi = Math.max(...out.map(n => n.f));
      OPEN.forEach((o, s) => { for (let f = lo; f <= hi; f++) if (deg(o + f) === sc.blue && !out.some(n => n.p === o + f)) {
        const mine = out.filter(n => n.s === s);
        if (mine.length && o + f > Math.min(...mine.map(n => n.p)) && o + f < Math.max(...mine.map(n => n.p)) + 3) out.push({ s, f, p: o + f, d: sc.blue });
      } });
    }
    out.sort((a, b) => a.p - b.p);
    if (pos === "oct") return out.filter(n => n.p <= out[0].p + 12);
    return out;
  }
  return [];
}
function positionOptions(root, type) {
  const n = SCALES[type].iv.length, opts = [["oct", "1 octaaf (beginner)"]];
  for (let i = 1; i <= n; i++) {
    const notes = scaleNotes(root, type, String(i));
    if (!notes.length) continue;
    const lo = Math.min(...notes.map(x => x.f)), hi = Math.max(...notes.map(x => x.f));
    opts.push([String(i), "Positie " + i + " · fret " + lo + "–" + hi]);
  }
  opts.push(["hals", "Hele hals (fret 0–15)"]);
  return opts;
}
const posLabel = (root, type, pos) => (positionOptions(root, type).find(o => o[0] === pos) || [, ""])[1].replace(/ \(beginner\)/, "");
const scaleTitle = d => d.root + " " + SCALES[d.type].name + (d.pos === "hals" ? " · hele hals" : d.pos === "oct" ? " · 1 octaaf" : " · positie " + d.pos);

// tab of the scale up and down (as text, like a printed exercise)
function scaleTab(notes) {
  if (!notes.length) return "";
  const seq = notes.concat(notes.slice(0, -1).reverse());
  const rows = [];
  for (let i = 0; i < seq.length; i += 16) {
    const part = seq.slice(i, i + 16);
    rows.push([5, 4, 3, 2, 1, 0].map(s => STR[s] + "|-" + part.map(n => (n.s === s ? String(n.f) : "").padEnd(2, "-") + "-").join("") + "|").join("\n"));
  }
  return rows.join("\n\n");
}

const SVGNS = "http://www.w3.org/2000/svg";
function sv(tag, attrs, ...kids) {
  const n = document.createElementNS(SVGNS, tag);
  for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
  kids.forEach(k => k != null && n.append(typeof k === "string" ? document.createTextNode(k) : k));
  return n;
}
// Fretboard: high e on top (like tab). Returns { svg, hit(note) } to light up the note being played.
function fretboard(d, notes, label) {
  const hals = d.pos === "hals";
  const minF = Math.min(...notes.map(n => n.f)), maxF = Math.max(...notes.map(n => n.f));
  const lo = hals || minF === 0 ? 0 : minF - 1, hi = hals ? (d.hi || 15) : Math.max(maxF, lo + 4);
  const W = hals ? 46 : 58, G = 26, L = 34, T = 14;
  const width = L + (hi - lo) * W + 12, height = T + 5 * G + 34;
  const s = sv("svg", { viewBox: "0 0 " + width + " " + height, class: "fb" + (hals ? " hals" : ""), role: "img", "aria-label": d.title || "hals" });
  const x = f => L + (f - lo) * W, xc = f => f === 0 ? L - 16 : L + (f - lo - .5) * W, y = st => T + (5 - st) * G;
  [3, 5, 7, 9, 15].forEach(f => { if (f > lo && f <= hi) s.append(sv("circle", { cx: xc(f), cy: T + 2.5 * G, r: 5, class: "fb-mark" })); });
  if (12 > lo && 12 <= hi) [1.5, 3.5].forEach(k => s.append(sv("circle", { cx: xc(12), cy: T + k * G, r: 5, class: "fb-mark" })));
  for (let f = lo; f <= hi; f++) s.append(sv("line", { x1: x(f), x2: x(f), y1: T, y2: T + 5 * G, class: f === 0 ? "fb-nut" : "fb-fret" }));
  for (let st = 0; st < 6; st++) {
    s.append(sv("line", { x1: L - (lo === 0 ? 26 : 0), x2: x(hi), y1: y(st), y2: y(st), class: "fb-string", "stroke-width": 1 + (5 - st) * .35 }));
    s.append(sv("text", { x: 8, y: y(st) + 5, class: "fb-sname" }, STR[st]));
  }
  for (let f = Math.max(lo, 0) + (lo === 0 ? 1 : 1); f <= hi; f++) s.append(sv("text", { x: xc(f), y: T + 5 * G + 26, class: "fb-num", "text-anchor": "middle" }, String(f)));
  const dots = {};
  notes.forEach(n => {
    const txt = label === "interval" ? IVNAME[n.d] : label === "noot" ? noteName(d.root, d.type, n.p) : "";
    const g = sv("g", { class: "fb-dot" + (n.d === 0 ? " root" : n.d === (SCALES[d.type] || {}).blue ? " blue" : "") + (n.f === 0 ? " open" : "") },
      sv("circle", { cx: xc(n.f), cy: y(n.s), r: 11 }),
      txt ? sv("text", { x: xc(n.f), y: y(n.s) + 4.5, "text-anchor": "middle" }, txt) : null);
    dots[n.s + ":" + n.f] = g;
    g.addEventListener("click", () => { ensureAudio(); pluck(audio.currentTime + .02, n.p, .45, 1.6); g.classList.add("hit"); setTimeout(() => g.classList.remove("hit"), 400); });
    s.append(g);
  });
  let lit = [];
  const hitAll = list => { lit.forEach(g => g.classList.remove("hit")); lit = (list || []).map(n => dots[n.s + ":" + n.f]).filter(Boolean); lit.forEach(g => g.classList.add("hit")); };
  // extra dots (games) and tap zones per string/fret
  const extra = [];
  const addDot = (n, cls, txt, ttl) => {
    const g = sv("g", { class: "fb-dot extra " + (cls || "") }, sv("circle", { cx: xc(n.f), cy: y(n.s), r: 11 }),
      txt ? sv("text", { x: xc(n.f), y: y(n.s) + 4.5, "text-anchor": "middle" }, txt) : null);
    s.append(g); extra.push(g);
    if (ttl) setTimeout(() => g.remove(), ttl);
    return g;
  };
  const clear = () => { extra.forEach(g => g.remove()); extra.length = 0; };
  const zones = cb => {
    for (let st = 0; st < 6; st++) for (let f = lo; f <= hi; f++) {
      const x0 = f === 0 ? L - 30 : x(f - 1), x1 = f === 0 ? L : x(f);
      const r = sv("rect", { x: x0, y: y(st) - G / 2, width: x1 - x0, height: G, class: "fb-zone" });
      r.addEventListener("click", () => cb({ s: st, f }));
      s.append(r);
    }
  };
  return { svg: s, hit: n => hitAll(n ? [n] : []), hitAll, addDot, clear, zones };
}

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

// ---- note games on the neck ----
const NATURALS = ["C", "D", "E", "F", "G", "A", "B"];
const ALL_NAMES = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"];
const pick = a => a[Math.floor(Math.random() * a.length)];
function notenCards(item, sec) {
  const st = secState(item, sec.key);
  const hi = +item.frets || 12;
  const strings = (item.strings && item.strings.length ? item.strings : [0, 1, 2, 3, 4, 5]).slice().sort();
  const board = el("div", { class: "fb-wrap" });
  const newBoard = () => {
    const fb = fretboard({ root: "C", type: "majeur", pos: "hals", hi, title: "hals" }, [], "geen");
    board.textContent = ""; board.append(fb.svg); return fb;
  };
  let fb = newBoard();
  const big = el("div", { class: "notebig" }, "–");
  const sub = el("div", { class: "notesub" });
  const status = el("div", { class: "row", style: "margin:6px 0 0" });
  const where = (pc, onStr) => {
    const out = [];
    (onStr || [0, 1, 2, 3, 4, 5]).forEach(s => { for (let f = 0; f <= hi; f++) if (mod12(OPEN[s] + f) === pc) out.push({ s, f, p: OPEN[s] + f }); });
    return out;
  };

  if (item.mode === "flits") {
    const pool = item.all ? ALL_NAMES : NATURALS;
    const prompt = item.prompt || "naam";           // "naam" | "beide" | "geluid" (ear training)
    let game = null;
    const again = el("button", { class: "small", style: "display:none", onclick: () => { if (game && game.cur) { game.ignoreUntil = performance.now() + 1300; pluck(audio.currentTime + .02, game.cur.spot.p, .45, 1.2); } } }, "🔊 Nog eens");
    const micBtn = el("button", { class: "small" + (prefs.mic ? " on" : "") }, prefs.mic ? "🎤 Luistert mee" : "🎤 Microfoon uit");
    const micLvl = el("span", { class: "miclvl" }, el("i"));
    const score = el("div", { class: "row", style: "margin:6px 0 0" });
    const drawScore = () => {
      score.textContent = "";
      if (!game) return;
      const avg = game.times.length ? game.times.reduce((a, b) => a + b, 0) / game.times.length : 0;
      put(score, el("span", { class: "chip" }, "Noot " + game.n),
        prefs.mic ? el("span", { class: "chip ok" }, game.ok + " goed") : null,
        prefs.mic && game.n - game.ok - (game.revealed ? 0 : 1) > 0 ? el("span", { class: "chip pin" }, (game.n - game.ok - (game.revealed ? 0 : 1)) + " te laat") : null,
        prefs.mic && avg ? el("span", { class: "chip" }, "gem. " + avg.toFixed(1) + " s") : null);
    };
    const setMic = async on => {
      if (on) {
        const ok = await startMic(onPitch, lvl => { micLvl.firstChild.style.width = Math.min(100, lvl * 400) + "%"; });
        if (!ok) { toast("Geen toegang tot de microfoon. Sta het toe in je browser en probeer opnieuw.", 4000); on = false; }
      } else stopMic();
      prefs.mic = on; savePrefs();
      micBtn.classList.toggle("on", on); micBtn.textContent = on ? "🎤 Luistert mee" : "🎤 Microfoon uit";
      micLvl.style.display = on ? "" : "none";
      drawScore();
    };
    micBtn.onclick = () => setMic(!prefs.mic);
    micLvl.style.display = prefs.mic ? "" : "none";
    let hold = { pc: -1, n: 0 };
    function onPitch(pc) {
      if (!game || !game.cur || game.revealed || performance.now() < game.ignoreUntil) return;
      // the same note a few frames in a row = really played (not a passing harmonic)
      hold = hold.pc === pc ? { pc, n: hold.n + 1 } : { pc, n: 1 };
      if (pc === game.cur.pc && hold.n >= 3) reveal(true);
    }
    function next() {
      if (!game) return;
      fb.clear();
      let name; do name = pick(pool); while (game.cur && pool.length > 1 && pcOf(name) === game.cur.pc);
      const pc = pcOf(name), s = item.withString ? pick(strings) : null;
      const spots = where(pc, s != null ? [s] : strings);
      const spot = pick(spots);
      game.cur = { name, pc, s, spots, spot };
      game.revealed = false; game.n++; game.t0 = performance.now(); hold = { pc: -1, n: 0 };
      big.textContent = prompt === "geluid" ? "🔊 ?" : name;
      sub.textContent = (prompt === "geluid" ? "Welke noot is dit? Speel hem na" : "Speel deze noot") +
        (s != null ? " op de " + STR[s] + "-snaar" : strings.length < 6 ? " op " + strings.map(x => STR[x]).join(", ") : "") + ".";
      again.style.display = prompt === "naam" ? "none" : "";
      game.ignoreUntil = performance.now() + 250;
      if (prompt !== "naam") { ensureAudio(); pluck(audio.currentTime + .05, spot.p, .45, 1.2); game.ignoreUntil = performance.now() + 1400; }
      drawScore();
      // with the microphone the time is the limit; without it the answer comes at ¾ of the time
      game.timer = setTimeout(() => reveal(false), (prefs.mic ? game.t : game.t * .75) * 1000);
    }
    function reveal(ok) {
      if (!game || game.revealed) return;
      clearTimeout(game.timer);
      const c = game.cur, took = (performance.now() - game.t0) / 1000;
      game.revealed = true;
      if (ok) { game.ok++; game.times.push(took); }
      big.textContent = (ok ? "✓ " : "") + c.name;
      sub.textContent = ok ? "Goed! " + took.toFixed(1) + " s" : prefs.mic ? "Te laat – hier ligt " + c.name + ":" : "Hier ligt " + c.name + ":";
      (c.s != null ? c.spots : c.spots).forEach(sp => fb.addDot(sp, ok ? "good" : "ans", c.name));
      if (!ok || prompt === "geluid") { ensureAudio(); pluck(audio.currentTime + .02, c.spot.p, .45, 1.2); }
      game.ignoreUntil = performance.now() + 1500;
      drawScore();
      game.timer = setTimeout(next, prefs.mic ? 1100 : game.t * 250);
    }
    const play = (t, btn) => {
      stopMetronome();
      game = { t, n: 0, ok: 0, times: [], cur: null };
      setMetro({ bpm: t, timer: null, onStop: () => {
        if (game) clearTimeout(game.timer);
        if (game && prefs.mic && game.ok) {
          const avg = game.times.reduce((a, b) => a + b, 0) / game.times.length;
          toast(game.ok + " van " + game.n + " goed, gemiddeld " + avg.toFixed(1) + " s", 3500);
        }
        game = null; btn.classList.remove("on"); big.textContent = "–"; sub.textContent = ""; again.style.display = "none"; fb.clear(); drawScore();
      } });
      btn.classList.add("on");
      next();
    };
    if (prefs.mic) setTimeout(() => setMic(true), 0);
    const how = { naam: "Je ziet de naam van de noot.", beide: "Je ziet en hoort de noot.", geluid: "Je hoort alleen de noot (op gehoor)." }[prompt];
    const cards = [el("section", { class: "card" },
      el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, "Flitsnoot"),
        el("span", { class: "row", style: "margin:0" }, micLvl, micBtn)),
      big, sub, el("div", { class: "row", style: "margin:4px 0 0" }, again), score, board,
      el("p", { class: "hint", style: "margin-top:8px" }, how + " Speel hem op je gitaar; " +
        (prefs.mic ? "de microfoon hoort of hij juist is." : "daarna zie en hoor je waar hij ligt.") + " " +
        (item.all ? "Alle 12 noten, met # en b door elkaar." : "Alleen stamtonen (zonder # of b).") + " Tot fret " + hi + ". " +
        "🎤 = laat de gsm meeluisteren: juist = groen en meteen de volgende. Tip: draai je gsm voor de hele hals."))];
    return { cards, after: [], play, playLabel: "▶", unit: "s", hint: prefs.mic ? "▶ = elke noot max. … seconden" : "▶ = elke … seconden een nieuwe noot",
             tick: t => "Lukt op " + t + " s" };
  }

  // "zoeken": find every <note> on the neck
  let round = null;
  const best = st.best || {};
  const drawStatus = () => {
    status.textContent = "";
    if (!round) {
      const b = item.note && item.note !== "random" ? best[item.note] : null;
      put(status, b ? el("span", { class: "chip ok" }, "Record " + item.note + ": " + b.toFixed(1) + " s") : null,
        el("button", { class: "small", onclick: () => start(null, null) }, "⏱ Start zonder limiet"));
      return;
    }
    put(status, el("span", { class: "chip" }, round.found.size + " / " + round.spots.length + " gevonden"),
      round.miss ? el("span", { class: "chip pin" }, round.miss + " mis") : null);
  };
  const timeBox = el("div", { class: "timer" });
  function start(t, btn) {
    stopMetronome();
    fb = newBoard();
    const name = item.note && item.note !== "random" ? item.note : pick(ALL_NAMES);
    const pc = pcOf(name);
    round = { name, pc, spots: where(pc), found: new Set(), miss: 0, t0: performance.now(), limit: t, btn };
    big.textContent = "Zoek alle " + name;
    sub.textContent = "Tik ze aan op de hals (fret 0–" + hi + ")";
    fb.zones(tap);
    const timer = setInterval(() => {
      const el2 = (performance.now() - round.t0) / 1000;
      timeBox.textContent = (t ? Math.max(0, t - el2).toFixed(1) + " s over" : el2.toFixed(1) + " s");
      if (t && el2 >= t) finish(false);
    }, 100);
    setMetro({ bpm: t, timer, onStop: () => { if (round && !round.done) { round = null; big.textContent = "–"; sub.textContent = ""; timeBox.textContent = ""; drawStatus(); } btn && btn.classList.remove("on"); } });
    btn && btn.classList.add("on");
    drawStatus();
  }
  function tap(z) {
    if (!round || round.done) return;
    const p = OPEN[z.s] + z.f, key = z.s + ":" + z.f;
    ensureAudio(); pluck(audio.currentTime + .01, p, .4, 1);
    if (mod12(p) === round.pc) {
      if (round.found.has(key)) return;
      round.found.add(key); fb.addDot(z, "good", round.name);
      if (round.found.size === round.spots.length) finish(true);
    } else {
      round.miss++; fb.addDot(z, "bad", noteName("C", "majeur", p), 700);
    }
    drawStatus();
  }
  function finish(ok) {
    const secs_ = (performance.now() - round.t0) / 1000, r = round;
    r.done = true;
    clearInterval(metro && metro.timer); const b = r.btn; setMetro(null); b && b.classList.remove("on");
    r.spots.forEach(sp => { if (!r.found.has(sp.s + ":" + sp.f)) fb.addDot(sp, "miss", r.name); });
    timeBox.textContent = "";
    if (ok) {
      big.textContent = "✓ " + secs_.toFixed(1) + " s";
      sub.textContent = "Alle " + r.spots.length + " " + r.name + "'s gevonden" + (r.miss ? ", " + r.miss + " keer mis" : " zonder fout") + ".";
      const patch = {};
      if (!best[r.name] || secs_ < best[r.name]) { best[r.name] = secs_; patch.best = Object.assign({}, best); toast("🏆 Record voor " + r.name + "!", 2500); }
      const reached = temposOf(item, sec.key).filter(x => secs_ <= x);
      const ticks = st.ticks || [];
      const add = reached.filter(x => !ticks.includes(x));
      if (add.length) patch.ticks = ticks.concat(add);
      if (Object.keys(patch).length) setSec(item, sec.key, patch, true);
      // update the ticks on screen without leaving the game
      add.forEach(x => { const c = document.querySelector('input[data-step="' + x + '"]'); if (c) { c.checked = true; c.dispatchEvent(new Event("sync")); } });
    } else {
      big.textContent = "⏱ Tijd op";
      sub.textContent = r.found.size + " van " + r.spots.length + " gevonden. De rode cirkels zijn de gemiste " + r.name + "'s.";
    }
    round = null; drawStatus();
  }
  drawStatus();
  const cards = [el("section", { class: "card" },
    el("p", { class: "label" }, "Noten zoeken"), big, sub, timeBox, status, board,
    el("p", { class: "hint", style: "margin-top:8px" }, "Elke tik laat de noot horen. Fout? Je ziet even welke noot het wel was. " +
      "Tip: draai je gsm, dan past de hele hals op je scherm."))];
  return { cards, after: [], play: (t, btn) => start(t, btn), playLabel: "⏱", unit: "s", hint: "⏱ = binnen zoveel seconden alles vinden",
           tick: t => "Gelukt binnen " + t + " s" };
}

// YIN pitch detection (de Cheveigné & Kawahara), trimmed for a guitar: 70–1100 Hz
function detectPitch(x, sr) {
  const n = x.length;
  let rms = 0; for (let i = 0; i < n; i++) rms += x[i] * x[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.006) return null;
  const maxLag = Math.min(Math.floor(sr / 70), Math.floor(n / 2)), minLag = Math.floor(sr / 1100);
  const W = n - maxLag;
  const d = new Float32Array(maxLag + 1);
  for (let tau = 1; tau <= maxLag; tau++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const v = x[i] - x[i + tau]; s += v * v; }
    d[tau] = s;
  }
  // cumulative mean normalised difference
  let run = 0; const c = new Float32Array(maxLag + 1); c[0] = 1;
  for (let tau = 1; tau <= maxLag; tau++) { run += d[tau]; c[tau] = run ? d[tau] * tau / run : 1; }
  let tau = -1;
  for (let t = minLag; t <= maxLag; t++) {
    if (c[t] < 0.15) { while (t + 1 <= maxLag && c[t + 1] < c[t]) t++; tau = t; break; }
  }
  if (tau < 0) return null;
  // parabolic interpolation
  const a = c[tau - 1] || c[tau], b = c[tau], cc = c[tau + 1] || c[tau];
  const shift = (a - cc) / (2 * (a - 2 * b + cc)) || 0;
  return { freq: sr / (tau + (isFinite(shift) ? shift : 0)), clarity: 1 - b, rms };
}

// ---- microphone: hears which note you play (YIN pitch detection) ----
let mic = null;
async function startMic(onNote, onLevel) {
  stopMic();
  try {
    ensureAudio();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const srcN = audio.createMediaStreamSource(stream), an = audio.createAnalyser();
    an.fftSize = 4096; srcN.connect(an);
    const buf = new Float32Array(3072);
    const timer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      const r = detectPitch(buf, audio.sampleRate);
      onLevel && onLevel(r ? r.rms : 0);
      if (!r || r.clarity < .8) return;
      const midi = 69 + 12 * Math.log2(r.freq / 440), near = Math.round(midi);
      if (Math.abs(midi - near) < .4) onNote(mod12(near), r.freq);
    }, 45);
    mic = { stream, timer, srcN };
    return true;
  } catch (e) { console.warn("mic:", e); return false; }
}
function stopMic() {
  if (!mic) return;
  clearInterval(mic.timer);
  try { mic.srcN.disconnect(); } catch (e) {}
  mic.stream.getTracks().forEach(t => t.stop());
  mic = null;
}

// "C" or a custom "Hendrix=x76780" → { name, frets: ["x",3,2,0,1,0] }
function chordOf(c) {
  const [name, shape] = c.includes("=") ? c.split("=") : [c, CHORDS[c]];
  if (!shape) return null;
  const frets = (shape.length === 6 ? shape.split("") : shape.split(/[\s,.-]+/)).map(v => /x/i.test(v) ? "x" : +v);
  return frets.length === 6 && frets.every(v => v === "x" || v >= 0) ? { name, frets } : null;
}
function chordDiagram(ch) {
  const used = ch.frets.filter(f => f !== "x" && f > 0);
  const maxF = used.length ? Math.max(...used) : 0, minF = used.length ? Math.min(...used) : 0;
  const base = maxF > 4 ? minF : 1;
  const W = 18, L = 22, T = 40, H = 22, rows = 5;
  const s = sv("svg", { viewBox: "0 0 " + (L + 5 * W + 22) + " " + (T + rows * H + 10), class: "cd", role: "img", "aria-label": ch.name });
  s.append(sv("text", { x: L + 2.5 * W, y: 16, "text-anchor": "middle", class: "cd-name" }, ch.name));
  s.append(sv("line", { x1: L, x2: L + 5 * W, y1: T, y2: T, class: base === 1 ? "fb-nut" : "fb-fret" }));
  for (let r = 1; r <= rows; r++) s.append(sv("line", { x1: L, x2: L + 5 * W, y1: T + r * H, y2: T + r * H, class: "fb-fret" }));
  for (let i = 0; i < 6; i++) s.append(sv("line", { x1: L + i * W, x2: L + i * W, y1: T, y2: T + rows * H, class: "fb-string" }));
  if (base > 1) s.append(sv("text", { x: L + 5 * W + 9, y: T + H * .7, class: "cd-base" }, base + "fr"));
  // barre: the lowest fret held on 3+ strings, from the first such string to the high e
  const bar = base > 1 || minF > 0 ? minF : 0;
  const barStr = bar ? ch.frets.map((f, i) => f === bar ? i : -1).filter(i => i >= 0) : [];
  if (bar && barStr.length >= 3 && ch.frets[5] === bar) {
    const a = barStr[0], yy = T + (bar - base + .5) * H;
    s.append(sv("rect", { x: L + a * W - 7, y: yy - 7, width: (5 - a) * W + 14, height: 14, rx: 7, class: "cd-dot" }));
  }
  ch.frets.forEach((f, i) => {
    const xx = L + i * W;
    if (f === "x") s.append(sv("text", { x: xx, y: T - 5, "text-anchor": "middle", class: "cd-x" }, "×"));
    else if (f === 0) s.append(sv("circle", { cx: xx, cy: T - 10, r: 5, class: "cd-open" }));
    else s.append(sv("circle", { cx: xx, cy: T + (f - base + .5) * H, r: 7, class: "cd-dot" }));
  });
  return s;
}

// ---- sound: plucked strings (Karplus-Strong) + click, scheduled on the audio clock ----
// Karplus-Strong: a short burst of noise fed through a delay line one period long, averaged each round.
// That is how a real string loses its high tones, so it sounds like a plucked guitar string, not a synth.
// Everything goes through a limiter so six strings at once don't distort.
let master = null;
function ensureAudio() {
  setAudio(audio || new (window.AudioContext || window.webkitAudioContext)());
  audio.resume();
  if (!master) {
    master = audio.createDynamicsCompressor();
    master.threshold.value = -14; master.knee.value = 10; master.ratio.value = 6;
    master.attack.value = .003; master.release.value = .2;
    master.connect(audio.destination);
  }
  return audio;
}
const ksCache = {};
function ksBuffer(midi) {
  if (ksCache[midi]) return ksCache[midi];
  const sr = audio.sampleRate, freq = 440 * Math.pow(2, (midi - 69) / 12);
  const len = Math.floor(sr * 2.5), N = Math.max(2, Math.round(sr / freq));
  const buf = audio.createBuffer(1, len, sr), y = buf.getChannelData(0);
  // pick position: soften the noise burst a bit (a finger/pick, not a hammer)
  let prev = 0;
  for (let i = 0; i < N; i++) { const r = Math.random() * 2 - 1; prev = prev * .45 + r * .55; y[i] = prev; }
  const decay = midi > 64 ? .9955 : .9975;
  for (let i = N; i < len; i++) y[i] = decay * .5 * (y[i - N] + y[i - N + 1]);
  let peak = 0; for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(y[i]));
  if (peak) for (let i = 0; i < len; i++) y[i] /= peak;
  // the loop length is a whole number of samples (and the averaging adds half a sample), so the pitch is
  // slightly off; playing the buffer a touch faster/slower puts it exactly on the note
  buf.rate = freq / (sr / (N - .5));
  return ksCache[midi] = buf;
}
function pluck(t, midi, vol, dur) {
  ensureAudio();
  dur = dur || 2;
  const src = audio.createBufferSource(), g = audio.createGain(), fl = audio.createBiquadFilter();
  src.buffer = ksBuffer(midi);
  src.playbackRate.value = src.buffer.rate || 1;
  fl.type = "lowpass"; fl.frequency.value = 5000;
  g.gain.setValueAtTime(vol || .4, t);
  g.gain.setValueAtTime(vol || .4, t + Math.max(.05, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(.05, dur) + .25);   // damp the string
  src.connect(fl).connect(g).connect(master);
  src.start(t); src.stop(t + Math.min(2.5, dur + .3));
}
// strum a chord shape (low to high, like a downstroke)
function strum(frets, t, vol, dur) {
  ensureAudio();
  t = t || audio.currentTime + .03;
  let k = 0;
  frets.forEach((f, s) => { if (f !== "x") pluck(t + (k++) * .028, OPEN[s] + f, vol || .3, dur || 2.2); });
}
// a chord diagram you can tap to hear
function chordCell(c, onTap) {
  const cell = el("div", { class: "chord tap", title: "Tik om te horen" }, chordDiagram(c));
  cell.addEventListener("click", () => { strum(c.frets); onTap && onTap(cell); });
  return cell;
}
function click(t, accent) {
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = accent ? 1500 : 1000;
  g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + .05);
  o.connect(g).connect(master || audio.destination); o.start(t); o.stop(t + .06);
}
// Runs onStep(i, time) for every step (stepsPerBeat per beat) until stopped; shares the metronome's on/off.
function startSeq(bpm, stepsPerBeat, onStep, onStop) {
  stopMetronome();
  ensureAudio();
  let next = audio.currentTime + 0.12, i = 0;
  const t0 = next;
  const timers = [];
  const later = (t, fn) => timers.push(setTimeout(fn, Math.max(0, (t - audio.currentTime) * 1000)));
  const tick = () => { while (next < audio.currentTime + 0.2) { onStep(i, next, later); next += 60 / bpm / stepsPerBeat; i++; } };
  tick();
  setMetro({ bpm, timer: setInterval(tick, 40), onStop: () => { timers.forEach(clearTimeout); onStop && onStop(); }, visual: { t0, bpm, bar: 4 } });
  vizStart();
}

const isDrill = s => s.kind === "toonladder" || s.kind === "akkoorden" || s.kind === "noten";
const drillTitle = d => d.kind === "toonladder" ? scaleTitle(d)
  : d.kind === "noten" ? (d.mode === "flits" ? (d.prompt === "geluid" ? "Noten op gehoor · " : "Flitsnoot · ") + ((d.strings || []).length && d.strings.length < 6 ? (d.strings.length === 1 ? STR[d.strings[0]] + "-snaar" : "snaren " + d.strings.slice().sort().map(x => STR[x]).join(" ")) : "alle snaren")
      : (d.note && d.note !== "random" ? "Alle " + d.note + "'s vinden" : "Willekeurige noot vinden"))
  : d.mode === "schema" ? (progTokens(d).length > 5 && progShort(d) ? progShort(d) : progTokens(d).join("–")) + " in " + d.root
  : d.mode === "posities" ? chordLong(d.root, d.qual) + " · " + FAMILY[d.family || "caged"]
  : (d.chords || []).map(c => c.split("=")[0]).join(" – ") + " wisselen";

const drillChords = item => item.mode === "posities" ? chordVoicings(item) : item.mode === "schema" ? progressionChords(item) : (item.chords || []).map(chordOf).filter(Boolean);
// Practice screen content for a scale or chord drill. Returns cards + what the ▶ tempo buttons do.
function drillCards(item, sec) {
  if (item.kind === "noten") return notenCards(item, sec);
  const st = secState(item, sec.key);
  if (item.kind === "toonladder") {
    const notes = scaleNotes(item.root, item.type, item.pos);
    const box = el("div", { class: "fb-wrap" });
    let fb = null;
    const labels = { noot: "Noten", interval: "Intervallen", geen: "Geen namen" };
    const lblBtn = el("button", { class: "small" });
    const draw = () => {
      fb = fretboard(item, notes, prefs.fbLabel || "noot");
      box.textContent = ""; box.append(fb.svg);
      lblBtn.textContent = "🏷 " + labels[prefs.fbLabel || "noot"];
    };
    lblBtn.onclick = () => { const k = Object.keys(labels); prefs.fbLabel = k[(k.indexOf(prefs.fbLabel || "noot") + 1) % k.length]; savePrefs(); draw(); };
    draw();
    const iv = SCALES[item.type].iv.concat(SCALES[item.type].blue != null ? [SCALES[item.type].blue] : []).sort((a, b) => a - b);
    const cards = [
      el("section", { class: "card" },
        el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, "Hals"), lblBtn),
        box,
        el("p", { class: "hint", style: "margin-top:8px" },
          "Noten: " + iv.map(d => noteName(item.root, item.type, pcOf(item.root) + d) + " (" + IVNAME[d] + ")").join(" · ") +
          ". Rood = grondtoon" + (SCALES[item.type].blue != null ? ", groen = blue note" : "") + ".")),
      item.pos !== "hals" ? el("section", { class: "card" }, el("p", { class: "label" }, "Tab · op en neer"), el("pre", { class: "tab" }, scaleTab(notes))) : null
    ];
    const seq = notes.length > 1 ? notes.concat(notes.slice(1, -1).reverse()) : notes;
    const play = (t, btn) => {
      if (item.pos === "hals") { startMetronome(t, () => btn.classList.remove("on")); btn.classList.add("on"); return; }
      startSeq(t, 2, (i, time, later) => {
        const n = seq[i % seq.length];
        pluck(time, n.p, .45, 60 / t * .9);
        if (i % 2 === 0) click(time, i % 8 === 0);
        later(time, () => fb && fb.hit(n));
      }, () => { btn.classList.remove("on"); fb && fb.hit(null); });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: item.pos === "hals" ? "🥁" : "▶",
             hint: item.pos === "hals" ? "🥁 = metronoom" : "▶ = speelt de toonladder op en neer (achtsten)" };
  }

  // chords: "wisselen" = change between chosen chords; "posities" = one chord in every place on the neck
  const posMode = item.mode === "posities", schemaMode = item.mode === "schema";
  const chords = drillChords(item);
  const beats = +item.beats || 4;
  let fb = null;
  const fbBox = el("div", { class: "fb-wrap" });
  if (posMode) {
    fb = fretboard({ root: item.root, type: item.qual, pos: "hals", title: item.title }, chordToneNotes(item), prefs.chLabel || "interval");
    fbBox.append(fb.svg);
  }
  const voicingNotes = c => c.frets.map((f, s) => f === "x" ? null : { s, f }).filter(Boolean);
  const showShape = c => {
    if (!fb) return;
    fb.hitAll(c ? voicingNotes(c) : []);
    const lit = fbBox.querySelectorAll(".fb-dot.hit");
    if (!lit.length || fbBox.scrollWidth <= fbBox.clientWidth) return;
    const box = fbBox.getBoundingClientRect(), xs = [...lit].map(g => g.getBoundingClientRect());
    const mid = (Math.min(...xs.map(r => r.left)) + Math.max(...xs.map(r => r.right))) / 2 - box.left + fbBox.scrollLeft;
    fbBox.scrollTo({ left: mid - fbBox.clientWidth / 2, behavior: "smooth" });
  };
  // posities: walk up the neck and back down
  const order = posMode && chords.length > 1 ? chords.map((_, i) => i).concat(chords.map((_, i) => i).slice(1, -1).reverse()) : chords.map((_, i) => i);
  const grid = el("div", { class: "chords" });
  const cells = chords.map(c => {
    const cell = chordCell(c, () => { if (posMode) showShape(c); cells.forEach(x => x.classList.toggle("now", x === cell)); });
    if (c.roman) cell.prepend(el("div", { class: "roman" }, c.roman));
    grid.append(cell); return cell;
  });
  const beatBox = el("div", { class: "beats" });
  for (let b = 0; b < beats; b++) beatBox.append(el("i"));
  const mark = (ci, b) => {
    cells.forEach((c, i) => c.classList.toggle("now", i === ci));
    if (fb && b <= 0) showShape(ci >= 0 ? chords[ci] : null);
    [...beatBox.children].forEach((x, i) => x.classList.toggle("f", i === b));
  };
  const play = (t, btn) => {
    startSeq(t, 1, (i, time, later) => {
      if (i === 0 && metro && metro.visual) metro.visual.bar = beats;
      const ci = order[Math.floor(i / beats) % order.length], b = i % beats;
      click(time, b === 0);
      if (b === 0) strum(chords[ci].frets, time, .3, 60 / t * beats - .05);
      later(time, () => mark(ci, b));
    }, () => { btn.classList.remove("on"); mark(-1, -1); });
    btn.classList.add("on");
  };

  // one-minute changes: how many clean changes in 60 seconds
  const runs = st.runs || [], best = st.best || 0;
  const oneMin = el("section", { class: "card" });
  const drawOneMin = () => {
    oneMin.textContent = "";
    put(oneMin, el("p", { class: "label" }, "1 minuut wisselen"),
      el("p", { class: "hint", style: "margin-top:0" }, "Wissel zo vaak je kan tussen " + chords.map(c => c.name).join(" en ") +
        " in 60 seconden. Tik bij elke goede wissel op +1."),
      el("div", { class: "row" },
        el("button", { class: "primary", onclick: startOneMin }, "⏱ Start"),
        best ? el("span", { class: "chip ok" }, "Record: " + best) : null,
        runs.length ? el("span", { class: "hint", style: "margin:0" }, "Laatste: " + runs.slice(-5).map(r => r.n).join(", ")) : null));
  };
  function startOneMin() {
    stopMetronome();
    let n = 0, left = 60;
    const count = el("div", { class: "bigcount" }, "0");
    const time = el("div", { class: "timer" }, "1:00");
    const plus = el("button", { class: "plus", onclick: () => { n++; count.textContent = n; } }, "+1 wissel");
    oneMin.textContent = "";
    put(oneMin, el("p", { class: "label" }, "1 minuut wisselen"), time, count, plus,
      el("button", { class: "small ghost", style: "margin-top:8px", onclick: () => { clearInterval(iv); drawOneMin(); } }, "Stoppen"));
    ensureAudio(); click(audio.currentTime + .05, true);
    const iv = setInterval(() => {
      left--; time.textContent = "0:" + pad(left);
      if (left > 0) return;
      clearInterval(iv);
      ensureAudio(); click(audio.currentTime + .05, true); click(audio.currentTime + .3, true);
      const nb = Math.max(best, n);
      toast(n > best && best ? "🎉 Nieuw record: " + n + "!" : n + " wissels in 1 minuut", 3500);
      setSec(item, sec.key, { runs: runs.concat([{ at: todayKey, n }]).slice(-20), best: nb });
    }, 1000);
  }
  drawOneMin();

  if (!chords.length) return { cards: [el("p", { class: "error" }, "Geen posities gevonden voor dit akkoord. Tik op ✏️ om iets anders te kiezen.")], after: [], play: () => {}, playLabel: "▶", hint: "" };
  const q = posMode ? QUAL[item.qual] : null;
  const lblBtn = posMode ? el("button", { class: "small", onclick: () => {
    prefs.chLabel = prefs.chLabel === "noot" ? "interval" : "noot"; savePrefs();
    const nf = fretboard({ root: item.root, type: item.qual, pos: "hals", title: item.title }, chordToneNotes(item), prefs.chLabel);
    fbBox.replaceChild(nf.svg, fb.svg); fb = nf; lblBtn.textContent = "🏷 " + (prefs.chLabel === "noot" ? "Noten" : "Intervallen");
  } }, "🏷 " + ((prefs.chLabel || "interval") === "noot" ? "Noten" : "Intervallen")) : null;
  const cards = [
    el("section", { class: "card" },
      el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, posMode ? "Posities · van laag naar hoog" : schemaMode ? (progName(item) || "Akkoordenschema") + " · in " + item.root : "Akkoorden"), beatBox),
      grid,
      el("p", { class: "hint", style: "margin-top:8px" }, (posMode ? "Tik op een vorm om hem te horen en op de hals te zien. " : "Tik op een akkoord om het te horen. ") +
        "Elk akkoord " + beats + " tel" + (beats > 1 ? "len" : "") + ". × = niet aanslaan, ○ = open snaar.")),
    posMode ? el("section", { class: "card" },
      el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, "Akkoordtonen op de hals"), lblBtn),
      fbBox,
      el("p", { class: "hint", style: "margin-top:8px" }, chordSym(item.root, item.qual) + " = " +
        q.iv.map(i => noteName(item.root, item.qual, pcOf(item.root) + i) + " (" + (i === 8 ? "#5" : IVNAME[i]) + ")").join(" · ") +
        ". Rood = grondtoon, geel = de vorm die nu speelt.")) : null
  ];
  return { cards, after: !posMode && !schemaMode && chords.length > 1 ? [oneMin] : [], play, playLabel: "▶",
           hint: posMode ? "▶ = speelt elke vorm, van laag naar hoog en terug" : "▶ = metronoom, wisselt elke " + beats + " tellen" };
}

// List view of a drill (inside its row)
function drillView(item) {
  const body = el("div", { class: "song-body" });
  const sec = partsOf(item)[0], st = secState(item, sec.key);
  let preview;
  if (item.kind === "toonladder") preview = fretboard(item, scaleNotes(item.root, item.type, item.pos), "noot").svg;
  else if (item.kind === "noten") preview = el("p", { class: "hint", style: "margin:0" }, item.mode === "flits" ? "Elke paar seconden een noot, jij speelt hem." : "Tik zo snel mogelijk alle plaatsen aan.");
  else { preview = el("div", { class: "chords" }); drillChords(item).forEach(c => { const cell = chordCell(c); if (c.roman) cell.prepend(el("div", { class: "roman" }, c.roman)); preview.append(cell); }); }
  put(body, el("div", { class: "fb-wrap" }, preview),
    el("div", { class: "row" },
      el("a", { class: "btn small primary", href: practiceHref(item, sec) }, "▶ Oefen"),
      el("button", { class: "small" + (st.pin ? " pin-on" : ""), onclick: () => setSec(item, sec.key, { pin: !st.pin, done: st.pin ? st.done : false }) },
        st.pin ? "📌 Aan het oefenen" : "📌 Vastzetten"),
      el("button", { class: "small", onclick: () => drillForm(item.kind, item) }, "✏️ Bewerken")));
  return body;
}

// New / edit a scale or chord drill
function drillForm(kind, item) {
  const s = item || {};
  const sel = (opts, val) => { const x = el("select"); opts.forEach(([v, t]) => x.append(el("option", { value: v, selected: v === val }, t))); return x; };
  const preview = el("div", { class: "fb-wrap", style: "margin:4px 0 12px" });
  let read;
  const content = [];
  if (kind === "noten") {
    let mode = s.mode || "zoeken";
    const note = sel([["random", "Elke ronde een andere"]].concat(ALL_NAMES.map(n => [n, n])), s.note || "F#");
    const frets = sel([["5", "tot fret 5"], ["12", "tot fret 12"], ["15", "tot fret 15"]], String(s.frets || 12));
    const all = el("input", { type: "checkbox", checked: !!s.all });
    const withStr = el("input", { type: "checkbox", checked: s.withString !== false });
    let strs = (s.strings && s.strings.length ? s.strings : [0, 1, 2, 3, 4, 5]).slice();
    const strBox = el("div", { class: "chips", style: "margin:4px 0 0" });
    const drawStr = () => { strBox.textContent = ""; [0, 1, 2, 3, 4, 5].forEach(i => strBox.append(el("button", { type: "button", class: "small" + (strs.includes(i) ? " on" : ""),
      onclick: () => { strs = strs.includes(i) ? strs.filter(x => x !== i) : strs.concat(i); if (!strs.length) strs = [i]; drawStr(); } }, STR[i]))); };
    drawStr();
    const zoekPanel = el("div", null, el("div", { class: "grid2" }, field("Noot", note), field("Hals", frets)),
      el("p", { class: "hint" }, "Je krijgt een lege hals en tikt alle plaatsen van die noot aan. De tijd-trap (bv. 60 → 40 → 25 s) vinkt zichzelf af als je het binnen de tijd haalt."));
    const frets2 = sel([["5", "tot fret 5"], ["12", "tot fret 12"], ["15", "tot fret 15"]], String(s.frets || 12));
    const promptSel = sel([["naam", "Ik zie de naam (bv. F#)"], ["beide", "Ik zie én hoor de noot"], ["geluid", "Ik hoor hem alleen (op gehoor)"]], s.prompt || "naam");
    const flitsPanel = el("div", null,
      field("Hoe krijg je de noot?", promptSel),
      el("label", { class: "field" }, "Snaren", strBox),
      el("label", { class: "check", style: "margin:6px 0" }, withStr, "Zeg ook op welke snaar (bv. ‘F# op de A-snaar’)"),
      el("label", { class: "check", style: "margin:6px 0 12px" }, all, "Ook noten met # en b (anders alleen C D E F G A B)"),
      field("Hals", frets2),
      el("p", { class: "hint" }, "Elke paar seconden krijg je een noot. Speel hem op je gitaar; pas daarna zie je waar hij ligt. In het oefenscherm kan je 🎤 aanzetten: dan hoort je gsm of je de juiste noot speelt."));
    const segZ = el("button", { type: "button" }, "🔍 Zoek ze allemaal"), segF = el("button", { type: "button" }, "⚡ Flitsnoot");
    const setMode = m => { mode = m; segZ.classList.toggle("on", m === "zoeken"); segF.classList.toggle("on", m === "flits");
      zoekPanel.style.display = m === "zoeken" ? "" : "none"; flitsPanel.style.display = m === "flits" ? "" : "none"; };
    segZ.onclick = () => setMode("zoeken"); segF.onclick = () => setMode("flits");
    setMode(mode);
    content.push(el("div", { class: "seg" }, segZ, segF), zoekPanel, flitsPanel);
    read = () => mode === "zoeken" ? { mode, note: note.value, frets: +frets.value }
      : { mode, strings: strs.slice().sort(), withString: withStr.checked, all: all.checked, frets: +frets2.value, prompt: promptSel.value };
  } else if (kind === "toonladder") {
    const root = sel(ROOTS.map(r => [r, r]), s.root || "A");
    const type = sel(Object.entries(SCALES).map(([k, v]) => [k, v.name]), s.type || "pentmin");
    const pos = el("select");
    const fillPos = keep => {
      const v = keep ? pos.value : (pos.value || s.pos || "1");
      pos.textContent = "";
      positionOptions(root.value, type.value).forEach(([k, t]) => pos.append(el("option", { value: k, selected: k === v }, t)));
      if (!pos.value) pos.value = "1";
    };
    const draw = () => {
      const d = { root: root.value, type: type.value, pos: pos.value };
      preview.textContent = ""; preview.append(fretboard(d, scaleNotes(d.root, d.type, d.pos), "noot").svg);
    };
    root.onchange = type.onchange = () => { fillPos(true); draw(); };
    pos.onchange = draw;
    pos.value = s.pos || "1"; fillPos(false); if (s.pos) pos.value = s.pos; draw();
    content.push(el("div", { class: "grid3" }, field("Grondtoon", root), field("Toonladder", type), field("Positie", pos)), preview,
      el("p", { class: "hint" }, "Positie 1 begint op de grondtoon op de lage E-snaar; de andere posities schuiven telkens één noot op. " +
        "Pentatonisch = 2 noten per snaar (de 5 bekende ‘boxen’), 7-tonig = 3 noten per snaar."));
    read = () => ({ root: root.value, type: type.value, pos: pos.value });
  } else {
    let mode = s.mode || "wisselen";
    let chosen = (s.chords || []).slice();
    const beats = sel([["1", "1 tel"], ["2", "2 tellen"], ["4", "4 tellen (1 maat)"], ["8", "8 tellen (2 maten)"]], String(s.beats || 4));
    const chosenBox = el("div", { class: "chips", style: "margin:0 0 8px" });
    const custom = el("input", { placeholder: "bv. Hendrix=x76780" });
    const draw = () => {
      chosenBox.textContent = "";
      if (!chosen.length) chosenBox.append(el("span", { class: "hint", style: "margin:0" }, "Tik hieronder op de akkoorden die je wil wisselen, in volgorde."));
      chosen.forEach((c, i) => chosenBox.append(el("button", { class: "small on", type: "button", onclick: () => { chosen.splice(i, 1); draw(); } }, c.split("=")[0] + " ✕")));
      preview.textContent = "";
      const g = el("div", { class: "chords" });
      chosen.map(chordOf).filter(Boolean).forEach(c => g.append(chordCell(c)));
      preview.append(g);
    };
    const groups = el("div");
    CHORD_GROUPS.forEach(([name, list]) => groups.append(el("p", { class: "hint", style: "margin:8px 0 4px;font-weight:700" }, name),
      el("div", { class: "chips", style: "margin:0" }, Object.keys(list).map(c =>
        el("button", { class: "small", type: "button", onclick: () => { chosen.push(c); draw(); } }, c)))));
    const addCustom = () => {
      const v = custom.value.trim().replace(/\s*=\s*/, "=");
      if (!chordOf(v)) return toast("Schrijf het als naam=x32010 (6 snaren, lage E eerst, x = niet spelen)", 4000);
      chosen.push(v); custom.value = ""; draw();
    };
    // posities
    const proot = sel(ROOTS.map(r => [r, r]), s.root || "C");
    const qual = sel(Object.entries(QUAL).map(([k, v]) => [k, v.name]), s.qual || "maj");
    const fam = sel(Object.entries(FAMILY).map(([k, v]) => [k, v.charAt(0).toUpperCase() + v.slice(1)]), s.family || "caged");
    const famHint = el("p", { class: "hint" });
    const posPreview = el("div", { class: "fb-wrap", style: "margin:4px 0 12px" });
    const drawPos = () => {
      [...fam.options].forEach(o => { o.disabled = !familyOk(qual.value, o.value); });
      if (!familyOk(qual.value, fam.value)) fam.value = familyOk(qual.value, "caged") ? "caged" : "gbe";
      famHint.textContent = fam.value === "caged"
        ? "Het hele akkoord in de 5 vormen van open akkoorden (C, A, G, E, D), verschoven zodat de grondtoon klopt. Samen dekken ze de hele hals."
        : "Het akkoord op 3 snaren, in alle omkeringen (grondtoon, terts of kwint onderaan). Klein, overal bruikbaar, ideaal voor ritme en solo's.";
      posPreview.textContent = "";
      const g = el("div", { class: "chords" });
      chordVoicings({ root: proot.value, qual: qual.value, family: fam.value }).forEach(c => g.append(chordCell(c)));
      posPreview.append(g);
    };
    proot.onchange = qual.onchange = fam.onchange = drawPos;
    draw(); drawPos();
    const wisselPanel = el("div", null, el("label", { class: "field" }, "Wisselen tussen", chosenBox), preview, groups,
      el("label", { class: "field", style: "margin-top:12px" }, "Eigen akkoord", el("div", { class: "row", style: "margin:4px 0 0;flex-wrap:nowrap" }, custom,
        el("button", { class: "small", type: "button", onclick: addCustom }, "+"))),
      el("p", { class: "hint" }, "Fretten van lage E naar hoge e, x = niet spelen, 0 = open."));
    const posPanel = el("div", null,
      el("div", { class: "grid3" }, field("Grondtoon", proot), field("Soort", qual), field("Vormen", fam)), famHint, posPreview);
    // schema (progression)
    const skey = sel(ROOTS.map(r => [r, r]), s.mode === "schema" ? s.root : "G");
    const known = PROGS.some(p => p[1] === s.prog);
    const sprog = el("select");
    const curProg = s.mode === "schema" ? (known ? s.prog : "eigen") : PROGS[0][1];
    [...new Set(PROGS.map(p => p[3]))].forEach(g => {
      const og = el("optgroup", { label: g });
      PROGS.filter(p => p[3] === g).forEach(p => og.append(el("option", { value: p[1], selected: p[1] === curProg },
        p[2] + (p[1].split(" ").length <= 5 && !/–/.test(p[2]) ? " · " + p[1].split(" ").join("–") : ""))));
      sprog.append(og);
    });
    sprog.append(el("option", { value: "eigen", selected: curProg === "eigen" }, "Eigen schema…"));
    const sown = el("input", { value: s.mode === "schema" && !known ? s.prog || "" : "", placeholder: "bv. I IV vi V  of  i bVII bVI V" });
    const sstyle = sel([["open", "Open akkoorden waar het kan"], ["barre", "Allemaal barré"], ["drieklank", "Drieklanken in één positie (G-B-e)"]], s.style || "open");
    const sPreview = el("div", { class: "fb-wrap", style: "margin:4px 0 12px" });
    const sHint = el("p", { class: "hint" });
    const sd = () => ({ mode: "schema", root: skey.value, prog: sprog.value === "eigen" ? sown.value.trim() : sprog.value, style: sstyle.value });
    const drawSchema = () => {
      sown.parentNode && (sown.parentNode.style.display = sprog.value === "eigen" ? "" : "none");
      const d = sd(), ch = progressionChords(d), bad = progTokens(d).filter(t => !parseRoman(t));
      sPreview.textContent = "";
      const g = el("div", { class: "chords" });
      ch.forEach(c => { const cell = chordCell(c); cell.prepend(el("div", { class: "roman" }, c.roman)); g.append(cell); });
      sPreview.append(g);
      sHint.textContent = bad.length ? "Niet begrepen: " + bad.join(", ") + ". Gebruik I II III IV V VI VII (hoofdletter = majeur, klein = mineur), b/# ervoor, 7 / maj7 / ° erachter."
        : ch.length ? "In " + d.root + ": " + ch.map(c => c.name).join(" – ") : "";
    };
    skey.onchange = sprog.onchange = sstyle.onchange = drawSchema; sown.oninput = drawSchema;
    const schemaPanel = el("div", null,
      el("div", { class: "grid2" }, field("Toonsoort", skey), field("Schema", sprog)),
      field("Eigen schema", sown), field("Spelen als", sstyle), sHint, sPreview);
    drawSchema();
    const segW = el("button", { type: "button" }, "⇄ Wisselen"), segP = el("button", { type: "button" }, "↕ Posities"), segS = el("button", { type: "button" }, "🎶 Schema");
    const setMode = m => {
      mode = m;
      [[segW, wisselPanel, "wisselen"], [segP, posPanel, "posities"], [segS, schemaPanel, "schema"]].forEach(([b, p, k]) => { b.classList.toggle("on", m === k); p.style.display = m === k ? "" : "none"; });
      if (m === "schema") drawSchema();
    };
    segW.onclick = () => setMode("wisselen"); segP.onclick = () => setMode("posities"); segS.onclick = () => setMode("schema");
    setMode(mode);
    content.push(el("div", { class: "seg" }, segW, segP, segS), wisselPanel, posPanel, schemaPanel, field("Elk akkoord / elke vorm", beats));
    read = () => mode === "posities"
      ? (chordVoicings({ root: proot.value, qual: qual.value, family: fam.value }).length ? { mode, root: proot.value, qual: qual.value, family: fam.value, beats: +beats.value } : null)
      : mode === "schema" ? (progressionChords(sd()).length && progTokens(sd()).every(parseRoman) ? Object.assign(sd(), { beats: +beats.value }) : null)
      : (chosen.length ? { mode, chords: chosen.slice(), beats: +beats.value } : null);
  }
  const save = async () => {
    const d = read();
    if (!d) return toast(kind === "akkoorden" ? "Kies minstens één akkoord of een geldig schema" : "Kies een toonladder");
    const data = Object.assign({ kind, updated: Date.now() }, d);
    data.title = drillTitle(data);
    const id = s.id || slug(data.title).slice(0, 40) + "-" + rid().slice(0, 4);
    if (!s.id) { data.created = Date.now(); data.sections = { main: { pin: true } }; }
    else if (s.mode !== data.mode && kind === "noten") data.sections = { main: Object.assign({}, secState(s, "main"), { tempos: null, ticks: [] }) };
    try { await store.saveSong(id, data); ov.remove(); await reload(); toast(s.id ? "Opgeslagen" : "Toegevoegd aan ‘Nu oefenen’"); }
    catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
  };
  const del = async () => {
    if (!confirm("‘" + s.title + "’ verwijderen?")) return;
    try { await store.deleteSong(s.id); ov.remove(); if (location.hash.startsWith("#/oefen/")) location.hash = "#/"; await reload(); }
    catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); }
  };
  const ov = overlay((item ? "Bewerken: " : "Nieuw: ") + ({ toonladder: "toonladder", akkoorden: "akkoorden", noten: "noten op de hals" }[kind]), ...content,
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: save }, item ? "Opslaan" : "📌 Oefenen"),
      el("button", { onclick: () => ov.remove() }, "Annuleren"),
      item ? el("button", { class: "ghost", style: "margin-left:auto;color:#b3261e", onclick: del }, "🗑 Verwijderen") : null));
}


export { ALL_NAMES, CAGED, CHORDS, CHORD_GROUPS, DEG, FAMILY, IVNAME, NATURALS, NOTES_F, NOTES_S, OPEN, PROGS, QUAL, ROOTS, SCALES, STR, SVGNS, TRIAD_SETS, chordCell, chordDiagram, chordLong, chordOf, chordSym, chordToneNotes, chordVoicings, click, detectPitch, drillCards, drillChords, drillForm, drillTitle, drillView, ensureAudio, familyOk, fretboard, isDrill, ksBuffer, ksCache, master, mic, mod12, noteName, notenCards, parseRoman, pcOf, pick, pluck, posLabel, positionOptions, progName, progShort, progTokens, progressionChords, scaleNotes, scaleTab, scaleTitle, shapeFor, startMic, startSeq, stopMic, strum, sv };
