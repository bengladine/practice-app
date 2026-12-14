import { audio } from "../core/metronome.js";
import { el, put } from "../core/dom.js";
import { instrumentOf } from "../core/instruments.js";
import { chordOf } from "../guitar/chords.js";
import { chordCell } from "../guitar/neck.js";
import { click, ensureAudio, master, pluck, startSeq } from "../guitar/sound.js";
import { OPEN } from "../guitar/theory.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";
import { shapeOf } from "./uke-chords.js";

// ================= module: strumpatroon (strumming patterns, guitar and ukulele) =================
// A pattern is a row of slots, one per eighth (or sixteenth): D = down, U = up, x = a muted "chuck", - = the hand
// keeps moving but misses the strings (that's what keeps the time). One chord, or a few, one bar each. ▶ strums it
// with the arrow lighting up. Item fields: pattern (PATTERNS), chords (names), instrument.
// [id, name, slots, level, swing]
const PATTERNS = [
  ["vier", "Vier keer omlaag", "D-D-D-D-", "Beginner"],
  ["acht", "Alle achtsten", "DUDUDUDU", "Beginner"],
  ["folk", "Folk (D – DU – D – DU)", "D-DUD-DU", "Beginner"],
  ["eiland", "Pop / eiland (D – DU – UDU)", "D-DU-UDU", "Beginner"],
  ["chuck", "Met chuck op 2 en 4", "D-xUD-xU", "Gevorderd"],
  ["offbeat", "Offbeat (reggae, ska)", "-U-U-U-U", "Gevorderd"],
  ["shuffle", "Shuffle (swing)", "D-DU-UDU", "Gevorderd", true],
  ["funk", "Funk in zestienden", "D-DUx-DUD-DUx-DU", "Gevorderd"]
];
const COMMON = { guitar: ["G", "C", "D", "Em", "Am", "E", "A", "Dm", "F"], ukulele: ["C", "G", "Am", "F", "D", "Em", "G7", "A"] };
const isUke = s => instrumentOf(Object.assign({ kind: "strumpatroon" }, s)) === "ukulele";
const defaults = s => ({ pattern: PATTERNS.some(p => p[0] === s.pattern) ? s.pattern : "eiland", chords: (s.chords && s.chords.length ? s.chords : isUke(s) ? ["C", "Am", "F", "G"] : ["G", "C", "D", "Em"]).slice(0, 8) });
const patOf = id => PATTERNS.find(p => p[0] === id);
// the chord as { name, frets, open } for this instrument
const shape = (name, uke) => uke ? shapeOf(name, "uke") : Object.assign(chordOf(name) || {}, { open: OPEN });

// a strum: down = low → high string, up = high → low, softer; a chuck = a short muted scratch
function strumDir(c, t, down, vol, dur) {
  const order = c.frets.map((f, s) => s).filter(s => c.frets[s] !== "x");
  (down ? order : order.slice().reverse()).forEach((s, k) => pluck(t + k * .012, c.open[s] + c.frets[s], vol, dur, c.open === OPEN ? "guitar" : null));
}
function chuck(t) {
  const n = Math.floor(audio.sampleRate * .05), b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
  src.buffer = b; f.type = "bandpass"; f.frequency.value = 1800; f.Q.value = .8; g.gain.value = .5;
  src.connect(f).connect(g).connect(master || audio.destination); src.start(t);
}
// the arrows of one bar: ↓ ↑ × ·, the counting under it (1 & 2 & … or 1 e & a …)
function barView(slots, chord) {
  const per = slots.length / 4, count = per === 2 ? ["", "&"] : ["", "e", "&", "a"];
  return el("div", { class: "strum-bar" }, el("div", { class: "strum-chord", "data-notr": "" }, chord || ""),
    el("div", { class: "strum-row" + (per === 4 ? " sixteen" : "") }, [...slots].map((x, i) => el("span", { class: "strum-slot" + (i % per === 0 ? " beat" : "") + (x === "-" ? " miss" : ""), "data-i": i },
      el("b", null, x === "D" ? "↓" : x === "U" ? "↑" : x === "x" ? "×" : "·"),
      el("small", null, i % per === 0 ? String(i / per + 1) : count[i % per])))));
}

