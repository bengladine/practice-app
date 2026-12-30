import { GROOVES } from "./groove-presets.js";

// ================= grooves to jam over, without the browser (the request agent and the tests use it too) =================
// The same query as a Drumsheet / Groove Scribe link (modules/groove.js): "TimeSig=4/4&Div=16&…&H=|x-x-…|&S=|…|&K=|…|".
// The groove exercise shows and plays it in Drumsheet, on another site; to jam, the drums have to stay exactly together
// with the bass and the chords and follow the tempo slider, so the app reads the notes here and plays them itself
// (core/drums.js, core/band.js).
const q = (name, bpm, div, h, s, k, sig = "4/4") => ({ id: name.toLowerCase().replace(/\W+/g, "-"), name, bpm,
  groove: "TimeSig=" + sig + "&Div=" + div + "&Tempo=" + bpm + "&Measures=1&H=|" + h + "|&S=|" + s + "|&K=|" + k + "|" });
const BEATS = [
  q("Rock", 100, 16, "x-x-x-x-x-x-x-x-", "----o-------o---", "o-------o-o-----"),
  q("Shuffle", 90, 12, "x-xx-xx-xx-x", "---o-----o--", "o-----o-o---"),
  q("Funk", 95, 16, "x-x-x-x-x-x-x-x-", "----O--g-g--O--g", "o-o---o---o-----"),
  q("Bossa nova", 120, 16, "x-x-x-x-x-x-x-x-", "x--x--x---x--x--", "o-----o-o-----o-"),
  q("Jazz", 120, 12, "r--r-rr--r-r", "------------", "---x-----x--"),
  q("Reggae", 75, 12, "x-xx-xx-xx-x", "------x-----", "------o-----"),
  q("Disco", 115, 16, "x-o-x-o-x-o-x-o-", "----o-------o---", "o---o---o---o---"),
  q("Ballad 12/8", 60, 12, "xxxxxxxxxxxx", "---o-----o--", "o-----o----o"),
  // other meters: for a piece in that meter (groovesFor)
  q("3/4", 100, 16, "x-x-x-x-x-x-", "----o---o---", "o-----------", "3/4"),
  q("Jazz 3/4", 120, 12, "r--r-rr--", "---------", "---x-----", "3/4"),
  q("6/8", 120, 16, "x-x-x-x-x-x-", "------o-----", "o---------o-", "6/8"),
  q("12/8", 180, 16, "x-x-x-x-x-x-x-x-x-x-x-x-", "------o-----------o-----", "o---------o-o-----------", "12/8"),
  q("9/8", 180, 16, "x-x-x-x-x-x-x-x-x-", "------o-----o-----", "o-----------------", "9/8"),
  q("5/4", 110, 16, "x-x-x-x-x-x-x-x-x-x-", "----o-----------o---", "o-----o-----o-------", "5/4"),
  q("7/8", 160, 16, "x-x-x-x-x-x-x-", "----o-------o-", "o-------o-----", "7/8"),
  ...GROOVES.map(g => ({ id: g.name.toLowerCase(), name: g.name, bpm: +g.groove.match(/Tempo=(\d+)/)[1], groove: g.groove }))
];
const beatOf = groove => BEATS.find(b => b.groove === groove);

const param = (groove, k) => { const m = String(groove || "").match(new RegExp("(?:^|&)" + k + "=([^&]*)", "i")); if (!m) return null; try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } };

// what a letter plays: the drums of core/drums.js (null = nothing), the same as in Drumsheet (its js/noteArrays.js and
// js/midiFile.js). K2 is the left foot of a double bass drum
const VOICES = {
  H: { "-": null, x: "hat", "+": "hat", X: "hatAccent", o: "open", c: "crash", C: "crash2", s: "stack", r: "ride", R: "ride", b: "bell", B: "bell", m: "cowbell", n: "click", N: "click" },
  S: { "-": null, o: "snare", O: "accent", g: "ghost", x: "rim", r: "rimshot", R: "rimshot", f: "flam", d: "drag", b: "buzz", B: "buzz" },
  K: { "-": null, o: "kick", x: "foot", X: "kickFoot" },
  K2: { "-": null }, T1: { "-": null }, T2: { "-": null }, T3: { "-": null }, T4: { "-": null }
};
const ONE = { K2: "kick", T1: "tom1", T2: "tom2", T3: "tom3", T4: "floor" };

