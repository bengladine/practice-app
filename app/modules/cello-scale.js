import { ownOn } from "../core/backing.js";
import { note as noteText } from "../core/i18n.js";
import { el } from "../core/dom.js";
import { abcKey, abcNote, keySig, placeOf, scaleRange, spell, STRINGS } from "../cello/data.js";
import { bowed, loadCello } from "../cello/sound.js";
import { ROOTS, SCALES } from "../guitar/theory.js";
import { playSheet, sheet, sheetSwitches } from "../piano/abc.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: celloladder (cello scales on the staff) =================
// A scale in bass clef, up and down, one note per beat, with the finger above each note (0 = open string) and the
// string under the first note played on it. First position, with the 1st finger stretched back (b) or the 4th forward
// (x) where needed, and the 4th position on the A string for the top of two octaves. ▶ plays it (a bowed sound) with
// the bar lighting up. Item fields: root, type, octaves (1 / 2; 2 only where it fits below G4).
const TYPES = ["majeur", "mineur", "harmmin", "pentmaj", "pentmin"];
const defaults = s => ({ root: ROOTS.includes(s.root) ? s.root : "C", type: TYPES.includes(s.type) ? s.type : "majeur", octaves: +s.octaves === 2 ? 2 : 1 });
const minorOf = t => !!SCALES[t].minor;
// the scale as notes + the abc to draw it
function build(d) {
  const { start, octaves } = scaleRange(d.root, d.octaves);
  const up = spell(d.root, d.type, octaves, start), seq = up.concat(up.slice(0, -1).reverse());
  const sig = keySig(d.root, minorOf(d.type));
  let lastString = null;
  const marks = seq.map((n, i) => {
    const p = placeOf(n.midi);
    if (!p) return abcNote(n, sig);
    const fing = "!" + p.finger + "!", str = p.s !== lastString ? '"_' + noteText(STRINGS[p.s]) + (p.pos === "4" ? " · 4e pos." : "") + '"' : "";
    lastString = p.s;
    return str + fing + abcNote(n, sig);
  });
  // 4 quarter notes a bar; the last note held to the end of its bar
  const bars = [];
  for (let i = 0; i < marks.length; i += 4) bars.push(marks.slice(i, i + 4));
  const lastBar = bars[bars.length - 1], rest = 4 - lastBar.length;
  if (rest > 0) lastBar[lastBar.length - 1] += String(rest + 1);
  const abc = ["X:1", "M:4/4", "L:1/4", "K:" + abcKey(d.root, minorOf(d.type)) + " clef=bass", bars.map(b => b.join(" ")).join(" | ") + " |]"].join("\n");
  const notes = seq.map((n, i) => ({ t: i, d: i === seq.length - 1 ? rest + 1 : 1, midi: n.midi }));
  return { abc, notes, octaves, beats: 4 };
}
const name = d => d.root + " " + SCALES[d.type].name;

const celloScaleModule = {
  id: "celloScale", kind: "celloladder", instrument: "cello",
  addLabel: "🎼 Toonladder (cello)", formName: "toonladder (cello)", emptyMessage: "Kies een toonladder",
  icon: "🎼", kicker: () => "Toonladder · cello",
  title: s => { const d = defaults(s); return name(d) + " · " + build(d).octaves + " octa" + (build(d).octaves === 1 ? "af" : "ven"); },
  defaultTempos: () => [60, 72, 88],
  listen: true,
  practice(item) {
    loadCello();
    const d = defaults(item), b = build(d), box = sheet(b.abc), sw = sheetSwitches("celloLoop", false);
    const cards = [el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, name(d) + " · " + b.octaves + " octa" + (b.octaves === 1 ? "af" : "ven")), box, sw.row,
      el("p", { class: "hint" }, "Boven de noten: de vinger (0 = open snaar). Onder: de snaar." +
        (d.octaves === 2 && b.octaves === 1 ? " Twee octaven passen hier niet onder G4: dit is één octaaf." : "") +
        " Speel elke noot met een volle streek; luister of hij zuiver klinkt tegen de open snaren."))];
    const play = (t, btn) => {
      playSheet({ notes: b.notes, bpm: t, beats: 4, note: (tm, m, v, dur) => ownOn() && bowed(tm, m, v * .9, dur), tick: sw.tick(), loop: sw.loop(),
        onBar: n => box.bar(n), onStop: () => { btn.classList.remove("on"); box.bar(null); } });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "▶", hint: "▶ = de toonladder op dat tempo, na één maat aftellen", own: true, clickOn: sw.tick() };
  },
  preview: item => sheet(build(defaults(item)).abc),
  form(s, preview) {
    const d0 = defaults(s);
    const root = sel(ROOTS.map(r => [r, noteText(r)]), d0.root), type = sel(TYPES.map(t => [t, SCALES[t].name]), d0.type);
    const oct = sel([["1", "1 octaaf"], ["2", "2 octaven"]], String(d0.octaves));
    const cur = () => ({ root: root.value, type: type.value, octaves: +oct.value });
    const draw = () => { preview.textContent = ""; preview.append(sheet(build(cur()).abc)); };
    root.onchange = type.onchange = oct.onchange = draw; draw();
    return { content: [el("div", { class: "grid3" }, field("Grondtoon", root), field("Toonladder", type), field("Bereik", oct)), preview,
      el("p", { class: "hint" }, "Eerste positie, en voor het hoogste stuk van twee octaven de 4de positie op de A-snaar. C, D, G en F majeur passen het best.")], read: cur };
  }
};

export { celloScaleModule };
