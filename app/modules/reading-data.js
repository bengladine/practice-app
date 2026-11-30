// Reading trainer data and its Drumsheet link, without the browser (the request agent in agent/ uses it too).
// Random bars of rhythm at a level: each beat gets a random cell from the level's set (which notes of the beat are
// played: on 16ths 1 e & a, on triplets 1 trip let). Drumsheet writes and plays them; 🎲 makes new bars.

// [id, label, notes per beat, cells (bit i = note i of the beat; 0 = a rest for the whole beat)]
const LEVELS = [
  ["1", "Kwartnoten en rusten", 4, [0b0001, 0b0000]],
  ["2", "Achtsten", 4, [0b0001, 0b0000, 0b0101, 0b0100]],
  ["3", "Eenvoudige zestienden", 4, [0b0001, 0b0101, 0b0100, 0b1111, 0b0111, 0b1101]],
  ["4", "Alle zestienden", 4, Array.from({ length: 16 }, (_, i) => i)],
  ["5", "Triolen", 3, [0b001, 0b000, 0b111, 0b011, 0b101, 0b110]],
  ["6", "Triolen, alle", 3, Array.from({ length: 8 }, (_, i) => i)]
];
const level = id => LEVELS.find(l => l[0] === id);
const VOICINGS = [["snare", "Snare"], ["mix", "Snare en bass drum (door elkaar)"], ["hh", "Snare over hi-hat achtsten"]];

const defaults = s => ({ level: level(s.level) ? s.level : "2", voicing: VOICINGS.some(v => v[0] === s.voicing) ? s.voicing : "snare",
  bars: [1, 2, 4].includes(+s.bars) ? +s.bars : 2, bpm: +s.bpm || 70 });

// random bars: rnd() in [0, 1) (Math.random, or a seeded one for tests). Returns [[cell per beat] per bar].
function randomBars(item, rnd = Math.random) {
  const d = defaults(item), cells = level(d.level)[3];
  const out = [];
  for (let b = 0; b < d.bars; b++) {
    let bar;
    do bar = Array.from({ length: 4 }, () => cells[Math.floor(rnd() * cells.length)]);
    while (bar.every(c => c === 0));                         // not a whole bar of rests
    out.push(bar);
  }
  return out;
}

// the Drumsheet query for those bars (mix: which of the notes go to the bass drum, from rnd too)
function readingQuery(item, bars, rnd = Math.random) {
  const d = defaults(item), n = level(d.level)[2], div = n * 4, steps = n * 4;
  const lines = { H: [], S: [], K: [] };
  for (const bar of bars) {
    let H = "", S = "", K = "";
    for (let s = 0; s < steps; s++) {
      const beat = Math.floor(s / n), note = !!(bar[beat] & (1 << (s % n)));
      const kick = d.voicing === "mix" && note && rnd() < 0.4;
      S += note && !kick ? "o" : "-";
      K += kick ? "o" : "-";
      H += d.voicing === "hh" && n === 4 && s % 2 === 0 ? "x" : d.voicing === "hh" && n === 3 && s % 3 !== 1 ? "x" : "-";
    }
    lines.H.push(H); lines.S.push(S); lines.K.push(K);
  }
  return "TimeSig=4/4&Div=" + div + "&Tempo=" + d.bpm + "&Measures=" + bars.length + "&Title=" + encodeURIComponent("Lezen") +
    ["H", "S", "K"].map(k => "&" + k + "=|" + lines[k].join("|") + "|").join("");
}

export { LEVELS, VOICINGS, defaults, level, randomBars, readingQuery };
