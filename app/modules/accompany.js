import { el } from "../core/dom.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { QUAL } from "../guitar/chords.js";
import { NOTES_F, NOTES_S, pcOf } from "../guitar/theory.js";
import { playSheet, sheet, sheetSwitches } from "../piano/abc.js";
import { prefs, savePrefs } from "../core/dom.js";
import { TUNES, readAbc, tuneAbc } from "../piano/sheet-data.js";
import { keysSound } from "../piano/sound.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: begeleiding (piano / organ: accompany a melody) =================
// A melody on the staff (public domain), with or without chord symbols. You play an accompaniment to it: the app
// plays the melody (▶), you add the chords. Without symbols you find the chords yourself; 👁 shows a suggested
// harmonisation. The app accompanies too unless you switch that off (prefs.accExample); 🔊 a click on every beat and 🔁
// repeat (on by default here) are switches per device. Item fields: tune, chords (show / hide).
const STYLES = "Begin met blokakkoorden op de eerste tel van elke maat. Dan: bas (grondtoon) op 1 en het akkoord op 2, 3 en 4 (bij een wals: op 2 en 3). Of gebroken: grondtoon, kwint, terts, kwint.";
const defaults = s => ({ tune: TUNES.some(t => t[0] === s.tune) ? s.tune : TUNES[0][0], chords: s.chords !== false, example: !!s.example });
const tuneOf = id => TUNES.find(t => t[0] === id);
// "in G: G, C, D": the three main chords of a major key
const primaries = key => { const names = /b/.test(key) || key === "F" ? NOTES_F : NOTES_S, p = pcOf(key); return "in " + key + ": " + [0, 5, 7].map(x => names[(p + x) % 12]).join(", "); };
// a chord symbol ("G7", "Am", "F") → MIDI notes for the left hand around C3
function chordNotes(name) {
  const m = name.match(/^([A-G][#b]?)(m(?!aj))?(maj7|7)?/);
  if (!m) return [];
  const q = m[3] === "maj7" ? "maj7" : m[3] === "7" ? (m[2] ? "m7" : "7") : m[2] ? "min" : "maj";
  const root = 48 + pcOf(m[1]);
  return QUAL[q].iv.map(x => root + x - (root + x > 60 ? 12 : 0)).sort((a, b) => a - b);
}

const accompanyModule = {
  id: "accompany", kind: "begeleiding", instrument: "piano", instruments: ["piano", "organ"],
  addLabel: "🎶 Begeleiden", formName: "begeleiden", emptyMessage: "Kies een melodie",
  icon: "🎶", kicker: s => "Begeleiden · " + INSTRUMENTS[instrumentOf(Object.assign({ kind: "begeleiding" }, s))].name.toLowerCase(),
  title: s => { const d = defaults(s); return "Begeleiden · " + tuneOf(d.tune)[1].replace(/\s*\(.*\)$/, "") + (d.chords ? "" : " · zonder akkoorden"); },
  defaultTempos: s => [60, 80, 100],
  listen: true,
  practice(item) {
    const d = defaults(item), tune = tuneOf(d.tune), { note, chord } = keysSound(instrumentOf(item));
    const parsed = readAbc(tune[2], tune[4]), beats = +tune[3][0];
    let show = d.chords, box = el("div");
    const draw = () => { box.textContent = ""; box.append(sheet(tuneAbc(tune, show))); reveal.textContent = show ? "🙈 Verberg de akkoorden" : "👁 Toon een harmonisatie"; };
    const reveal = el("button", { class: "small", onclick: () => { show = !show; draw(); } });
    // the example accompaniment: on unless you switched it off (per device): then you play the chords yourself
    const ex = el("input", { type: "checkbox", checked: prefs.accExample !== false, onchange: () => { prefs.accExample = ex.checked; savePrefs(); } });
    const sw = sheetSwitches("accLoop", true);
    draw();
    const cards = [el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, tune[1]), box,
      el("div", { class: "row", style: "margin-top:8px" }, reveal), el("label", { class: "check", style: "margin:8px 0 0" }, ex, "De app begeleidt mee (uit: jij speelt de akkoorden)"), sw.row,
      el("p", { class: "hint" }, d.chords ? "De app speelt de melodie (▶ hieronder), jij de akkoorden erbij. " + STYLES
        : "Zoek zelf de akkoorden: welke noten van de melodie vallen op de tel? Meestal passen I, IV en V (" + primaries(tune[4]) + "). Speel ze bij de melodie, en vergelijk daarna met 👁. " + STYLES))];
    const play = (t, btn) => {
      // the example: the chord symbols as a left hand (the chord on 1, held until the next one)
      const extra = !ex.checked ? [] : parsed.chords.map((c, i) => ({ t: c.t, d: (parsed.chords[i + 1] ? parsed.chords[i + 1].t : parsed.length) - c.t, midis: chordNotes(c.name) }));
      const sh = () => box.firstChild && box.firstChild.bar ? box.firstChild : null;
      playSheet({ notes: parsed.notes, extra, bpm: t, beats, bars: parsed.bars, note, chord, tick: sw.tick(), loop: sw.loop(), onBar: n => sh() && sh().bar(n),
        onStop: () => { btn.classList.remove("on"); sh() && sh().bar(null); } });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "▶", hint: "▶ = de melodie op dat tempo, na één maat aftellen", clickOn: sw.tick(), meter: { bar: beats } };
  },
  preview: item => el("p", { class: "hint", "data-notr": "" }, tuneOf(defaults(item).tune)[1]),
  form(s, preview) {
    const d0 = defaults(s);
    const tune = sel(TUNES.map(t => [t[0], t[1]]), d0.tune), chords = el("input", { type: "checkbox", checked: d0.chords });
    const cur = () => ({ tune: tune.value, chords: chords.checked, example: d0.example });
    const draw = () => { preview.textContent = ""; preview.append(sheet(tuneAbc(tuneOf(tune.value), chords.checked))); };
    tune.onchange = chords.onchange = draw; draw();
    return { content: [field("Melodie", tune), el("label", { class: "check", style: "margin:0 0 10px" }, chords, "Akkoordsymbolen tonen (zonder: zelf zoeken)"), preview], read: cur };
  }
};

export { accompanyModule, chordNotes };
