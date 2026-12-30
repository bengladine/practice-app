import { ownOn } from "../core/backing.js";
import { el } from "../core/dom.js";
import { STRINGS } from "../cello/data.js";
import { bowed, loadCello } from "../cello/sound.js";
import { playSheet, sheet, sheetSwitches } from "../piano/abc.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: strijken (cello bowing on open strings) =================
// No left hand: all attention to the bow. Long bows (whole notes) to fast eighths, string crossings, and two or four
// notes in one bow (legato). ⊓ = down-bow (pull), V = up-bow (push), as on the staff. ▶ plays it with a click.
// Item fields: pattern (PATTERNS), strings ("alle" or one string 0–3).
const OPEN_ABC = ["C,,", "G,,", "D,", "A,"], OPEN_MIDI = [36, 43, 50, 57];
// [id, label, eighths per note, crossing?, notes per bow]
const PATTERNS = [
  ["heel", "Lange streken: hele noten", 8, false, 1],
  ["half", "Halve noten", 4, false, 1],
  ["kwart", "Kwartnoten", 2, false, 1],
  ["achtst", "Achtsten (korte streken)", 1, false, 1],
  ["wissel", "Snarenwissel in achtsten", 1, true, 1],
  ["legato2", "Twee noten per streek (snarenwissel)", 1, true, 2],
  ["legato4", "Vier noten per streek (snarenwissel)", 1, true, 4]
];
const defaults = s => ({ pattern: PATTERNS.some(p => p[0] === s.pattern) ? s.pattern : "heel", strings: s.strings === "alle" || [0, 1, 2, 3].includes(+s.strings) ? (s.strings === "alle" ? "alle" : +s.strings) : "alle" });
const patOf = id => PATTERNS.find(p => p[0] === id);

// the exercise as a list of { s (string), d (eighths), bowStart, slurStart, slurEnd }, 2 bars per string or string pair
function build(d) {
  const [, , len, cross, perBow] = patOf(d.pattern);
  const strs = d.strings === "alle" ? [0, 1, 2, 3] : [d.strings];
  const groups = cross ? (strs.length > 1 ? strs.slice(0, -1).map(s => [s, s + 1]) : [[Math.min(strs[0], 2), Math.min(strs[0], 2) + 1]]) : strs.map(s => [s]);
  const out = [];
  groups.forEach(g => { for (let i = 0; i < 16 / len; i++) out.push({ s: g[i % g.length], d: len }); });
  out.forEach((n, i) => { n.bowStart = i % perBow === 0; n.slurStart = perBow > 1 && i % perBow === 0; n.slurEnd = perBow > 1 && i % perBow === perBow - 1; n.down = Math.floor(i / perBow) % 2 === 0; });
  return out;
}
function abcOf(d) {
  const notes = build(d), bars = [];
  let bar = [], filled = 0;
  notes.forEach(n => {
    bar.push((n.slurStart ? "(" : "") + (n.bowStart ? (n.down ? "!downbow!" : "!upbow!") : "") + OPEN_ABC[n.s] + (n.d === 1 ? "" : n.d) + (n.slurEnd ? ")" : ""));
    filled += n.d;
    if (filled >= 8) { bars.push(bar.join(n.d === 1 ? "" : " ")); bar = []; filled = 0; }
  });
  return ["X:1", "M:4/4", "L:1/8", "K:C clef=bass", bars.join(" | ") + " |]"].join("\n");
}
const title = s => { const d = defaults(s); return patOf(d.pattern)[1] + " · " + (d.strings === "alle" ? "alle snaren" : STRINGS[d.strings] + "-snaar"); };

const bowingModule = {
  id: "bowing", kind: "strijken", instrument: "cello",
  addLabel: "🎻 Strijken (open snaren)", formName: "strijken", emptyMessage: "Kies een oefening",
  icon: "🎻", kicker: () => "Strijken · cello", title,
  defaultTempos: () => [60, 72, 88],
  listen: true,
  practice(item) {
    loadCello();
    const d = defaults(item), box = sheet(abcOf(d)), sw = sheetSwitches("bowLoop", true);
    const list = build(d);
    let t = 0;
    const notes = list.map(n => { const x = { t: t / 2, d: n.d / 2, midi: OPEN_MIDI[n.s] }; t += n.d; return x; });
    const cards = [el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, patOf(d.pattern)[1]), box, sw.row,
      el("p", { class: "hint" }, "⊓ = afstreek (trekken), V = opstreek (duwen). Gebruik de hele stok: evenveel stok per tel. " +
        "Hou het strijkpunt tussen de kam en de toets, de stok recht en de klank gelijk van begin tot eind." +
        (patOf(d.pattern)[3] ? " Bij een snarenwissel beweegt vooral je arm, niet je pols." : "")))];
    const play = (tempo, btn) => {
      playSheet({ notes, bpm: tempo, beats: 4, note: (tm, m, v, dur) => ownOn() && bowed(tm, m, v * .9, dur), tick: sw.tick(), loop: sw.loop(),
        onBar: n => box.bar(n), onStop: () => { btn.classList.remove("on"); box.bar(null); } });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "▶", hint: "▶ = speelt mee op dat tempo, na één maat aftellen", own: true, clickOn: sw.tick() };
  },
  preview: item => sheet(abcOf(defaults(item))),
  form(s, preview) {
    const d0 = defaults(s);
    const pattern = sel(PATTERNS.map(p => [p[0], p[1]]), d0.pattern);
    const strings = sel([["alle", "Alle snaren (C G D A)"]].concat(STRINGS.map((n, i) => [String(i), n + "-snaar"])), String(d0.strings));
    const cur = () => ({ pattern: pattern.value, strings: strings.value === "alle" ? "alle" : +strings.value });
    const draw = () => { preview.textContent = ""; preview.append(sheet(abcOf(cur()))); };
    pattern.onchange = strings.onchange = draw; draw();
    return { content: [field("Oefening", pattern), field("Snaren", strings), preview,
      el("p", { class: "hint" }, "Begin met lange streken op één snaar. Klinkt dat gelijk, ga dan naar kortere noten en snarenwissels.")], read: cur };
  }
};

export { bowingModule };
