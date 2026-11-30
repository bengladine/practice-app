import { el } from "../core/dom.js";
import { secState, temposOf } from "../core/state.js";
import { field } from "../screens/forms.js";
import { drumsheetLink, grooveFrame, grooveTempo } from "./groove.js";
import { sel } from "./index.js";
import { MODES, PRESETS, VOICES, defaults, polyLayout, polyProblem, polyQuery, voice } from "./polyrhythm-data.js";

// ================= module: polyritme (drums, played and written in Drumsheet) =================
// a:b = a notes of layer A against b notes of layer B in the same span, each on its own drum voice, so you see and hear
// it on the kit. Item fields: a, b (2–9), voiceA, voiceB (ids from VOICES, on different lines), mode (both / noA / noB /
// swap: what Drumsheet plays; you play the rest), sticking (show R/L), bpm (target tempo of the beat: top of the ladder).
// The maths and the Drumsheet link are in polyrhythm-data.js (also used by the request agent).
const vName = id => voice(id)[1];
const pulseText = d => {
  const L = polyLayout(d.a, d.b);
  if (!L) return "";
  const p = L.pulseLayer === "b" ? "B (" + vName(d.voiceB) + ")" : "A (" + vName(d.voiceA) + ")";
  return p + " speelt op de tel, " + L.timeSig + (L.cycles > 1 ? ", " + L.cycles + "× per maat" : "") + ".";
};

const polyrhythmModule = {
  id: "polyrhythm", kind: "polyritme", instrument: "drums",
  addLabel: "🔀 Polyritme", formName: "polyritme", emptyMessage: "Kies een verhouding die Drumsheet kan schrijven, en twee geluiden op een andere lijn",
  icon: "🔀", kicker: () => "Polyritme · drums",
  title: d => { const x = defaults(d); return "Polyritme " + x.a + ":" + x.b + " · " + vName(x.voiceA) + " tegen " + vName(x.voiceB); },
  defaultTempos: s => { const b = +s.bpm || 80; return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])]; },
  practice(item, sec) {
    const d = defaults(item);
    if (polyProblem(d)) return { cards: [el("p", { class: "error" }, polyProblem(d))], play: () => {}, playLabel: "🔀", hint: "" };
    let mode = d.mode;
    const tempos = temposOf(item, sec.key);
    const now = el("p", { class: "hint groove-now", style: "margin:0 0 8px" });
    const box = el("div"), link = el("div");
    const show = t => {
      grooveTempo[item.id] = t;
      now.dataset.text = now.textContent = "Tempo " + t + " bpm · speel mee met ▶ in de notatie.";
      const q = polyQuery(item, mode);
      box.textContent = ""; box.append(grooveFrame(q, t, item.title));
      link.textContent = ""; link.append(drumsheetLink(q));
    };
    // what Drumsheet plays (the rest is yours); changing it doesn't change the item
    const seg = el("div", { class: "seg", style: "margin-bottom:10px;flex-wrap:wrap" });
    const drawSeg = () => {
      seg.textContent = "";
      MODES.forEach(([k, label]) => seg.append(el("button", { type: "button", class: k === mode ? "on" : "",
        onclick: () => { mode = k; drawSeg(); show(grooveTempo[item.id] || tempos[0]); } }, label.replace(/ \(.*\)$/, "").replace(/:.*$/, ""))));
    };
    drawSeg();
    show(grooveTempo[item.id] || tempos[0]);
    const cards = [
      el("section", { class: "card" }, el("p", { class: "label" }, "Polyritme " + d.a + ":" + d.b),
        el("p", { style: "margin:0 0 8px" }, "A: " + vName(d.voiceA) + ", " + d.a + "× · B: " + vName(d.voiceB) + ", " + d.b + "× in dezelfde tijd. " + pulseText(d)),
        seg,
        el("p", { class: "hint", style: "margin:-4px 0 8px" }, "Samen: luister en lees mee. Zonder A of B: Drumsheet laat die laag weg, jij speelt hem. " +
          "Wisselen: 2 maten samen, dan 2 maten zonder A. Zit je nog gelijk als hij terugkomt?"),
        now, box, link)
    ];
    const play = (t, btn) => {
      show(t);
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    return { cards, play, playLabel: "🔀", hint: "🔀 = polyritme op dat tempo (de tel)" };
  },
  preview: item => { const q = polyQuery(item, "both"); return q ? grooveFrame(q, defaults(item).bpm, "Voorbeeld") : el("p", { class: "hint" }, polyProblem(defaults(item))); },
  form(s, preview) {
    const d0 = defaults(s);
    const isPreset = PRESETS.some(([a, b]) => a === d0.a && b === d0.b);
    const ratio = sel(PRESETS.map(([a, b]) => [a + ":" + b, a + ":" + b]).concat([["eigen", "Eigen…"]]), isPreset ? d0.a + ":" + d0.b : "eigen");
    const num = v => el("input", { type: "number", min: 2, max: 9, value: v });
    const a = num(d0.a), b = num(d0.b);
    const own = el("div", { class: "grid2" }, field("A (noten)", a), field("B (noten)", b));
    const voices = VOICES.map(v => [v[0], v[1]]);
    const voiceA = sel(voices, d0.voiceA), voiceB = sel(voices, d0.voiceB);
    const mode = sel(MODES, d0.mode);
    const sticking = el("input", { type: "checkbox", checked: d0.sticking });
    const bpm = el("input", { type: "number", min: 30, max: 300, value: d0.bpm });
    const status = el("p", { class: "hint" });
    const cur = () => ({ a: Math.round(+a.value), b: Math.round(+b.value), voiceA: voiceA.value, voiceB: voiceB.value, mode: mode.value,
      sticking: sticking.checked, bpm: Math.max(30, Math.min(300, Math.round(+bpm.value) || 80)) });
    const draw = () => {
      own.style.display = ratio.value === "eigen" ? "" : "none";
      const d = cur(), problem = polyProblem(d);
      status.textContent = problem || pulseText(d);
      preview.textContent = "";
      if (!problem) preview.append(grooveFrame(polyQuery(d), d.bpm, "Voorbeeld"));
    };
    ratio.onchange = () => { if (ratio.value !== "eigen") [a.value, b.value] = ratio.value.split(":"); draw(); };
    a.oninput = b.oninput = draw;
    voiceA.onchange = voiceB.onchange = mode.onchange = sticking.onchange = bpm.onchange = draw;
    draw();
    const content = [field("Verhouding (A tegen B)", ratio), own,
      el("div", { class: "grid2" }, field("Geluid A", voiceA), field("Geluid B", voiceB)),
      field("Drumsheet speelt", mode, "Wat Drumsheet weglaat, speel jij. Op het oefenscherm kan je dit snel wisselen."),
      el("label", { class: "check", style: "margin:6px 0 10px" }, sticking, "Sticking tonen (R/L, B = beide handen)"),
      field("Doeltempo (bpm van de tel)", bpm, "De tempo-trap wordt 60% → 80% → 100% van dit tempo."), status, preview];
    const read = () => { const d = cur(); return polyProblem(d) ? null : d; };
    return { content, read };
  },
  onEdit(old, data) {
    if (old.bpm !== data.bpm) data.sections = { main: Object.assign({}, secState(old, "main"), { tempos: null, ticks: [] }) };
  }
};

export { polyrhythmModule };
