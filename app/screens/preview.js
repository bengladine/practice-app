import { addDays, app, el, today, todayKey, ymd } from "../core/dom.js";
import { dateLabel, exerciseItem, exerciseProgress, unread } from "../core/homework.js";
import { icon } from "../core/icons.js";
import { kicker, secState, temposOf } from "../core/state.js";
import { streakInfo } from "../core/streak.js";
import { moduleOf, unitOf } from "../modules/index.js";
import { messageCard } from "./messages.js";

// ================= homework: the teacher looks along with the student =================
// #/leraar/<sid>/bekijk ("👀 Bekijk" on a student's page): the homework as the student sees it at the top of their
// app: their streak and this week, the newest homework with what they ticked, exercises they kept (📌) and earlier
// homework. Read only: ticking stays the student's; under each exercise the teacher can answer (the same
// conversation as on the student's page). Tap an exercise to open its notes and the conversation.
const open = new Set();

function weekCard(e) {
  const list = ((e.progress.days || {}).days) || [], days = new Set(list), info = streakInfo(list);
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  return el("section", { class: "streak-card", "aria-label": "Deze week" },
    el("div", { class: "streak" }, el("span", { class: "streak-num" }, String(info.n)),
      el("span", { class: "streak-txt" }, info.n === 1 ? "dag op rij" : "dagen op rij")),
    el("div", { class: "week" }, ["ma", "di", "wo", "do", "vr", "za", "zo"].map((nm, i) => {
      const day = addDays(monday, i), key = ymd(day), on = days.has(key), rest = !on && info.rest.has(key);
      return el("div", { class: "day" + (on ? " on" : "") + (rest ? " rest" : "") + (key === todayKey ? " today" : ""),
        style: day > today ? "opacity:.5" : null },
        nm, el("b", null, on ? icon("check", 16) : rest ? icon("moon", 14) : String(day.getDate())));
    })));
}

// one exercise, like the student's row (tempos with dots, ✓ when they can do it); tap → notes and the conversation
function row(e, hw, i, old) {
  const it = exerciseItem(e, hw, i), st = secState(it, "main"), p = exerciseProgress(e, hw, i);
  const tempos = it.noTempos ? [] : temposOf(it, "main"), ticks = st.ticks || [];
  const m = moduleOf(it.kind), done = p.done || (p.of && p.ticks === p.of);
  const k = e.id + "~" + hw.id + "~" + i, thread = e.messages.filter(z => z.hw === hw.id && z.ex === i);
  const fresh = unread(e, "teacher", hw.id, i).length;
  const toggle = () => { if (open.has(k)) open.delete(k); else open.add(k); redraw(e); };
  const out = [el("a", { class: "prow hw-row" + (done ? " done" : ""), role: "button", tabindex: "0", style: "cursor:pointer",
    onclick: toggle, onkeydown: ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); } } },
    el("span", { class: "tile hw" }, icon("home", 22)),
    el("span", { class: "grow" },
      el("div", { class: "kicker" }, old ? el("span", { "data-notr": "" }, dateLabel(hw.date || hw.id) + " · ") : null,
        el("span", { "data-notr": !m && it.type ? "" : null }, m ? kicker(it) : it.type || "Huiswerk"), old && st.pin ? [" · ", icon("pin", 12)] : null),
      el("div", { class: "t" }, el("span", { "data-notr": "" }, it.title), done ? " ✓" : ""),
      fresh ? el("div", { class: "p", style: "color:var(--accent-ink);font-weight:600" }, "Nieuwe vraag") : null,
      tempos.length ? el("div", { class: "p" }, tempos.join(" · ") + (unitOf(it) === "s" ? " s" : " bpm"),
        el("span", { class: "dots" }, tempos.map(t => el("i", { class: ticks.includes(t) ? "f" : "" })))) : null),
    el("span", { class: "chip" }, "💬" + (thread.length ? " " + thread.length : "")))];
  if (open.has(k)) out.push(el("div", { style: "margin:-4px 0 12px" },
    it.notes ? el("p", { class: "hint", style: "white-space:pre-line;margin:0 4px 8px", "data-notr": "" }, it.notes) : null,
    messageCard(e, hw, i, "teacher", () => redraw(e), { student: e.name })));
  return out;
}
const goalsDone = (e, hw) => hw.exercises.filter((_, i) => { const p = exerciseProgress(e, hw, i); return p.done || (p.of && p.ticks === p.of); }).length;

// opening an exercise or answering: draw this screen again, where you were
const redraw = e => { const y = window.scrollY; app.textContent = ""; previewScreen(e); window.scrollTo(0, y); };
function previewScreen(e) {
  app.className = "";
  app.append(
    el("div", { class: "top" },
      el("button", { class: "back small", onclick: () => { location.hash = "#/leraar/" + encodeURIComponent(e.id); } }, "← Terug"),
      el("h1", { class: "grow", style: "font-size:1.25em;margin:0" }, el("span", { "data-notr": "" }, e.name))),
    el("p", { class: "hw-always", style: "margin:0 0 12px" }, "👀",
      el("span", null, "Leraar-weergave: je ziet wat je leerling aanvinkt. Aanvinken kan hier niet, antwoorden op vragen wel.")));
  if (e.student === "left") app.append(el("p", { class: "hint" }, "Account verwijderd door de leerling."));
  else if (!e.student) app.append(el("p", { class: "hint" }, "Nog niet ingelogd: zo ziet het eruit zodra je leerling de link opent."));
  app.append(weekCard(e));
  const [cur] = e.homework;
  if (!cur) { app.append(el("p", { class: "empty" }, "Nog geen huiswerk.")); return; }
  app.append(el("div", { class: "hw-line" },
    el("span", { "data-notr": "" }, (cur.title || dateLabel(cur.date || cur.id)) + " · "),
    el("span", null, goalsDone(e, cur) + " van " + cur.exercises.length + " gehaald")));
  if ((e.always || []).length) app.append(el("p", { class: "hw-always" }, icon("pin", 16), el("span", { "data-notr": "" }, e.always.join(" · "))));
  if ((cur.notes || []).length) app.append(el("ul", { class: "hw-notes", "data-notr": "" }, cur.notes.map(x => el("li", null, x))));
  cur.exercises.forEach((_, i) => app.append(...row(e, cur, i, false)));
  // exercises from earlier homework the student keeps practising (📌), until they can do them
  e.homework.slice(1).forEach(h => h.exercises.forEach((_, i) => {
    const st = ((e.progress[h.id] || {}).sections || {})[i] || {};
    if (st.pin && !st.done) app.append(...row(e, h, i, true));
  }));
  const older = e.homework.slice(1);
  if (!older.length) return;
  const box = el("details", { class: "resting", open: older.some(h => h.exercises.some((_, i) => open.has(e.id + "~" + h.id + "~" + i))) || null },
    el("summary", null, "Vorige opdrachten · " + older.length));
  older.forEach(h => box.append(el("details", { class: "song hw-old", open: h.exercises.some((_, i) => open.has(e.id + "~" + h.id + "~" + i)) || null },
    el("summary", null, el("span", { "data-notr": "" }, dateLabel(h.date || h.id) + " · " + (h.title || "Huiswerk") + " · "),
      el("span", null, goalsDone(e, h) + " van " + h.exercises.length + " gehaald")),
    el("div", { class: "song-body" }, h.exercises.flatMap((_, i) => row(e, h, i, true))))));
  app.append(box);
}

export { previewScreen };
