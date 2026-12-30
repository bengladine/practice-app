import { ownOn } from "../core/backing.js";
import { audio, metro } from "../core/metronome.js";
import { el, put } from "../core/dom.js";
import { instrumentOf } from "../core/instruments.js";
import { CHORD_GROUPS, chordOf } from "../guitar/chords.js";
import { chordCell } from "../guitar/neck.js";
import { click, ensureAudio, master, pluck, startSeq, strumIns } from "../guitar/sound.js";
import { OPEN } from "../guitar/theory.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";
import { COMMON as UKE_CHORDS, shapeOf } from "./uke-chords.js";

// ================= module: strumpatroon (strumming patterns, guitar and ukulele) =================
// A pattern is a row of slots, one per eighth (or sixteenth): D = down, U = up, x = a muted "chuck", - = the hand
// keeps moving but misses the strings (that's what keeps the time). One chord, or a few, one bar each. ▶ strums it
// with the arrow lighting up. Item fields: pattern (PATTERNS, or "eigen": your own, in own + meter), chords (names),
// instrument.
// [id, name, slots, level, swing, meter (4/4 when left out)]
const PATTERNS = [
  ["vier", "Vier keer omlaag", "D-D-D-D-", "Beginner"],
  ["acht", "Alle achtsten", "DUDUDUDU", "Beginner"],
  ["folk", "Folk (D – DU – D – DU)", "D-DUD-DU", "Beginner"],
  ["eiland", "Pop / eiland (D – DU – UDU)", "D-DU-UDU", "Beginner"],
  ["chuck", "Met chuck op 2 en 4", "D-xUD-xU", "Gevorderd"],
  ["offbeat", "Offbeat (reggae, ska)", "-U-U-U-U", "Gevorderd"],
  ["shuffle", "Shuffle (swing)", "D-DU-UDU", "Gevorderd", true],
  ["funk", "Funk in zestienden", "D-DUx-DUD-DUx-DU", "Gevorderd", false, "4/4-16"],
  ["wals", "Wals: drie keer omlaag", "D-D-D-", "3/4 en 6/8", false, "3/4"],
  ["walsdu", "Wals (D – DU – DU)", "D-DUDU", "3/4 en 6/8", false, "3/4"],
  ["zes", "6/8: zes keer omlaag", "DDDDDD", "3/4 en 6/8", false, "6/8"],
  ["zesgroot", "6/8: op de grote tellen", "D--D-U", "3/4 en 6/8", false, "6/8"]
];
// a bar: [beats, slots per beat, name]. 6/8 has two big beats of three: the tempo counts those.
const METERS = { "4/4": [4, 2, "4/4, achtsten"], "4/4-16": [4, 4, "4/4, zestienden"], "3/4": [3, 2, "3/4, achtsten"], "6/8": [2, 3, "6/8"] };
const SLOTS = ["D", "U", "x", "-"];
const meterOf = m => METERS[m] ? m : "4/4";
const ownOk = (own, meter) => typeof own === "string" && own.length === METERS[meter][0] * METERS[meter][1] && [...own].every(x => SLOTS.includes(x)) && /[DUx]/.test(own);
const COMMON = { guitar: ["G", "C", "D", "Em", "Am", "E", "A", "Dm", "F"], ukulele: ["C", "G", "Am", "F", "D", "Em", "G7", "A"] };
const isUke = s => instrumentOf(Object.assign({ kind: "strumpatroon" }, s)) === "ukulele";
const defaults = s => ({ pattern: PATTERNS.some(p => p[0] === s.pattern) || (s.pattern === "eigen" && ownOk(s.own, meterOf(s.meter))) ? s.pattern : "eiland", chords: (s.chords && s.chords.length ? s.chords : isUke(s) ? ["C", "Am", "F", "G"] : ["G", "C", "D", "Em"]).slice(0, 8) });
// the pattern of an item: { name, slots, swing, beats, per, meter }
const patOf = s => {
  const p = defaults(s).pattern === "eigen" ? ["eigen", "Eigen patroon", s.own, "", false, meterOf(s.meter)] : PATTERNS.find(x => x[0] === defaults(s).pattern);
  const meter = p[5] || "4/4", [beats, per] = METERS[meter];
  return { name: p[1], slots: p[2], swing: p[4], beats, per, meter };
};
// the chord as { name, frets, open } for this instrument
const shape = (name, uke) => uke ? shapeOf(name, "uke") : Object.assign(chordOf(name) || {}, { open: OPEN });

