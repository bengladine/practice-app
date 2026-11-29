import { OPEN, SCALES, STR, mod12, pcOf } from "../guitar/theory.js";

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

export { posLabel, positionOptions, scaleNotes, scaleTab, scaleTitle };
