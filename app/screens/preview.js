import { addDays, app, el, today, todayKey, ymd, toast } from "../core/dom.js";
import { dateLabel, exerciseItem, exerciseProgress, routineLine, setVerdict, unread } from "../core/homework.js";
import { icon } from "../core/icons.js";
import { kicker, secState, temposOf } from "../core/state.js";
import { streakInfo } from "../core/streak.js";
import { moduleOf, unitOf } from "../modules/index.js";
import { messageCard } from "./messages.js";
import { practiceScreen } from "./practice.js";
import { goalCards } from "./teacher-goals.js";

// ================= homework: the teacher looks along with the student =================
// #/leraar/<sid>/bekijk ("👀 Bekijk" on a student's page): the homework as the student sees it at the top of their
// app: their streak and this week, the newest homework with what they ticked, exercises they kept (📌) and earlier
// homework. Tap an exercise (#/leraar/<sid>/bekijk/<hid>/<i>) and it opens like the student's practice screen: the
// goal and notes, the notation (playable), the tempo steps they ticked, their best tempo ("Lukt al op"), and the
// conversation, where the teacher can answer. Read only: ticking stays the student's (core/state.js setSec).
const viewHref = (e, hw, i) => "#/leraar/" + encodeURIComponent(e.id) + "/bekijk/" + encodeURIComponent(hw.id) + "/" + i;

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

// one exercise, like the student's row (tempos with dots, ✓ when they can do it); tap → the exercise
function row(e, hw, i, old) {
  const it = exerciseItem(e, hw, i), st = secState(it, "main"), p = exerciseProgress(e, hw, i);
  const tempos = it.noTempos ? [] : temposOf(it, "main"), ticks = st.ticks || [];
  const m = moduleOf(it.kind), done = p.done || (p.of && p.ticks === p.of);
  const thread = e.messages.filter(z => z.hw === hw.id && z.ex === i);
  const fresh = unread(e, "teacher", hw.id, i).length;
  return el("a", { class: "prow hw-row" + (done ? " done" : ""), href: viewHref(e, hw, i) },
    el("span", { class: "tile hw" }, icon("home", 22)),
    el("span", { class: "grow" },
      el("div", { class: "kicker" }, old ? el("span", { "data-notr": "" }, dateLabel(hw.date || hw.id) + " · ") : null,
        el("span", { "data-notr": !m && it.type ? "" : null }, m ? kicker(it) : it.type || "Huiswerk"), old && st.pin ? [" · ", icon("pin", 12)] : null),
      el("div", { class: "t" }, el("span", { "data-notr": "" }, it.title), done ? " ✓" : ""),
      fresh ? el("div", { class: "p", style: "color:var(--accent-ink);font-weight:600" }, "Nieuwe vraag") : null,
      p.verdict ? el("div", { class: "p", style: "font-weight:600;color:" + (p.verdict === "ok" ? "var(--ok)" : "var(--accent-ink)") },
        p.verdict === "ok" ? "Jij: kan het" : "Jij: nog niet") : null,
      tempos.length ? el("div", { class: "p" }, tempos.join(" · ") + (unitOf(it) === "s" ? " s" : " bpm"),
        el("span", { class: "dots" }, tempos.map(t => el("i", { class: ticks.includes(t) ? "f" : "" })))) : null),
    thread.length ? el("span", { class: "chip" }, "💬 " + thread.length) : null,
    el("span", { class: "go" }, icon("right", 16)));
}
const routineRow = rl => el("div", { class: "rrow" }, el("span", { class: "grow" },
  el("div", { class: "kicker" }, "Routine · " + rl.n + (rl.n === 1 ? " stap" : " stappen") + " · " + rl.min + " min"),
  el("div", { class: "p", "data-notr": "", style: "white-space:normal" }, rl.text)));
const goalsDone = (e, hw) => hw.exercises.filter((_, i) => { const p = exerciseProgress(e, hw, i); return p.done || (p.of && p.ticks === p.of); }).length;

