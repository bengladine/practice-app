// Independence data and its Drumsheet link, without the browser (the request agent in agent/ uses it too).
// An ostinato (a fixed pattern that keeps going) with variations on top: one rhythmic cell (which of the notes within
// a beat are played: on 16ths 1 e & a, on triplets 1 trip let) on every beat, on the snare or the bass drum.
// The cells run from 1 note to all of them, so the list goes from easy to hard (the idea of Chaffee's and
// Reed's books). Fill mode: groove bars, then a bar where the cell is played as a fill around the toms.

// [id, label, div, lines (one bar), short label for the title]
const OSTINATOS = [
  ["hh8", "Hi-hat achtsten", 16, { H: "x-x-x-x-x-x-x-x-" }, "Hi-hat 8sten"],
  ["hh8k", "Hi-hat achtsten + bass drum op 1 en 3", 16, { H: "x-x-x-x-x-x-x-x-", K: "o-------o-------" }, "Hi-hat + bass drum"],
  ["hh8s", "Hi-hat achtsten + snare op 2 en 4", 16, { H: "x-x-x-x-x-x-x-x-", S: "----o-------o---" }, "Hi-hat + snare"],
  ["hh16", "Hi-hat zestienden", 16, { H: "xxxxxxxxxxxxxxxx" }, "Hi-hat 16den"],
  ["ride4", "Ride op de tel + hi-hat voet op 2 en 4", 16, { H: "r---r---r---r---", K: "----x-------x---" }, "Ride + voet"],
  ["fotf", "Four on the floor + hi-hat op de &", 16, { H: "--x---x---x---x-", K: "o---o---o---o---" }, "Four on the floor"],
  ["jazz", "Jazz ride + hi-hat voet op 2 en 4 (triolen)", 12, { H: "r--r-rr--r-r", K: "---x-----x--" }, "Jazz ride"]
];
const ostinato = id => OSTINATOS.find(o => o[0] === id);
const VOICES = [["snare", "Snare", "S", "o"], ["kick", "Bass drum", "K", "o"]];
const SETS = [["1", "1 noot per tel"], ["2", "2 noten per tel"], ["3", "3 noten per tel"], ["all", "Alle cellen, van makkelijk naar moeilijk"]];
const FORMS = [["over", "Variatie over het ostinato"], ["fill", "Fill: groove, dan een maat fill rond de toms"]];

// the cells for n notes per beat (4 = 16ths, 3 = triplets): bit i = note i of the beat; fewest notes first
function cells(n) {
  const out = [];
  for (let m = 1; m < 1 << n; m++) out.push(m);
  const count = m => m.toString(2).split("").filter(x => x === "1").length;
  // fewer notes first; then the earliest note first (1 before e before & before a)
  return out.sort((a, b) => count(a) - count(b) || b.toString(2).padStart(n, "0").split("").reverse().join("").localeCompare(a.toString(2).padStart(n, "0").split("").reverse().join("")));
}
const SYL = { 4: ["1", "e", "&", "a"], 3: ["1", "trip", "let"] };
const cellName = (m, n) => SYL[n].filter((_, i) => m & (1 << i)).join(" ");

const defaults = s => ({ ost: ostinato(s.ost) ? s.ost : "hh8k", voice: VOICES.some(v => v[0] === s.voice) ? s.voice : "snare",
  set: SETS.some(x => x[0] === s.set) ? s.set : "1", form: FORMS.some(x => x[0] === s.form) ? s.form : "over",
  fillBars: s.fillBars === 1 ? 1 : 3, bpm: +s.bpm || 80 });

// the variations of an item: [{ cell, name }]
function variations(item) {
  const d = defaults(item), n = ostinato(d.ost)[2] === 12 ? 3 : 4;
  return cells(n).filter(m => d.set === "all" || m.toString(2).split("").filter(x => x === "1").length === +d.set)
    .map(cell => ({ cell, name: cellName(cell, n) }));
}

