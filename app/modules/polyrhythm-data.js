// Polyrhythm data and its Drumsheet link, without the browser (the request agent in agent/ uses it too).
// a:b = a notes (layer A) against b notes (layer B) in the same time span (one cycle). Each layer is played on a drum
// voice of its own, so Drumsheet draws and plays it on the kit.
//
// How it fits Drumsheet: one layer sits on the beats (the pulse), the other is spread over them. A beat can only be
// split in 2, 3, 4, 6 or 8 there (8ths, triplets, 16ths, sextuplets, 32nds), so the spread layer's count per pulse
// must be one of those. B is the pulse when that works (3:2 = triplets over 2 beats), else A (5:4 = 5 beats with
// 16ths, layer B every 5 sixteenths). Pulses 2 and 4 go in 4/4, others in their own meter (3/4, 5/4, 7/4, …).

// [id, label, line, char]: the Drumsheet voice line (H S K T1 T4) and the character that plays it there
const VOICES = [
  ["kick", "Bass drum", "K", "o"], ["snare", "Snare", "S", "o"], ["xstick", "Cross-stick", "S", "x"],
  ["hihat", "Hi-hat", "H", "x"], ["ride", "Ride", "H", "r"], ["bell", "Ride bell", "H", "b"], ["cowbell", "Koebel", "H", "m"],
  ["foot", "Hi-hat voet", "K", "x"], ["tom", "Hoge tom", "T1", "o"], ["floor", "Floor tom", "T4", "o"]
];
const voice = id => VOICES.find(v => v[0] === id);
const HANDS = ["snare", "xstick", "hihat", "ride", "bell", "cowbell", "tom", "floor"];
const PER_BEAT = [2, 3, 4, 6, 8];        // what one beat can be split into in Drumsheet (Div = 4 × this, in x/4)
const MODES = [["both", "Samen"], ["noA", "Zonder A (jij speelt A)"], ["noB", "Zonder B (jij speelt B)"], ["swap", "Wisselen: 2 maten samen, 2 zonder A"]];

const gcd = (x, y) => y ? gcd(y, x % y) : x;

// the layout for a:b, or null if Drumsheet can't write it: which layer is the pulse, beats per cycle, notes per beat
function polyLayout(a, b) {
  if (!(a >= 2 && a <= 9 && b >= 2 && b <= 9) || a === b) return null;
  const g = gcd(a, b), A = a / g, B = b / g;
  if (A === 1 || B === 1) return null;                     // 4:2 = 2:1 is not a polyrhythm
  const pick = (pulse, per) => {
    if (!PER_BEAT.includes(per)) return null;
    const fits44 = pulse === 2 || pulse === 4, beats = fits44 ? 4 : pulse;
    return { pulse, per, beats, cycles: beats / pulse, timeSig: beats + "/4", div: per * 4, n: beats * per };
  };
  const onB = pick(B, A);
  if (onB) return Object.assign(onB, { pulseLayer: "b", A, B });
  const onA = pick(A, B);
  return onA ? Object.assign(onA, { pulseLayer: "a", A, B }) : null;
}

// the ratios people practise, for the list (all of them fit Drumsheet)
const PRESETS = [[3, 2], [2, 3], [4, 3], [3, 4], [5, 4], [4, 5], [5, 3], [3, 5], [7, 4], [5, 2], [7, 2]]
  .filter(([a, b]) => polyLayout(a, b));

const defaults = s => ({ a: +s.a || 3, b: +s.b || 2, voiceA: voice(s.voiceA) ? s.voiceA : "cowbell", voiceB: voice(s.voiceB) ? s.voiceB : "kick",
  mode: MODES.some(m => m[0] === s.mode) ? s.mode : "both", sticking: s.sticking !== false, bpm: +s.bpm || 80 });

// why it can't be written (for the form), or "" when it can
function polyProblem(d) {
  if (!polyLayout(d.a, d.b)) return "Drumsheet kan " + d.a + ":" + d.b + " niet schrijven: een tel kan daar enkel in 2, 3, 4, 6 of 8 gedeeld worden.";
  if (voice(d.voiceA)[2] === voice(d.voiceB)[2]) return "Kies voor A en B een geluid op een andere lijn (bv. koebel en bass drum).";
  return "";
}

// the Drumsheet link query for it (mode: both / noA / noB / swap), or null
function polyQuery(item, mode) {
  const d = defaults(item), L = polyLayout(d.a, d.b);
  if (!L || polyProblem(d)) return null;
  mode = mode || d.mode;
  const cyc = L.n / L.cycles;                                       // grid steps per cycle
  const at = count => new Set(Array.from({ length: count }, (_, i) => Math.round(i * cyc / count)));
  const posA = at(L.A), posB = at(L.B);
  const bars = mode === "swap" ? 4 : 1;
  const [, , lineA, chA] = voice(d.voiceA), [, , lineB, chB] = voice(d.voiceB);
  const lines = { H: [], S: [], K: [], T1: [], T4: [], Stickings: [] };
  const handA = HANDS.includes(d.voiceA), handB = HANDS.includes(d.voiceB);
  for (let bar = 0; bar < bars; bar++) {
    const playA = mode !== "noA" && !(mode === "swap" && bar >= 2), playB = mode !== "noB";
    const seg = { H: "", S: "", K: "", T1: "", T4: "", Stickings: "" };
    for (let i = 0; i < L.n; i++) {
      const p = i % cyc, inA = posA.has(p), inB = posB.has(p);
      for (const k of Object.keys(seg)) {
        if (k === "Stickings") continue;
        seg[k] += (k === lineA && inA && playA) ? chA : (k === lineB && inB && playB) ? chB : "-";
      }
      // sticking: the hands' part of the pattern (both hands on the shared note: B = both)
      const sa = inA && handA, sb = inB && handB;
      seg.Stickings += sa && sb ? "B" : sa ? "R" : sb ? (handA ? "L" : "R") : "-";
    }
    for (const k of Object.keys(seg)) lines[k].push(seg[k]);
  }
  let q = "TimeSig=" + L.timeSig + "&Div=" + L.div + "&Tempo=" + d.bpm + "&Measures=" + bars +
    "&Title=" + encodeURIComponent("Polyritme " + d.a + ":" + d.b);
  // H, S and K always (empty = rests): a missing line makes Drumsheet fill in its default beat (snare on 2 and 4 …)
  for (const k of ["H", "S", "K", "T1", "T4"]) if (k.length === 1 || lines[k].some(s => /[^-]/.test(s))) q += "&" + k + "=|" + lines[k].join("|") + "|";
  if (d.sticking && lines.Stickings.some(s => /[^-]/.test(s))) q += "&Stickings=|" + lines.Stickings.join("|") + "|";
  return q;
}

export { HANDS, MODES, PRESETS, VOICES, defaults, polyLayout, polyProblem, polyQuery, voice };