const strumModule = {
  id: "strum", kind: "strumpatroon", instrument: "guitar", instruments: ["guitar", "ukulele"], byInstrument: true,
  addLabel: "↕ Strumpatroon", formName: "strumpatroon", emptyMessage: "Kies een patroon en minstens één akkoord",
  icon: "↕", kicker: s => "Strummen · " + (isUke(s || {}) ? "ukulele" : "gitaar"),
  title: s => { const d = defaults(s); return patOf(d.pattern)[1].replace(/\s*\(.*\)$/, "") + " · " + d.chords.join(" – "); },
  defaultTempos: () => [60, 75, 90],
  practice(item) {
    const d = defaults(item), uke = isUke(item), [, name, slots, , swing] = patOf(d.pattern);
    const chords = d.chords.map(n => shape(n, uke)).filter(c => c && c.frets);
    const per = slots.length / 4;
    const bars = el("div", { class: "strum-bars" }, chords.map(c => barView(slots, c.name)));
    const grid = el("div", { class: "chords" }, chords.map(c => chordCell(c)));
    let lit = null;
    const light = (b, i) => { if (lit) lit.classList.remove("now"); lit = b < 0 ? null : bars.children[b] && bars.children[b].querySelector('[data-i="' + i + '"]'); if (lit) lit.classList.add("now"); };
    const play = (t, btn) => {
      startSeq(t, per, (i, time, later) => {
        const slot = i % slots.length, bar = Math.floor(i / slots.length) % chords.length, x = slots[slot];
        // shuffle: the "&" comes late, at 2/3 of the beat
        const at = time + (swing && slot % 2 ? 60 / t / 6 : 0), len = 60 / t / per * 1.8;
        if (slot % per === 0) click(time, slot === 0);
        if (x === "D") strumDir(chords[bar], at, true, slot % per === 0 ? .32 : .26, len);
        if (x === "U") strumDir(chords[bar], at, false, .2, len);
        if (x === "x") chuck(at);
        later(at, () => light(bar, slot));
      }, () => { btn.classList.remove("on"); light(-1); });
      btn.classList.add("on");
    };
    if (!chords.length) return { cards: [el("p", { class: "error" }, "Geen akkoorden gevonden. Tik op ✏️ om iets anders te kiezen.")], after: [], play: () => {}, playLabel: "▶", hint: "" };
    const cards = [el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, name), bars,
      el("p", { class: "hint" }, "↓ = omlaag, ↑ = omhoog, × = chuck (demp de snaren met je handpalm), · = je hand gaat mee maar raakt de snaren niet. " +
        "Hou je hand altijd in beweging: omlaag op de tel, omhoog op de ‘&’. Eén akkoord per maat." + (swing ? " Shuffle: de ‘&’ komt wat later, zoals in een blues." : ""))),
      el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, "Akkoorden"), grid)];
    return { cards, play, playLabel: "▶", hint: "▶ = speelt het patroon mee, met een tik op elke tel" };
  },
  preview: item => { const d = defaults(item); return el("div", { class: "strum-bars small" }, barView(patOf(d.pattern)[2], d.chords[0])); },
  form(s, preview, ins) {
    const uke = ins === "ukulele", d0 = defaults(Object.assign({}, s, { instrument: ins }));
    let chosen = d0.chords.slice();
    const pattern = el("select");
    ["Beginner", "Gevorderd"].forEach(g => pattern.append(put(el("optgroup", { label: g }), PATTERNS.filter(p => p[3] === g).map(p => el("option", { value: p[0], selected: p[0] === d0.pattern }, p[1])))));
    const chips = el("div", { class: "chips", style: "margin:4px 0 8px" });
    const all = uke ? COMMON.ukulele : COMMON.guitar;
    const cur = () => ({ pattern: pattern.value, chords: chosen.slice() });
    const draw = () => {
      chips.textContent = "";
      [...new Set(all.concat(chosen))].forEach(n => chips.append(el("button", { type: "button", class: "small" + (chosen.includes(n) ? " on" : ""),
        onclick: () => { chosen = chosen.includes(n) ? chosen.filter(x => x !== n) : chosen.concat(n).slice(0, 8); draw(); } }, n)));
      preview.textContent = ""; preview.append(el("div", { class: "strum-bars small" }, barView(patOf(pattern.value)[2], chosen[0])));
    };
    pattern.onchange = draw; draw();
    return { content: [field("Patroon", pattern), el("p", { class: "label", style: "margin:8px 0 0" }, "Akkoorden (één per maat, in deze volgorde)"), chips, preview,
      el("p", { class: "hint" }, "Begin met één akkoord en vier keer omlaag. Loopt dat, kies dan een patroon met ↑ en wissel van akkoord.")],
      read: () => { const d = cur(); return d.chords.length ? d : null; } };
  }
};

export { strumModule };
