import { el } from "../core/dom.js";
import { secState, temposOf } from "../core/state.js";
import { field } from "../screens/forms.js";
import { drumsheetLink, grooveFrame, grooveTempo } from "./groove.js";
import { sel } from "./index.js";

// ================= module: rudiment (drums) =================
// A rudiment = one bar of snare (accents O, normal o, flam f, drag d, rest -) with its sticking (R/L), written as a
// Drumsheet link, so Drumsheet draws and plays it (same embed as grooves). Item fields: rud (id from RUDIMENTS, or
// "eigen" with own: ">RLRR >LRLL" and div), kick (bass drum on every beat), bpm (target tempo: top of the ladder).
const RUDIMENTS = [
  // [id, name, group, Div (notes per 4/4 bar: 8 = eighths, 12 = eighth triplets, 16 = sixteenths), snare, sticking]
  ["single", "Single stroke roll", "Rolls", 16, "oooooooooooooooo", "RLRLRLRLRLRLRLRL"],
  ["double", "Double stroke roll", "Rolls", 16, "oooooooooooooooo", "RRLLRRLLRRLLRRLL"],
  ["triplets", "Single stroke triplets", "Rolls", 12, "OooOooOooOoo", "RLRLRLRLRLRL"],
  ["five", "Five stroke roll", "Rolls", 16, "ooooO---ooooO---", "RRLLR---LLRRL---"],
  ["paradiddle", "Single paradiddle", "Diddles", 16, "OoooOoooOoooOooo", "RLRRLRLLRLRRLRLL"],
  ["dblparadiddle", "Double paradiddle", "Diddles", 12, "OoooooOooooo", "RLRLRRLRLRLL"],
  ["paradiddlediddle", "Paradiddle-diddle", "Diddles", 12, "OoooooOooooo", "RLRRLLRLRRLL"],
  ["flam", "Flam", "Flams", 8, "ffffffff", "RLRLRLRL"],
  ["flamtap", "Flam tap", "Flams", 16, "fofofofofofofofo", "RRLLRRLLRRLLRRLL"],
  ["flamaccent", "Flam accent", "Flams", 12, "foofoofoofoo", "RLRLRLRLRLRL"],
  ["drag", "Drag", "Drags", 8, "dddddddd", "RLRLRLRL"]
].map(([id, name, group, div, snare, stick]) => ({ id, name, group, div, snare, stick }));

// "eigen": ">RLRR >LRLL" (> = accent, - = rest), repeated to fill the bar; null if it doesn't fit
function ownRudiment(text, div) {
  const notes = [];
  let acc = false;
  for (const ch of String(text || "").toUpperCase()) {
    if (ch === ">") acc = true;
    else if (ch === "R" || ch === "L") { notes.push([ch, acc ? "O" : "o"]); acc = false; }
    else if (ch === "-") { notes.push(["-", "-"]); acc = false; }
  }
  if (!notes.length || notes.length > div || div % notes.length) return null;
  const full = Array.from({ length: div }, (_, i) => notes[i % notes.length]);
  return { id: "eigen", name: "Eigen sticking", div, snare: full.map(n => n[1]).join(""), stick: full.map(n => n[0]).join("") };
}
const rudimentOf = d => d.rud === "eigen" ? ownRudiment(d.own, +d.div || 16) : RUDIMENTS.find(r => r.id === d.rud) || null;
// the Drumsheet link query for it
function rudimentQuery(d) {
  const r = rudimentOf(d);
  if (!r) return null;
  const n = r.div, beat = n / 4;
  const kick = d.kick ? Array.from({ length: n }, (_, i) => i % beat === 0 ? "o" : "-").join("") : "-".repeat(n);
  return "TimeSig=4/4&Div=" + n + "&Tempo=" + (+d.bpm || 80) + "&Measures=1&Title=" + encodeURIComponent(r.name) +
    "&H=|" + "-".repeat(n) + "|&S=|" + r.snare + "|&K=|" + kick + "|&Stickings=|" + r.stick + "|";
}
// the sticking, big: one group per beat; accents bold, flams/drags with their grace note(s) from the other hand
function stickingView(r) {
  const beat = r.div / 4, other = h => h === "R" ? "l" : "r";
  const box = el("div", { class: "sticking" });
  for (let b = 0; b < 4; b++) {
    const g = el("span", { class: "st-beat" });
    for (let i = b * beat; i < (b + 1) * beat; i++) {
      const h = r.stick[i], s = r.snare[i];
      if (h === "-" || s === "-") { g.append(el("span", { class: "st-n rest" }, "·")); continue; }
      g.append(el("span", { class: "st-n" + (s === "O" ? " acc" : "") + (h === "L" ? " left" : "") },
        s === "f" ? el("small", null, other(h)) : s === "d" ? el("small", null, h.toLowerCase() + h.toLowerCase()) : null, h));
    }
    box.append(g);
  }
  return box;
}

