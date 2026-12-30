import { ownOn } from "../core/backing.js";
import { note as noteText } from "../core/i18n.js";
import { el } from "../core/dom.js";
import { click, startSeq } from "../guitar/sound.js";
import { ROOTS, SCALES, noteName, pcOf } from "../guitar/theory.js";
import { keyboard, rangeFor } from "../piano/keyboard.js";
import { keysSound } from "../piano/sound.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: pianoladder (piano scales) =================
// A scale on the keyboard (root red), 1 or 2 octaves, right hand, left hand or both (an octave apart). ▶ on the
// ladder plays it up and down in eighths with the keys lighting up. Item fields: root, type (SCALES), octaves, hands, bpm.
const HANDS = [["r", "Rechterhand"], ["l", "Linkerhand"], ["beide", "Beide handen"]];
// Standard fingerings, one octave going up (right hand, left hand), only for the scales where every method agrees:
// the white-key majors and the minors on A, E and D. Other scales show no fingering (the teacher can note one).
// The note line shows no numbers: a pianist reads 1–5 as fingers, not as scale degrees.
const C_SHAPE = ["1 2 3 1 2 3 4 5", "5 4 3 2 1 3 2 1"];
const FINGERS = {
  majeur: { C: C_SHAPE, G: C_SHAPE, D: C_SHAPE, A: C_SHAPE, E: C_SHAPE, B: ["1 2 3 1 2 3 4 5", "4 3 2 1 4 3 2 1"], F: ["1 2 3 4 1 2 3 4", "5 4 3 2 1 3 2 1"] },
  mineur: { A: C_SHAPE, E: C_SHAPE, D: C_SHAPE },
  harmmin: { A: C_SHAPE, E: C_SHAPE, D: C_SHAPE }
};
const fingering = d => d.octaves === 1 && (FINGERS[d.type] || {})[d.root] || null;
const defaults = s => ({ root: ROOTS.includes(s.root) ? s.root : "C", type: SCALES[s.type] ? s.type : "majeur",
  octaves: +s.octaves === 2 ? 2 : 1, hands: HANDS.some(h => h[0] === s.hands) ? s.hands : "r", bpm: +s.bpm || 80 });

// the notes going up (MIDI), right hand from the root around middle C, left hand an octave lower
function scaleMidis(d, hand) {
  const pc = pcOf(d.root), start = (pc > 6 ? 48 : 60) + pc - (hand === "l" ? 12 : 0);
  const iv = SCALES[d.type].iv.concat(SCALES[d.type].blue != null ? [SCALES[d.type].blue] : []).sort((a, b) => a - b);
  const out = [];
  for (let o = 0; o < d.octaves; o++) iv.forEach(x => out.push(start + 12 * o + x));
  out.push(start + 12 * d.octaves);
  return out;
}

const pianoScaleModule = {
  id: "pianoScale", kind: "pianoladder", instrument: "piano", instruments: ["piano", "organ"],
  addLabel: "🎼 Toonladder", formName: "toonladder (piano)", emptyMessage: "Kies een toonladder",
  icon: "🎼", kicker: s => "Toonladder · " + INSTRUMENTS[instrumentOf(Object.assign({ kind: "pianoladder" }, s))].name.toLowerCase(),
  title: s => { const d = defaults(s); return d.root + " " + SCALES[d.type].name + " · " + (d.octaves === 2 ? "2 octaven" : "1 octaaf") + " · " + HANDS.find(h => h[0] === d.hands)[1].toLowerCase(); },
  defaultTempos: s => { const b = +s.bpm || 80; return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])]; },
  listen: true,
  practice(item) {
    const { note: piano, chord: pianoChord } = keysSound(instrumentOf(item));
    const d = defaults(item);
    const hands = d.hands === "beide" ? ["l", "r"] : [d.hands];
    const lines = hands.map(h => scaleMidis(d, h));
    const all = lines.flat(), [lo, hi] = rangeFor(all);
    const marks = {};
    all.forEach(m => { marks[m] = { cls: (m - lines[0][0]) % 12 === 0 ? "root" : "in", label: noteName(d.root, d.type, m) }; });
    const kb = keyboard(lo, hi, marks);
    const iv = SCALES[d.type].iv.concat(SCALES[d.type].blue != null ? [SCALES[d.type].blue] : []).sort((a, b) => a - b);
    const cards = [el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, "Klavier"),
      el("div", { class: "kb-wrap" }, kb.svg),
      el("p", { class: "hint", style: "margin-top:8px" }, "Noten: " + iv.map(x => noteText(noteName(d.root, d.type, pcOf(d.root) + x))).join(" · ") +
        ". Rood = grondtoon."),
      ...(fingering(d) ? hands.slice().reverse().map(h => el("p", { class: "hint", style: "margin-top:0" },
        (h === "r" ? "Vingerzetting rechterhand: " : "Vingerzetting linkerhand: ") + fingering(d)[h === "r" ? 0 : 1])) : []),
      d.hands === "beide" ? el("p", { class: "hint", style: "margin-top:0" }, "Beide handen spelen dezelfde noten, een octaaf uit elkaar.") : null)];
    // up and down: the top note once
    const seqs = lines.map(l => l.concat(l.slice(1, -1).reverse()));
    const play = (t, btn) => {
      startSeq(t, 2, (i, time, later) => {
        const ns = seqs.map(sq => sq[i % sq.length]);
        if (ownOn()) ns.forEach(m => piano(time, m, .4, 60 / t * .5));
        if (i % 2 === 0) click(time, i % 8 === 0);
        later(time, () => kb.light(ns));
      }, () => { btn.classList.remove("on"); kb.light(null); });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "🎹", hint: "🎹 = op en neer in achtsten, met tik op de tel", own: true };
  },
  preview: item => { const d = defaults(item), ms = scaleMidis(d, "r"), [lo, hi] = rangeFor(ms), marks = {};
    ms.forEach(m => { marks[m] = { cls: (m - ms[0]) % 12 === 0 ? "root" : "in", label: noteName(d.root, d.type, m) }; });
    return el("div", { class: "kb-wrap" }, keyboard(lo, hi, marks).svg); },
  form(s, preview) {
    const d0 = defaults(s);
    const root = sel(ROOTS.map(r => [r, noteText(r)]), d0.root), type = sel(Object.entries(SCALES).map(([k, v]) => [k, v.name]), d0.type);
    const octaves = sel([["1", "1 octaaf"], ["2", "2 octaven"]], String(d0.octaves)), hands = sel(HANDS, d0.hands);
    const bpm = el("input", { type: "number", min: 30, max: 300, value: d0.bpm });
    const cur = () => ({ root: root.value, type: type.value, octaves: +octaves.value, hands: hands.value, bpm: Math.max(30, Math.min(300, Math.round(+bpm.value) || 80)) });
    const draw = () => { preview.textContent = ""; preview.append(pianoScaleModule.preview(cur())); };
    root.onchange = type.onchange = octaves.onchange = hands.onchange = draw;
    draw();
    return { content: [el("div", { class: "grid2" }, field("Grondtoon", root), field("Toonladder", type)),
      el("div", { class: "grid2" }, field("Bereik", octaves), field("Handen", hands)),
      field("Doeltempo (bpm)", bpm, "De tempo-trap wordt 60% → 80% → 100% van dit tempo."), preview], read: cur };
  }
};

export { pianoScaleModule, scaleMidis };