// a strum: down = low → high string, up = high → low, softer; a chuck = a short muted scratch
function strumDir(c, t, down, vol, dur) {
  const order = c.frets.map((f, s) => s).filter(s => c.frets[s] !== "x");
  (down ? order : order.slice().reverse()).forEach((s, k) => pluck(t + k * .012, c.open[s] + c.frets[s], vol, dur, strumIns(c.open)));
}
function chuck(t) {
  const n = Math.floor(audio.sampleRate * .05), b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
  src.buffer = b; f.type = "bandpass"; f.frequency.value = 1800; f.Q.value = .8; g.gain.value = .5;
  src.connect(f).connect(g).connect(master || audio.destination); src.start(t);
}
// the arrows of one bar: ↓ ↑ × ·, the counting under it (1 & 2 & …, 1 e & a … or 1 2 3 4 5 6)
// onTap(i): the slots are buttons (making your own), in rows of at most 8 so they stay big enough to tap
function barView({ slots, per }, chord, onTap) {
  const n = slots.length, count = per === 2 ? ["", "&"] : ["", "e", "&", "a"], cols = onTap ? Math.min(8, n) : n;
  return el("div", { class: "strum-bar" + (onTap ? " strum-edit" : "") }, el("div", { class: "strum-chord", "data-notr": "" }, chord || ""),
    el("div", { class: "strum-row" + (cols === 16 ? " sixteen" : ""), style: "grid-template-columns:repeat(" + cols + ",1fr)" }, [...slots].map((x, i) =>
      el(onTap ? "button" : "span", Object.assign({ class: "strum-slot" + (i % per === 0 ? " beat" : "") + (x === "-" ? " miss" : ""), "data-i": i }, onTap ? { type: "button", onclick: () => onTap(i) } : {}),
        el("b", null, x === "D" ? "↓" : x === "U" ? "↑" : x === "x" ? "×" : "·"),
        el("small", null, per === 3 ? String(i + 1) : i % per === 0 ? String(i / per + 1) : count[i % per])))));
}

