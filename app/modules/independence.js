import { el } from "../core/dom.js";
import { secState, setSec, temposOf } from "../core/state.js";
import { field } from "../screens/forms.js";
import { drumsheetLink, grooveFrame, grooveTempo } from "./groove.js";
import { sel } from "./index.js";
import { FORMS, OSTINATOS, SETS, VOICES, defaults, indepProblem, indepQuery, ostinato, variations } from "./independence-data.js";

// ================= module: onafhankelijkheid (drums, played and written in Drumsheet) =================
// An ostinato that keeps going, with a list of variations on top (one rhythmic cell on every beat, on snare or bass
// drum, from 1 note per beat to all of them), or as fills (groove bars, then that cell as a fill around the toms).
// You work through the list: ◀ ▶ 🎲, ✓ per variation. Item fields: ost, voice, set, form ("over" / "fill"),
// fillBars (1 or 3), bpm. Progress: sections.main.cur (the variation you're on) and .vars (the ones you ✓'d).
// The patterns and the Drumsheet link are in independence-data.js (also used by the request agent).
const label = (list, id) => list.find(x => x[0] === id)[1];

const independenceModule = {
  id: "independence", kind: "onafhankelijkheid", instrument: "drums",
  addLabel: "🧩 Onafhankelijkheid", formName: "onafhankelijkheid", emptyMessage: "Kies een ostinato en een stem die het ostinato nog niet speelt",
  icon: "🧩", kicker: () => "Onafhankelijkheid · drums",
  title: s => {
    const d = defaults(s);
    const short = ostinato(d.ost)[4], set = d.set === "all" ? "alle cellen" : label(SETS, d.set);
    // the category is in the kicker above it ("Onafhankelijkheid · drums"): not again in the title
    return d.form === "fill" ? "Fills · " + short + " · " + set : short + " · " + label(VOICES, d.voice) + ", " + set;
  },
  defaultTempos: s => { const b = +s.bpm || 80; return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])]; },
  practice(item, sec) {
    const d = defaults(item);
    if (indepProblem(d)) return { cards: [el("p", { class: "error" }, indepProblem(d))], play: () => {}, playLabel: "🧩", hint: "" };
    const vs = variations(d), st = secState(item, sec.key);
    let cur = Math.min(+st.cur || 0, vs.length - 1);
    let done = new Set((st.vars || []).filter(i => i < vs.length));
    const tempos = temposOf(item, sec.key);
    const head = el("p", { class: "label", style: "margin:0" });
    const name = el("p", { style: "margin:4px 0 8px;font-size:1.4rem;font-weight:700", "data-notr": "" });
    const progress = el("p", { class: "hint", style: "margin:0 0 8px" });
    const now = el("p", { class: "hint groove-now", style: "margin:0 0 8px" });
    const box = el("div"), link = el("div");
    const tick = el("button", { class: "small" });
    const save = () => setSec(item, sec.key, { cur, vars: [...done].sort((a, b) => a - b) }, true);
    const draw = () => {
      head.textContent = (d.form === "fill" ? "Fill " : "Variatie ") + (cur + 1) + " / " + vs.length;
      name.textContent = vs[cur].name;
      progress.textContent = done.size + " van " + vs.length + " lukken";
      tick.textContent = done.has(cur) ? "✓ Lukt" : "Lukt het? ✓";
      tick.classList.toggle("primary", done.has(cur));
      show(grooveTempo[item.id] || tempos[0]);
    };
    const show = t => {
      grooveTempo[item.id] = t;
      now.dataset.text = now.textContent = "Tempo " + t + " bpm · speel mee met ▶ in de notatie.";
      const q = indepQuery(item, cur);
      box.textContent = ""; box.append(grooveFrame(q, t, item.title));
      link.textContent = ""; link.append(drumsheetLink(q, t));
    };
    const go = i => { cur = (i + vs.length) % vs.length; save(); draw(); };
    tick.onclick = () => { if (done.has(cur)) done.delete(cur); else done.add(cur); save(); draw(); };
    // 🎲: a random one you haven't ticked yet (or any, when all are done)
    const random = () => {
      const todo = vs.map((_, i) => i).filter(i => i !== cur && !done.has(i));
      const pool = todo.length ? todo : vs.map((_, i) => i).filter(i => i !== cur);
      if (pool.length) go(pool[Math.floor(Math.random() * pool.length)]);
    };
    const nav = el("div", { class: "row", style: "align-items:center;gap:6px;margin:0 0 10px" },
      el("button", { class: "small", onclick: () => go(cur - 1) }, "◀ Vorige"),
      el("button", { class: "small", onclick: () => go(cur + 1) }, "Volgende ▶"),
      el("button", { class: "small", onclick: random }, "🎲 Willekeurig"), tick);
    const o = ostinato(d.ost);
    const how = d.form === "fill"
      ? "Speel " + (d.fillBars === 1 ? "1 maat" : d.fillBars + " maten") + " groove, dan de fill: de cel op elke tel, rond de toms. Daarna de crash op 1."
      : "Het ostinato (" + label(OSTINATOS, d.ost) + ") blijft lopen. Daarbovenop speel je de cel op elke tel, op de " + label(VOICES, d.voice).toLowerCase() + ".";
    draw();
    const cards = [
      el("section", { class: "card" }, head, name, progress, nav, el("p", { class: "hint", style: "margin:-4px 0 8px" }, how,
        o[2] === 12 ? " Triolen: tel 1 trip let." : " Tel 1 e & a."), now, box, link)
    ];
    const play = (t, btn) => {
      show(t);
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    return { cards, play, playLabel: "", hint: "Kies een tempo en speel met ▶ in de notatie", tempoOnly: true, current: () => grooveTempo[item.id], groove: () => indepQuery(item, cur) };
  },
  preview: item => { const q = indepQuery(item, 0); return q ? grooveFrame(q, defaults(item).bpm, "Voorbeeld") : el("p", { class: "hint" }, indepProblem(defaults(item))); },
  form(s, preview) {
    const d0 = defaults(s);
    const ost = sel(OSTINATOS.map(o => [o[0], o[1]]), d0.ost);
    const form = sel(FORMS, d0.form);
    const voice = sel(VOICES.map(v => [v[0], v[1]]), d0.voice);
    const set = sel(SETS, d0.set);
    const fillBars = sel([["3", "3 maten groove + 1 maat fill"], ["1", "1 maat groove + 1 maat fill"]], String(d0.fillBars));
    const bpm = el("input", { type: "number", min: 30, max: 300, value: d0.bpm });
    const voiceBox = el("div", null, field("Variaties op", voice)), fillBox = el("div", null, field("Maten", fillBars));
    const status = el("p", { class: "hint" });
    const cur = () => ({ ost: ost.value, form: form.value, voice: voice.value, set: set.value, fillBars: +fillBars.value,
      bpm: Math.max(30, Math.min(300, Math.round(+bpm.value) || 80)) });
    const draw = () => {
      const d = cur();
      voiceBox.style.display = d.form === "over" ? "" : "none";
      fillBox.style.display = d.form === "fill" ? "" : "none";
      const problem = indepProblem(d);
      preview.textContent = "";
      if (problem) { status.textContent = problem; return; }
      const vs = variations(d);
      status.textContent = "";
      status.append(vs.length + (vs.length === 1 ? " variatie:" : " variaties:") + " ", el("span", { "data-notr": "" }, vs.map(v => v.name).join(" · ")));
      preview.append(grooveFrame(indepQuery(d, 0), d.bpm, "Voorbeeld"));
    };
    ost.onchange = form.onchange = voice.onchange = set.onchange = fillBars.onchange = bpm.onchange = draw;
    draw();
    const content = [field("Ostinato (blijft lopen)", ost), field("Soort", form), voiceBox, fillBox,
      field("Welke variaties", set, "Elke variatie is één ritmische cel, op elke tel herhaald. Op het oefenscherm werk je ze één voor één af."),
      field("Doeltempo (bpm)", bpm, "De tempo-trap wordt 60% → 80% → 100% van dit tempo."), status, preview];
    const read = () => {
      const d = cur();
      if (indepProblem(d)) return null;
      if (d.form === "over") delete d.fillBars; else delete d.voice;
      return d;
    };
    return { content, read };
  },
  onEdit(old, data) {
    // another list of variations: start again at the first; another tempo: a new ladder
    const prev = secState(old, "main"), changed = ["ost", "form", "voice", "set"].some(k => old[k] !== data[k]);
    const patch = Object.assign({}, prev, changed ? { cur: 0, vars: [] } : {}, old.bpm !== data.bpm ? { tempos: null, ticks: [] } : {});
    data.sections = { main: patch };
  }
};

export { independenceModule };
