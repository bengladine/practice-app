// ================= timing exercise: patterns and the grid (no browser code) =================
// A pattern is one bar of 4/4 on a grid of `steps` per bar (16 = sixteenths, 12 = eighth triplets). `v` lists, per
// voice, the steps where something is played. `fill` (optional) is the bar played instead every 4th bar
// (3 bars of groove, 1 bar of fill). Voices: hh hi-hat, sd snare, bd bass drum, t fill (snare/toms),
// x any note (no split per drum: works for every instrument).
// The analysis files every hit under the voice of the grid step it lands on, so a hit on 2 in a rock beat is "snare"
// even when the hi-hat plays with it (on beats with both, the microphone hears the snare first).
const all = n => Array.from({ length: n }, (_, i) => i);
const even = n => all(n).filter(i => i % 2 === 0);
const ROCK = { steps: 16, v: { hh: even(16), bd: [0, 8], sd: [4, 12] } };
const PATTERNS = [
  { id: "kwarten", group: "Basis", name: "Kwartnoten", bar: { steps: 16, v: { x: [0, 4, 8, 12] } } },
  { id: "achtsten", group: "Basis", name: "Achtste noten", bar: { steps: 16, v: { x: even(16) } } },
  { id: "zestienden", group: "Basis", name: "Zestiende noten", bar: { steps: 16, v: { x: all(16) } } },
  { id: "triolen", group: "Basis", name: "Achtste triolen", bar: { steps: 12, v: { x: all(12) } } },
  { id: "bd-sd", group: "Grooves", name: "Bass drum 1 & 3, snare 2 & 4", bar: { steps: 16, v: { bd: [0, 8], sd: [4, 12] } } },
  { id: "rock", group: "Grooves", name: "Rockbeat (hi-hat in achtsten)", bar: ROCK },
  { id: "rock-bd", group: "Grooves", name: "Rockbeat, bass drum op 1, 3 en 3-en", bar: { steps: 16, v: { hh: even(16), bd: [0, 8, 10], sd: [4, 12] } } },
  { id: "four", group: "Grooves", name: "Four on the floor", bar: { steps: 16, v: { bd: [0, 4, 8, 12], sd: [4, 12], hh: [2, 6, 10, 14] } } },
  { id: "fill-tel4", group: "Groove + fill", name: "Rockbeat + fill op tel 4 (zestienden)", bar: ROCK,
    fill: { steps: 16, v: { hh: [0, 2, 4, 6, 8, 10], bd: [0, 8], sd: [4], t: [12, 13, 14, 15] } } },
  { id: "fill-8", group: "Groove + fill", name: "3 maten rockbeat + 1 maat fill in achtsten", bar: ROCK, fill: { steps: 16, v: { t: even(16) } } },
  { id: "fill-16", group: "Groove + fill", name: "3 maten rockbeat + 1 maat fill in zestienden", bar: ROCK, fill: { steps: 16, v: { t: all(16) } } },
  { id: "fill-trio", group: "Groove + fill", name: "3 maten rockbeat + 1 maat fill in triolen", bar: ROCK, fill: { steps: 12, v: { t: all(12) } } }
];
const patternOf = id => PATTERNS.find(p => p.id === id) || PATTERNS[0];
// voices in the order of the lanes (top to bottom, as on a drum staff), with their names
const VOICES = [["hh", "Hi-hat"], ["t", "Fill"], ["sd", "Snare"], ["bd", "Bass drum"], ["x", "Noten"]];
// one step can carry more voices (hi-hat + snare); the hit counts for the loudest / most telling one
const LEAD = ["sd", "t", "bd", "hh", "x"];
const GAPS = [["0", "Geen: klik in elke maat"], ["2-2", "2 maten klik, 2 maten stil"], ["3-1", "3 maten klik, 1 maat stil"],
  ["4-4", "4 maten klik, 4 maten stil"], ["1-1", "1 maat klik, 1 maat stil"]];
const gapOf = g => { const m = String(g || "0").match(/^(\d+)-(\d+)$/); return m ? { on: +m[1], off: +m[2] } : null; };
const isFillBar = (p, b) => !!p.fill && b % 4 === 3;
const isSilent = (gap, b) => !!gap && b % (gap.on + gap.off) >= gap.on;