const rudimentModule = {
  id: "rudiment", kind: "rudiment", instrument: "drums",
  addLabel: "🥢 Rudiment", formName: "rudiment", emptyMessage: "Kies een rudiment, of schrijf een sticking die in de maat past",
  icon: "🥢", kicker: () => "Rudiment · drums",
  title: d => { const r = rudimentOf(d); return (r ? r.name : "Rudiment") + (d.rud === "eigen" && r ? " · " + d.own.trim() : "") + (d.kick ? " · met bass drum" : ""); },
  defaultTempos: s => { const b = +s.bpm || 100; return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])]; },
  practice(item, sec) {
    const r = rudimentOf(item), q = rudimentQuery(item);
    if (!r) return { cards: [el("p", { class: "error" }, "Deze sticking past niet in de maat. Tik op ✏️ om ze aan te passen.")], play: () => {}, playLabel: "🥁", hint: "" };
    const tempos = temposOf(item, sec.key);
    const now = el("p", { class: "hint groove-now", style: "margin:0 0 8px" });
    const box = el("div");
    const show = t => {
      grooveTempo[item.id] = t;
      now.dataset.text = now.textContent = "Tempo " + t + " bpm · speel mee met ▶ in de notatie.";
      box.textContent = ""; box.append(grooveFrame(q, t, item.title));
    };
    show(grooveTempo[item.id] || tempos[0]);
    const cards = [
      el("section", { class: "card" }, el("p", { class: "label" }, "Sticking · " + ({ 8: "achtsten", 12: "triolen", 16: "zestienden" }[r.div] || "")),
        stickingView(r),
        el("p", { class: "hint", style: "margin:8px 0 0" }, "Vet = accent. Klein = voorslag (flam/drag) met de andere hand. Rechts = R, links = L.")),
      el("section", { class: "card" }, el("p", { class: "label" }, "Notatie"), now, box, drumsheetLink(q))
    ];
    const play = (t, btn) => {
      show(t);
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    return { cards, play, playLabel: "🥁", hint: "🥁 = rudiment op dat tempo" };
  },
  preview: item => { const r = rudimentOf(item); return r ? stickingView(r) : el("p", { class: "hint" }, "Sticking past niet in de maat"); },
  form(s, preview) {
    const rudSel = el("select");
    [...new Set(RUDIMENTS.map(r => r.group))].forEach(g => {
      const og = el("optgroup", { label: g });
      RUDIMENTS.filter(r => r.group === g).forEach(r => og.append(el("option", { value: r.id, selected: r.id === (s.rud || "paradiddle") }, r.name)));
      rudSel.append(og);
    });
    rudSel.append(el("option", { value: "eigen", selected: s.rud === "eigen" }, "Eigen sticking…"));
    const own = el("input", { value: s.own || "", placeholder: "bv. >RLRR >LRLL  of  RLL RLL RL" });
    const div = sel([["8", "achtsten (8 per maat)"], ["12", "triolen (12 per maat)"], ["16", "zestienden (16 per maat)"]], String(s.div || 16));
    const kick = el("input", { type: "checkbox", checked: !!s.kick });
    const bpm = el("input", { type: "number", min: 30, max: 300, value: s.bpm || 100 });
    const ownBox = el("div", null, el("div", { class: "grid2" }, field("Sticking", own), field("Noten", div)),
      el("p", { class: "hint", style: "margin-top:-4px" }, "R = rechts, L = links, > voor een noot = accent, - = rust. Het patroon wordt herhaald tot de maat vol is."));
    const status = el("p", { class: "hint" });
    const cur = () => ({ rud: rudSel.value, own: own.value, div: +div.value, kick: kick.checked, bpm: Math.max(30, Math.min(300, +bpm.value || 100)) });
    const draw = () => {
      ownBox.style.display = rudSel.value === "eigen" ? "" : "none";
      const d = cur(), r = rudimentOf(d);
      preview.textContent = "";
      status.textContent = r ? "" : "Deze sticking past niet in de maat: " + d.div + " moet deelbaar zijn door het aantal noten.";
      if (r) preview.append(stickingView(r), grooveFrame(rudimentQuery(d), d.bpm, "Voorbeeld"));
    };
    rudSel.onchange = div.onchange = kick.onchange = draw; own.oninput = draw; bpm.onchange = draw;
    draw();
    const content = [field("Rudiment", rudSel), ownBox,
      el("label", { class: "check", style: "margin:6px 0 10px" }, kick, "Bass drum op elke tel"),
      field("Doeltempo (bpm)", bpm, "De tempo-trap wordt 60% → 80% → 100% van dit tempo."), status, preview];
    const read = () => { const d = cur(); return rudimentOf(d) ? (d.rud === "eigen" ? d : { rud: d.rud, kick: d.kick, bpm: d.bpm }) : null; };
    return { content, read };
  },
  onEdit(old, data) {
    if (old.bpm !== data.bpm) data.sections = { main: Object.assign({}, secState(old, "main"), { tempos: null, ticks: [] }) };
  }
};

export { RUDIMENTS, ownRudiment, rudimentModule, rudimentOf, rudimentQuery, stickingView };
