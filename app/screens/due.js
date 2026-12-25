import { el, put, toast, todayKey } from "../core/dom.js";
import { addMonths, dueInfo, fmtDay, lastPractised, leftText, stepDue } from "../core/due.js";
import { icon } from "../core/icons.js";
import { reload } from "../core/state.js";
import { store } from "../core/store.js";

// ================= the end date in the forms and on the practice screen (core/due.js) =================
// a row in a form: an icon, a name and its value; a tap opens it in place. { node, val(node or text), open() }
function optRow(ic, label, ...body) {
  const value = el("span", { class: "set-val" });
  const box = el("div", { class: "opt-body", hidden: true }, ...body);
  const btn = el("button", { type: "button", class: "set-row opt-row", "aria-expanded": "false", onclick: () => {
    box.hidden = !box.hidden; btn.setAttribute("aria-expanded", String(!box.hidden));
    const f = !box.hidden && box.querySelector("input:not([type=date]), select");
    if (f) f.focus();
  } }, icon(ic, 20), el("span", { class: "grow" }, label), value, icon("right", 18));
  return { node: el("div", null, btn, box), val: v => { value.textContent = ""; if (v) value.append(v); } };
}

// "Einddatum": 1, 2 or 3 months or a date of your own, and then the practice days. s = the item (or {}).
// read(): the fields to save, or null when the date can't be (it says why)
const WD = ["ma", "di", "wo", "do", "vr", "za", "zo"];
function dueRow(s) {
  let due = s.due || "", days = (s.dueDays || []).slice(), own = false;
  const start = s.due && s.due >= todayKey && s.dueFrom || todayKey;
  const date = el("input", { type: "date", "aria-label": "Datum", min: todayKey });
  const lens = el("div", { class: "goal-len", role: "group", "aria-label": "Klaar tegen" });
  const dayBox = el("div", { class: "gdays", role: "group", "aria-label": "Oefendagen" });
  const dayWrap = el("div", null, el("p", { class: "opt-lbl" }, "Op welke dagen?", el("span", null, " (mag leeg)")), dayBox);
  const row = optRow("calendar", "Einddatum", lens, date, dayWrap);
  const months = [1, 2, 3].map(n => [n, addMonths(start, n)]);
  own = !!due && !months.some(([, d]) => d === due);
  const btn = (box, text, on, go) => box.append(el("button", { type: "button", class: "small" + (on ? " on" : ""), "aria-pressed": String(on), onclick: () => { go(); draw(); } }, text));
  function draw() {
    lens.textContent = ""; dayBox.textContent = "";
    // a tap on the chosen one takes the date away again
    months.forEach(([n, d]) => { const on = !own && due === d; btn(lens, n + " mnd", on, () => { own = false; due = on ? "" : d; }); });
    btn(lens, "Datum", own, () => { own = !own; due = ""; });
    date.hidden = !own;
    if (date.value !== due) date.value = due;
    WD.forEach((nm, i) => { const on = days.includes(i); btn(dayBox, nm, on, () => { days = on ? days.filter(x => x !== i) : days.concat(i).sort(); }); });
    dayWrap.hidden = !due;
    row.val(due ? el("span", { "data-notr": "" }, fmtDay(due)) : el("span", null, "Geen"));
  }
  date.onchange = () => { due = date.value; draw(); };
  draw();
  const read = () => {
    if (!due) return s.due ? { due: null, dueFrom: null, dueDays: null } : {};
    if (due !== s.due && due <= todayKey) { toast("Kies een einddatum na vandaag"); return null; }
    return { due, dueFrom: due === s.due && s.dueFrom ? s.dueFrom : start, dueDays: days };
  };
  return { node: row.node, read };
}

const dueBar = info => el("div", { class: "due-bar" + (info.soon ? " soon" : ""), role: "img", "aria-label": leftText(info.left) },
  el("i", { style: "width:" + Math.round(info.frac * 100) + "%" }));

const agoText = n => n === 0 ? "vandaag geoefend" : n === 1 ? "gisteren geoefend" : n + " dagen geleden geoefend";
// on the practice screen: the date, how long still, the practice days and when you last practised
function dueCard(song, st, tempos) {
  const info = dueInfo(song, tempos, st.ticks);
  if (!info) return null;
  const ago = lastPractised(st), days = song.dueDays || [];
  return put(el("section", { class: "card due-card" }),
    el("div", { class: "due-line" }, el("b", null, el("span", null, "Klaar tegen"), " ", el("span", { "data-notr": "" }, fmtDay(song.due))),
      el("span", { class: "hint" }, leftText(info.left))),
    dueBar(info),
    days.length || ago != null ? el("div", { class: "due-line" },
      el("span", { class: "hint" }, days.length === 7 ? el("span", null, "elke dag") : days.flatMap((d, i) => [i ? " · " : null, el("span", null, WD[d])])),
      ago != null ? el("span", { class: "hint" }, agoText(ago)) : null) : null,
    info.over ? el("button", { type: "button", class: "small", onclick: async () => {
      try { await store.saveSong(song.id, { due: addMonths(todayKey, 1), dueFrom: todayKey, updated: Date.now() }); await reload(); }
      catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
    } }, "+ 1 maand") : null);
}
// next to a tempo step that isn't ticked yet: the day it's due
const stepDate = (song, i, n) => el("span", { class: "hint lad-due", "data-notr": "" }, fmtDay(stepDue(song, i, n)));

export { agoText, dueBar, dueCard, dueRow, optRow, stepDate };