// why it can't be done, or ""
function indepProblem(d) {
  const o = ostinato(d.ost), v = VOICES.find(x => x[0] === d.voice);
  if (!o) return "Kies een ostinato.";
  if (d.form === "over" && o[3][v[2]] && !(v[2] === "K" && /^[-x]+$/.test(o[3].K))) return "Dit ostinato speelt al op de " + v[1].toLowerCase() + ": kies de andere stem voor de variaties.";
  if (!variations(d).length) return "Bij triolen zijn er maar 3 noten per tel: kies 1, 2 of 3 noten.";
  return "";
}

// the Drumsheet query for variation i (0-based)
function indepQuery(item, i) {
  const d = defaults(item);
  if (indepProblem(d)) return null;
  const o = ostinato(d.ost), div = o[2], n = div === 12 ? 3 : 4, bar = n * 4;
  const vs = variations(d), v = vs[((i % vs.length) + vs.length) % vs.length];
  const onCell = step => !!(v.cell & (1 << (step % n)));
  const line = k => o[3][k] || "-".repeat(bar);
  const lines = { H: [], S: [], K: [], T1: [], T2: [], T4: [], Stickings: [] };
  const groove = d.form === "fill";
  const bars = groove ? d.fillBars + 1 : 1;
  // kick o + foot x on one line = X
  const join = (a, b) => a === "-" ? b : b === "-" ? a : (a + b).includes("o") && (a + b).includes("x") ? "X" : a;
  for (let b = 0; b < bars; b++) {
    const fillBar = groove && b === bars - 1;
    const seg = { H: "", S: "", K: "", T1: "", T2: "", T4: "", Stickings: "" };
    let hand = 0;
    for (let s = 0; s < bar; s++) {
      const beat = Math.floor(s / n);
      let H = line("H")[s], S = line("S")[s], K = line("K")[s], T1 = "-", T2 = "-", T4 = "-", st = "-";
      if (!groove) {
        if (onCell(s)) { if (d.voice === "snare") S = "o"; else K = join(K, "o"); }
      } else if (!fillBar) {
        // the groove: the ostinato with a backbeat and bass drum where those lines are free
        if (!o[3].S && s % (2 * n) === n) S = "o";
        if (!/o/.test(o[3].K || "") && s % (2 * n) === 0) K = join(K, "o");
        if (b === 0 && s === 0) H = "C";                  // crash on the 1 after the fill
      } else {
        // the fill: the cell on every beat, around the kit (snare, high tom, mid tom, floor tom); hands stop the ostinato
        H = "-"; S = "-";
        if (onCell(s)) {
          if (beat === 0) S = "o"; else if (beat === 1) T1 = "o"; else if (beat === 2) T2 = "o"; else T4 = "o";
          st = hand++ % 2 ? "L" : "R";
        }
        K = /x/.test(o[3].K || "") ? line("K")[s].replace("o", "-") : K;
      }
      Object.assign(seg, { H: seg.H + H, S: seg.S + S, K: seg.K + K, T1: seg.T1 + T1, T2: seg.T2 + T2, T4: seg.T4 + T4, Stickings: seg.Stickings + st });
    }
    for (const k of Object.keys(seg)) lines[k].push(seg[k]);
  }
  let q = "TimeSig=4/4&Div=" + div + "&Tempo=" + d.bpm + "&Measures=" + bars + "&Title=" + encodeURIComponent((groove ? "Fill " : "Variatie ") + v.name);
  for (const k of ["H", "S", "K", "T1", "T2", "T4"]) if (k.length === 1 || lines[k].some(x => /[^-]/.test(x))) q += "&" + k + "=|" + lines[k].join("|") + "|";
  if (lines.Stickings.some(x => /[^-]/.test(x))) q += "&Stickings=|" + lines.Stickings.join("|") + "|";
  return q;
}

export { FORMS, OSTINATOS, SETS, VOICES, cellName, cells, defaults, indepProblem, indepQuery, ostinato, variations };