// one exercise, as the student sees it, read only (screens/practice.js opts.view), with the conversation under it
function previewExercise(e, hid, i) {
  const hw = e.homework.find(h => h.id === hid), back = () => { location.hash = "#/leraar/" + encodeURIComponent(e.id) + "/bekijk"; };
  if (!hw || !hw.exercises[i]) { app.append(el("p", { class: "error" }, "Deze oefening bestaat niet meer. ", el("a", { href: "#/leraar/" + encodeURIComponent(e.id) + "/bekijk" }, "Terug"))); return; }
  const item = Object.assign(exerciseItem(e, hw, i), { viewOnly: true });
  practiceScreen(item, { key: "main", title: item.title, text: "" }, { hw: true, view: true, back });
  app.insertBefore(el("p", { class: "hw-always", style: "margin:0 0 12px" }, "👀",
    el("span", null, "Leraar-weergave: je ziet wat je leerling aanvinkt. Aanvinken kan hier niet, antwoorden op vragen wel.")), app.children[1] || null);
  const redraw = () => { const y = window.scrollY; app.textContent = ""; previewExercise(e, hid, i); window.scrollTo(0, y); };
  // in the lesson: does it sit? "Nog niet" ones are offered again under + Huiswerk (you choose which to take along)
  const v = hw.exercises[i].verdict || null;
  const judge = val => async () => {
    try { await setVerdict(e, hw, i, val); redraw(); }
    catch (err) { toast("Opslaan mislukt: " + (err.code || err.message)); }
  };
  app.insertBefore(el("section", { class: "card" },
    el("p", { class: "label", style: "margin-top:0" }, "In de les"),
    el("div", { class: "row", style: "margin:0" },
      el("button", { class: v === "ok" ? "primary" : "", "aria-pressed": String(v === "ok"), onclick: judge("ok") }, "✓ Kan het"),
      el("button", { class: v === "again" ? "primary" : "", "aria-pressed": String(v === "again"), onclick: judge("again") }, "↻ Nog niet")),
    el("p", { class: "hint", style: "margin:8px 0 0" }, v === "again" ? "Bij + Huiswerk kan je deze oefening opnieuw meegeven." : v === "ok" ? "Afgerond: ze verdwijnt uit wat je leerling blijft oefenen." : "Alleen jij ziet dit.")),
    app.children[2] || null);
  app.append(messageCard(e, hw, i, "teacher", redraw, { student: e.name }));
}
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
  app.append(weekCard(e), ...goalCards(e, true));
  const [cur] = e.homework;
  if (!cur) { app.append(el("p", { class: "empty" }, "Nog geen huiswerk.")); return; }
  app.append(el("div", { class: "hw-line" },
    el("span", { "data-notr": "" }, (cur.title || dateLabel(cur.date || cur.id)) + " · "),
    el("span", null, goalsDone(e, cur) + " van " + cur.exercises.length + " gehaald")));
  if ((e.always || []).length) app.append(el("p", { class: "hw-always" }, icon("pin", 16), el("span", { "data-notr": "" }, e.always.join(" · "))));
  if ((cur.notes || []).length) app.append(el("ul", { class: "hw-notes", "data-notr": "" }, cur.notes.map(x => el("li", null, x))));
  const rl = routineLine(cur);
  if (rl) app.append(routineRow(rl));
  cur.exercises.forEach((_, i) => app.append(row(e, cur, i, false)));
  // exercises from earlier homework the student keeps practising (📌), until they can do them
  e.homework.slice(1).forEach(h => h.exercises.forEach((_, i) => {
    const st = ((e.progress[h.id] || {}).sections || {})[i] || {};
    if (st.pin && !st.done) app.append(row(e, h, i, true));
  }));
  const older = e.homework.slice(1);
  if (!older.length) return;
  const box = el("details", { class: "resting" },
    el("summary", null, "Vorige opdrachten · " + older.length));
  older.forEach(h => box.append(el("details", { class: "song hw-old" },
    el("summary", null, el("span", { "data-notr": "" }, dateLabel(h.date || h.id) + " · " + (h.title || "Huiswerk") + " · "),
      el("span", null, goalsDone(e, h) + " van " + h.exercises.length + " gehaald")),
    el("div", { class: "song-body" }, h.exercises.map((_, i) => row(e, h, i, true))))));
  app.append(box);
}

export { previewExercise, previewScreen, routineRow };