// A groove as bars of hits: [{ len (in quarter notes), count, unit, triplets, hits: [{ at (quarter notes from the bar's
// start), v, dur (an open hi-hat: until the next hi-hat closes it) }] }]; [] when it can't be read.
// (Drumsheet has no limit on bars: whole songs come in too)
const MAX_READ = 500;
function readBeat(groove) {
  const timeSig = param(groove, "TimeSig") || "4/4", n = Math.min(MAX_READ, Math.max(1, +param(groove, "Measures") || 1));
  const meters = (param(groove, "Meters") || "").split(/[,|]/);
  const lines = {};
  for (const k in VOICES) {
    const v = param(groove, k);
    if (v == null) continue;
    let bars = v.replace(/[:!()[\]]/g, "").replace(/^\||\|$/g, "").split("|");
    // written without bar lines: cut in equal pieces
    if (bars.length !== n) { const all = bars.join(""), per = all.length / n; if (!Number.isInteger(per)) continue; bars = Array.from({ length: n }, (_, i) => all.slice(i * per, (i + 1) * per)); }
    lines[k] = bars;
  }
  if (!Object.values(lines).some(bars => bars.some(b => /[^-]/.test(b)))) return [];
  const swing = Math.min(60, Math.max(0, +param(groove, "Swing") || 0)) / 100;
  // Drumsheet writes every bar as long as the time signature of the whole; a shorter bar only uses the first part of it
  const base = (([, c, u]) => c * 4 / u)(timeSig.match(/^(\d+)\/(\d+)$/) || [, 4, 4]);
  // (no hi-hat line in the link: Drumsheet writes one, on every step)
  const steps = Math.round((+param(groove, "Div") || 16) * base / 4);
  if (!param(groove, "H") && steps !== 48) lines.H = Array(n).fill("x".repeat(steps));
  const cells = {};
  for (const k in lines) cells[k] = Math.max(...lines[k].map(s => s.length));
  const out = [];
  for (let b = 0; b < n; b++) {
    const m = (meters[b] || timeSig).match(/^(\d+)\/(\d+)$/) || [, 4, 4], count = +m[1] || 4, unit = +m[2] || 4, len = count * 4 / unit;
    const hits = [];
    let triplets = false;
    for (const k in lines) {
      const s = lines[k][b] || "", step = base / cells[k], per = Math.round(1 / step), swung = swing && [2, 4, 8].includes(per);
      [...s].forEach((c, i) => {
        const v = c === "-" ? null : ONE[k] || VOICES[k][c] || (k === "H" ? "hat" : k === "S" ? "snare" : "kick");
        // swing moves every second note later, by a part of a step (Groove Scribe: 33 % = triplets)
        const at = i * step;
        if (!v || at > len - 1e-6) return;
        hits.push({ at: at + (swung && i % 2 ? swing * step : 0), v });
        // a fine grid (triplets and sixteenths in one bar) is only triplets where a note is on one
        if (per % 3 === 0 && (per < 12 || Math.abs(at * 8 - Math.round(at * 8)) > .01)) triplets = true;
      });
    }
    hits.sort((x, y) => x.at - y.at);
    out.push({ len, count, unit, triplets, hits });
  }
  // an open hi-hat rings until the next note on the hi-hat line or the foot (as in Drumsheet); the groove repeats, so after the last bar comes the first
  const starts = []; let total = 0;
  out.forEach(b => { starts.push(total); total += b.len; });
  const shut = out.flatMap((b, i) => b.hits.filter(h => ["hat", "hatAccent", "open", "crash", "crash2", "stack", "ride", "bell", "cowbell", "click", "foot", "kickFoot"].includes(h.v)).map(h => starts[i] + h.at));
  out.forEach((b, i) => b.hits.forEach(h => {
    if (h.v !== "open") return;
    const t = starts[i] + h.at, next = shut.find(x => x > t + 1e-6);
    h.dur = (next == null ? shut[0] + total : next) - t;
  }));
  return out;
}
// the meter most bars of a groove have (as it says in the link when it can't be read), and whether all bars have it
function mainMeter(groove) {
  const bars = readBeat(groove), sig = (param(groove, "TimeSig") || "").match(/^(\d+)\/(\d+)$/) || [, 4, 4], n = new Map();
  (bars.length ? bars : [{ count: +sig[1] || 4, unit: +sig[2] || 4 }]).forEach(b => { const k = b.count + "/" + b.unit; n.set(k, (n.get(k) || 0) + 1); });
  const [count, unit] = [...n].sort((a, b) => b[1] - a[1])[0][0].split("/").map(Number);
  return { count, unit, same: n.size === 1 };
}
// does groove q fit a piece with bars of `bar` beats (unit: 8 = eighths, as in 6/8)? Bars of 1, 2 or 8 beats go with 4/4.
function fits(groove, { bar = 4, unit = 4 } = {}) {
  const n = unit === 4 && [1, 2, 8].includes(bar) ? 4 : bar, bars = readBeat(groove);
  return !!bars.length && bars.every(b => b.count === n && (b.unit === 8) === (unit === 8));
}
// the ready-made ones that fit; a piece in triplets: those in triplets first
const groovesFor = meter => {
  const list = BEATS.filter(b => fits(b.groove, meter)), tri = b => readBeat(b.groove)[0].triplets;
  if (!meter || !meter.triplets) return list;
  const rank = b => meter.triplets === "all" && b.id === "ballad-12-8" ? 0 : tri(b) ? 1 : 2;
  return list.slice().sort((a, b) => rank(a) - rank(b));
};
// where the bass plays along between two points of a bar: on the bass drum (at least an eighth apart), always on the first beat
function bassSpots(bar, from, to) {
  const out = [0];
  (bar ? bar.hits : []).filter(h => /^kick/.test(h.v) && h.at > from && h.at < to - .25).forEach(h => { if (h.at - from - out[out.length - 1] >= .5) out.push(h.at - from); });
  return out;
}

export { BEATS, bassSpots, beatOf, fits, groovesFor, mainMeter, readBeat };