const strumModule = {
  id: "strum", kind: "strumpatroon", instrument: "guitar", instruments: ["guitar", "ukulele"], byInstrument: true,
  addLabel: "↕ Strumpatroon", formName: "strumpatroon", emptyMessage: "Kies een patroon en minstens één akkoord",
  icon: "↕", kicker: s => "Strummen · " + (isUke(s || {}) ? "ukulele" : "gitaar"),
  title: s => { const d = defaults(s); return patOf(s).name.replace(/\s*\(.*\)$/, "") + " · " + d.chords.join(" – "); },
  defaultTempos: () => [60, 75, 90],
  listen: true,
  practice(item) {
    const d = defaults(item), uke = isUke(item), pat = patOf(item), { name, slots, swing, beats, per } = pat;
    const chords = d.chords.map(n => shape(n, uke)).filter(c => c && c.frets);
    const bars = el("div", { class: "strum-bars" }, chords.map(c => barView(pat, c.name)));
    const grid = el("div", { class: "chords" }, chords.map(c => chordCell(c)));
    let lit = null;
    const light = (b, i) => { if (lit) lit.classList.remove("now"); lit = b < 0 ? null : bars.children[b] && bars.children[b].querySelector('[data-i="' + i + '"]'); if (lit) lit.classList.add("now"); };
    const play = (t, btn) => {
      startSeq(t, per, (i, time, later) => {
        const slot = i % slots.length, bar = Math.floor(i / slots.length) % chords.length, x = slots[slot];
        // shuffle: the "&" comes late, at 2/3 of the beat
        const at = time + (swing && slot % 2 ? 60 / t / 6 : 0), len = 60 / t / per * 1.8;
        if (slot % per === 0) click(time, slot === 0);
        if (!ownOn()) { later(at, () => light(bar, slot)); return; }
        if (x === "D") strumDir(chords[bar], at, true, slot % per === 0 ? .32 : .26, len);
        if (x === "U") strumDir(chords[bar], at, false, .2, len);
        if (x === "x") chuck(at);
        later(at, () => light(bar, slot));
      }, () => { btn.classList.remove("on"); light(-1); });
      if (metro && metro.visual) metro.visual.bar = beats;
      btn.classList.add("on");
    };
    if (!chords.length) return { cards: [el("p", { class: "error" }, "Geen akkoorden gevonden. Tik op ✏️ om iets anders te kiezen.")], after: [], play: () => {}, playLabel: "▶", hint: "" };
    const cards = [el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, name), bars,
      per === 3 ? el("p", { class: "hint" }, "↓ = omlaag, ↑ = omhoog, · = niet aanslaan. In 6/8 voel je twee grote tellen: op 1 en op 4. Het tempo telt die grote tellen. Eén akkoord per maat.") :
      el("p", { class: "hint" }, "↓ = omlaag, ↑ = omhoog, × = chuck (demp de snaren met je handpalm), · = je hand gaat mee maar raakt de snaren niet. " +
        "Hou je hand altijd in beweging: omlaag op de tel, omhoog op de ‘&’. Eén akkoord per maat." + (swing ? " Shuffle: de ‘&’ komt wat later, zoals in een blues." : ""))),
      el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, "Akkoorden"), grid)];
    return { cards, play, playLabel: "▶", hint: "▶ = speelt het patroon mee, met een tik op elke tel", own: true, meter: { bar: beats, triplets: per === 3 ? "all" : !!swing } };
  },
  preview: item => { const d = defaults(item); return el("div", { class: "strum-bars small" }, barView(patOf(item), d.chords.join(" – "))); },
  form(s, preview, ins) {
    const uke = ins === "ukulele", d0 = defaults(Object.assign({}, s, { instrument: ins }));
    let chosen = d0.chords.slice(), own = d0.pattern === "eigen" ? s.own : null;
    const pattern = el("select");
    ["Beginner", "Gevorderd", "3/4 en 6/8"].forEach(g => pattern.append(put(el("optgroup", { label: g }), PATTERNS.filter(p => p[3] === g).map(p => el("option", { value: p[0], selected: p[0] === d0.pattern }, p[1])))));
    pattern.append(el("option", { value: "eigen", selected: d0.pattern === "eigen" }, "Eigen patroon…"));
    const meter = sel(Object.entries(METERS).map(([k, v]) => [k, v[2]]), meterOf(s.meter));
    const ownBox = el("div", null, field("Maat", meter), el("p", { class: "hint", style: "margin-top:0" }, "Tik op een vakje om te wisselen: ↓ omlaag, ↑ omhoog, × chuck, · niet aanslaan."));
    let before = d0.pattern;      // your own starts from the pattern you were looking at
    const chips = el("div", { class: "chips", style: "margin:4px 0 8px" });
    const all = uke ? COMMON.ukulele : COMMON.guitar;
    // every other chord the app knows, in one list
    const groups = uke ? [["Akkoorden", UKE_CHORDS]] : CHORD_GROUPS.map(([g, c]) => [g, Object.keys(c)]);
    const more = el("select", { "aria-label": "Nog een akkoord" });
    const cur = () => Object.assign({ pattern: pattern.value, chords: chosen.slice() }, pattern.value === "eigen" ? { own, meter: meter.value } : {});
    const draw = () => {
      chips.textContent = "";
      [...new Set(all.concat(chosen))].forEach(n => chips.append(el("button", { type: "button", class: "small" + (chosen.includes(n) ? " on" : ""),
        onclick: () => { chosen = chosen.includes(n) ? chosen.filter(x => x !== n) : chosen.concat(n).slice(0, 8); draw(); } }, n)));
      more.textContent = "";
      more.append(el("option", { value: "" }, "＋ Nog een akkoord…"));
      groups.forEach(([g, names]) => {
        const left = names.filter(n => !all.includes(n) && !chosen.includes(n));
        if (left.length) more.append(put(el("optgroup", { label: g }), left.map(n => el("option", { value: n }, n))));
      });
      const mine = pattern.value === "eigen";
      ownBox.style.display = mine ? "" : "none";
      preview.textContent = "";
      preview.append(el("div", { class: "strum-bars small" }, barView(mine ? { slots: own, per: METERS[meter.value][1] } : patOf(cur()), chosen.join(" – "),
        mine ? i => { own = own.slice(0, i) + SLOTS[(SLOTS.indexOf(own[i]) + 1) % SLOTS.length] + own.slice(i + 1); draw(); } : null)));
    };
    pattern.onchange = () => {
      if (pattern.value === "eigen") { const p = patOf({ pattern: before }); if (!own) { own = p.slots; meter.value = p.meter; } }
      else before = pattern.value;
      draw();
    };
    // another meter: start again with a down on every beat
    meter.onchange = () => { const [b, per] = METERS[meter.value]; own = Array.from({ length: b * per }, (_, i) => i % per ? "-" : "D").join(""); draw(); };
    more.onchange = () => { if (more.value) { if (chosen.length < 8) chosen.push(more.value); draw(); } };
    draw();
    return { content: [field("Patroon", pattern), ownBox, preview, el("div", { class: "field", style: "margin:8px 0 0" }, "Akkoorden (één per maat, in deze volgorde)"), chips, el("div", { class: "field" }, more),
      el("p", { class: "hint" }, "Begin met één akkoord en vier keer omlaag. Loopt dat, kies dan een patroon met ↑ en wissel van akkoord.")],
      read: () => { const d = cur(); return d.chords.length && (d.pattern !== "eigen" || ownOk(d.own, d.meter)) ? d : null; } };
  }
};

export { strumDir, strumModule };
