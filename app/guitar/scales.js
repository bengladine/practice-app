import { SCALES, OPEN, linearOpen, mod12, pcOf, reentrant } from "./theory.js";
import { QUAL } from "./chords.js";

const isArp = type => /^arp/.test(type);
// The chord tones from p0 up, all within one hand position. (A fixed number of notes per string, as for the scales,
// would climb the whole neck: the notes of a chord lie too far apart.) Tries the hand one fret below the first note
// up to right on it, and keeps the position with the smallest stretch.
function arpBox(open, p0, isTone) {
  const f0 = p0 - open[0];
  let best = null;
  for (const lo of [f0, f0 - 1, f0 - 2].filter(x => x >= 0)) {
    const hi = lo + 4, out = [];
    let s = 0;
    for (let p = p0; p <= open[open.length - 1] + hi; p++) {
      if (!isTone(p)) continue;
      // stay on this string while the hand reaches, else the next one; with a wide gap between two strings (drop
      // tunings) nothing is in reach: then the nearest place
      const away = i => Math.max(lo - (p - open[i]), p - open[i] - hi, 0);
      let to = -1;
      for (let i = s; i < open.length; i++) if (p >= open[i] && (to < 0 || away(i) < away(to))) to = i;
      s = to;
      out.push({ s, f: p - open[s], p });
    }
    const fr = out.map(n => n.f), span = Math.max(...fr) - Math.min(...fr);
    if (!best || span < best.span) best = { span, out };
  }
  return best.out;
}

// ================= scale positions on the neck, without the browser (tests use it too) =================
// One position = 2 notes per string (pentatonic/blues: the 5 standard boxes) or 3 per string (7-note scales);
// an arpeggio stays in one hand position instead (arpBox),
// starting on scale degree <pos> on the lowest string. <open> = the open strings (tuning). "oct" = one octave from the root, "hals" = all notes, frets 0-15.
// Re-entrant (ukulele G C E A): the G string is higher than the C, so a position starting on it would jump an
// octave. Positions use the C, E and A strings (as ukulele players do); the whole neck shows the G too.
function scaleNotes(root, type, pos, open = OPEN) {
  if (!reentrant(open)) return linearScale(root, type, pos, open);
  if (pos !== "hals") return linearScale(root, type, pos, open.slice(1)).map(n => Object.assign({}, n, { s: n.s + 1 }));
  return linearScale(root, type, pos, linearOpen(open)).map(n => n.s === 0 ? Object.assign({}, n, { p: n.p + 12 }) : n);
}
function linearScale(root, type, pos, open) {
  const sc = SCALES[type], r = pcOf(root), iv = sc.iv;
  const deg = p => mod12(p - r);
  if (pos === "hals") {
    const out = [];
    open.forEach((o, s) => { for (let f = 0; f <= 15; f++) { const d = deg(o + f); if (iv.includes(d) || d === sc.blue) out.push({ s, f, p: o + f, d }); } });
    return out;
  }
  const start = pos === "oct" ? 0 : (+pos - 1) % iv.length;
  if (isArp(type)) {
    const out = arpBox(open, open[0] + mod12(r + iv[start] - open[0]), p => iv.includes(deg(p))).map(n => Object.assign(n, { d: deg(n.p) }));
    return pos === "oct" ? out.filter(n => n.p <= out[0].p + 12) : out;
  }
  const k = iv.length >= 7 ? 3 : 2;
  for (const shift of [0, 12]) {
    let p = open[0] + mod12(r + iv[start] - open[0]) + shift, ok = true;
    const out = [];
    for (let s = 0; s < open.length && ok; s++) for (let j = 0; j < k; j++) {
      const f = p - open[s];
      if (f < 0) { ok = false; break; }
      out.push({ s, f, p, d: deg(p) });
      do p++; while (!iv.includes(deg(p)));
    }
    if (!ok) continue;
    if (sc.blue != null) {           // blues: add the b5 wherever it falls inside the box
      const lo = Math.min(...out.map(n => n.f)), hi = Math.max(...out.map(n => n.f));
      open.forEach((o, s) => { for (let f = lo; f <= hi; f++) if (deg(o + f) === sc.blue && !out.some(n => n.p === o + f)) {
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

// ---- the order you play a position in ----
const ORDERS = [["recht", "Op en neer"], ["tertsen", "Tertsen (1–3, 2–4, 3–5)"], ["groep3", "Groepjes van 3 (1–2–3, 2–3–4)"], ["groep4", "Groepjes van 4 (1–2–3–4, 2–3–4–5)"]];
const SUBS = [["1", "Kwarten (1 per tel)"], ["2", "Achtsten (2 per tel)"], ["3", "Triolen (3 per tel)"], ["4", "Zestienden (4 per tel)"]];
const orderOf = d => ORDERS.some(o => o[0] === d.order) ? d.order : "recht";
const subOf = d => [1, 2, 3, 4].includes(+d.sub) ? +d.sub : 2;
// up in that order, and the same way back down
function upDown(notes, order) {
  const cell = { tertsen: [0, 2], groep3: [0, 1, 2], groep4: [0, 1, 2, 3] }[order] || [0];
  const up = [];
  for (let i = 0; i + cell[cell.length - 1] < notes.length; i++) cell.forEach(c => up.push(notes[i + c]));
  return up.length ? up.concat(up.slice(0, -1).reverse()) : notes.slice();
}

// ---- which scale to improvise with over a progression ----
// chords: [{ pc, qual }], d.root = the key. Blues → the blues scale. Otherwise major or minor comes from the I chord
// itself, wherever it is in the progression (ii – V – I starts on a minor chord, but is major); without a I chord,
// major. Then the scale of that kind with the most of the chords' own notes in it (I – bVII – IV: mixolydian).
function keyScale(d, chords, blues) {
  if (blues) return "blues";
  const key = pcOf(d.root), home = chords.find(c => c.pc === key);
  const minor = !!(home && QUAL[home.qual].minor);
  const misses = t => chords.reduce((n, c) => n + QUAL[c.qual].iv.filter(x => !SCALES[t].iv.includes(mod12(c.pc + x - key))).length, 0);
  return (minor ? ["mineur", "dorisch", "harmmin"] : ["majeur", "mixo"]).reduce((a, b) => misses(b) < misses(a) ? b : a);
}

export { ORDERS, SUBS, isArp, keyScale, orderOf, scaleNotes, subOf, upDown };