// every note the exercise expects: { t (seconds from the first beat), bar, pos (0..1 in the bar), step, steps,
// voices, lead, fill, silent, one (step 0), afterFill / afterGap (the 1 right after a fill / after the silence) }
function expected(cfg, bpm) {
  const p = patternOf(cfg.pat), gap = gapOf(cfg.gap), barSec = 4 * 60 / bpm, out = [];
  for (let b = 0; b < cfg.bars; b++) {
    const bar = isFillBar(p, b) ? p.fill : p.bar;
    for (let s = 0; s < bar.steps; s++) {
      const voices = Object.keys(bar.v).filter(k => bar.v[k].includes(s));
      if (!voices.length) continue;
      out.push({ t: b * barSec + s / bar.steps * barSec, bar: b, pos: s / bar.steps, step: s, steps: bar.steps, voices,
        lead: LEAD.find(k => voices.includes(k)), fill: isFillBar(p, b), silent: isSilent(gap, b), one: s === 0,
        afterFill: s === 0 && b > 0 && isFillBar(p, b - 1), afterGap: s === 0 && b > 0 && isSilent(gap, b - 1) && !isSilent(gap, b) });
    }
  }
  return out;
}

// Hits (seconds from the first beat, already corrected for the phone's delay) → the offset of each expected note.
// A hit belongs to the nearest expected note, if it is closer than half the distance to that note's neighbours
// (at most 150 ms); a second hit on the same note, or one that belongs nowhere, is an extra.
// → { offs: [ms or null per expected note], extras: [{ bar, pos }] }
function match(exp, hits, bpm) {
  const offs = exp.map(() => null), best = exp.map(() => Infinity), extras = [];
  const barSec = 4 * 60 / bpm;
  const win = exp.map((e, i) => Math.min(0.15, Math.min(i ? e.t - exp[i - 1].t : Infinity, i < exp.length - 1 ? exp[i + 1].t - e.t : Infinity) / 2));
  const extra = t => { const b = Math.floor(t / barSec); if (b >= 0 && t >= -0.15) extras.push({ bar: b, pos: +((t - b * barSec) / barSec).toFixed(4) }); };
  hits.forEach(t => {
    let lo = 0, hi = exp.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (exp[m].t < t) lo = m + 1; else hi = m; }
    let k = lo;
    if (k > 0 && Math.abs(exp[k - 1].t - t) < Math.abs(exp[k].t - t)) k--;
    const d = t - exp[k].t;
    if (Math.abs(d) > win[k]) return extra(t);
    if (Math.abs(d) < best[k]) { if (best[k] !== Infinity) extra(exp[k].t + offs[k] / 1000); best[k] = Math.abs(d); offs[k] = Math.round(d * 1000); }
    else extra(t);
  });
  return { offs, extras };
}

// numbers for a group of offsets (ms): mean (− = in front of the beat, + = behind), spread, share within ±10/±25 ms
function stats(list) {
  const v = list.filter(x => x != null);
  if (!v.length) return null;
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / v.length);
  return { n: v.length, mean: Math.round(mean), sd: Math.round(sd), tight: Math.round(100 * v.filter(x => Math.abs(x) <= 10).length / v.length),
    ok: Math.round(100 * v.filter(x => Math.abs(x) <= 25).length / v.length) };
}
// In the fills: the last notes compared with the first (per fill bar) → ms; below 0 = rushing (the fill speeds up)
function fillTrend(exp, offs) {
  const bars = [...new Set(exp.filter(e => e.fill && e.lead === "t").map(e => e.bar))], diffs = [];
  bars.forEach(b => {
    const o = exp.map((e, i) => e.bar === b && e.lead === "t" ? offs[i] : undefined).filter(x => x !== undefined && x !== null);
    if (o.length < 4) return;
    const q = Math.max(1, Math.floor(o.length / 4)), avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    diffs.push(avg(o.slice(-q)) - avg(o.slice(0, q)));
  });
  return diffs.length ? Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length) : null;
}

export { GAPS, LEAD, PATTERNS, VOICES, expected, fillTrend, gapOf, isFillBar, isSilent, match, patternOf, stats };
