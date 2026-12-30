import { el } from "../core/dom.js";
import { secState, temposOf } from "../core/state.js";
import { field } from "../screens/forms.js";
import { drumsheetLink, grooveFrame, grooveTempo } from "./groove.js";
import { sel } from "./index.js";
import { LEVELS, VOICINGS, defaults, randomBars, readingQuery } from "./reading-data.js";

// ================= module: lezen (drums, reading trainer, written and played in Drumsheet) =================
// Random bars at a level (quarters → eighths → sixteenths → triplets), on the snare, snare + bass drum, or snare over
// hi-hat eighths. 🎲 makes new bars; read them first, then press ▶ to check. Item fields: level, voicing, bars (1/2/4),
// bpm. The bars themselves aren't saved: every visit is new reading. The maths is in reading-data.js.
const label = (list, id) => list.find(x => x[0] === id)[1];

const readingModule = {
  id: "reading", kind: "lezen", instrument: "drums",
  addLabel: "📖 Lezen", formName: "lezen", emptyMessage: "Kies een niveau",
  icon: "📖", kicker: () => "Lezen · drums",
  title: s => { const d = defaults(s); return label(LEVELS, d.level) + " · " + label(VOICINGS, d.voicing); },   // "Lezen" is in the kicker
  defaultTempos: s => { const b = +s.bpm || 70; return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])]; },
  practice(item, sec) {
    const d = defaults(item), tempos = temposOf(item, sec.key);
    let bars = randomBars(d), q = readingQuery(d, bars), count = 1;
    const now = el("p", { class: "hint groove-now", style: "margin:0 0 8px" });
    const head = el("p", { class: "hint", style: "margin:0 0 8px" });
    const box = el("div"), link = el("div");
    const show = t => {
      grooveTempo[item.id] = t;
      now.dataset.text = now.textContent = "Tempo " + t + " bpm · lees eerst, speel dan mee met ▶.";
      head.textContent = "Reeks " + count;
      box.textContent = ""; box.append(grooveFrame(q, t, item.title));
      link.textContent = ""; link.append(drumsheetLink(q, t));
    };
    const fresh = () => { bars = randomBars(d); q = readingQuery(d, bars); count++; show(grooveTempo[item.id] || tempos[0]); };
    show(grooveTempo[item.id] || tempos[0]);
    const cards = [
      el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, label(LEVELS, d.level)), head,
        el("div", { class: "row", style: "margin:0 0 10px" }, el("button", { class: "primary", onclick: fresh }, "🎲 Nieuwe maten")),
        el("p", { class: "hint", style: "margin:-4px 0 8px" }, "Lees de maten eerst: tel hardop (" + (d.level >= "5" ? "1 trip let" : "1 e & a") +
          "), speel ze, en druk dan pas op ▶ om te horen of het klopte."),
        now, box, link)
    ];
    const play = (t, btn) => {
      show(t);
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    return { cards, play, playLabel: "", hint: "Kies een tempo en speel met ▶ in de notatie", tempoOnly: true, current: () => grooveTempo[item.id], groove: () => q };
  },
  preview: item => grooveFrame(readingQuery(item, randomBars(item)), defaults(item).bpm, "Voorbeeld"),
  form(s, preview) {
    const d0 = defaults(s);
    const lvl = sel(LEVELS.map(l => [l[0], l[1]]), d0.level), voicing = sel(VOICINGS, d0.voicing);
    const bars = sel([["1", "1 maat"], ["2", "2 maten"], ["4", "4 maten"]], String(d0.bars));
    const bpm = el("input", { type: "number", min: 30, max: 300, value: d0.bpm });
    const cur = () => ({ level: lvl.value, voicing: voicing.value, bars: +bars.value, bpm: Math.max(30, Math.min(300, Math.round(+bpm.value) || 70)) });
    const draw = () => { const d = cur(); preview.textContent = ""; preview.append(grooveFrame(readingQuery(d, randomBars(d)), d.bpm, "Voorbeeld")); };
    lvl.onchange = voicing.onchange = bars.onchange = bpm.onchange = draw;
    draw();
    const content = [field("Niveau", lvl, "Elke keer andere maten op dit niveau. Op het oefenscherm maak je met 🎲 nieuwe."),
      field("Op", voicing), field("Lengte", bars),
      field("Doeltempo (bpm)", bpm, "De tempo-trap wordt 60% → 80% → 100% van dit tempo."), preview];
    return { content, read: cur };
  },
  onEdit(old, data) {
    if (old.bpm !== data.bpm) data.sections = { main: Object.assign({}, secState(old, "main"), { tempos: null, ticks: [] }) };
  }
};

export { readingModule };
