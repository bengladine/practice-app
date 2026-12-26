import { ask } from "../core/ask.js";
import { app, el, put, toast } from "../core/dom.js";
import { dateLabel, exerciseProgress, findExercise, markSeen, mine, noteBlock, removeExercise, unread } from "../core/homework.js";
import { user } from "../core/store.js";
import { overlay } from "./forms.js";
import { route } from "../router.js";
import { messageCard } from "./messages.js";
import { temposOf, kicker, secState, setSec } from "../core/state.js";
import { moduleOf, unitOf, instrumentsOf } from "../modules/index.js";
import { currentTab, myInstruments } from "../core/instruments.js";
import { practiceScreen } from "./practice.js";
import { icon } from "../core/icons.js";
import { eur } from "../core/ledger.js";
import { goalCards } from "./teacher-goals.js";
import { hwRoutineId, routineById, routineHref, startStep, stepTitle, totalMin } from "./routine.js";

// ================= homework: the student's side =================
// On the list: "📚 Huiswerk van <teacher>" with the newest homework (older ones folded), each exercise a row that
// opens the normal practice screen (#/huiswerk/<sid>/<hid>/<i>). Data and saving: core/homework.js.
const hwHref = (sid, hid, i) => "#/huiswerk/" + encodeURIComponent(sid) + "/" + encodeURIComponent(hid) + "/" + i;

// one homework exercise, as a row like your own exercises under "Oefenen", with 🏠 in front
// old: an exercise from earlier homework (its date in front, 📌 when you keep practising it)
function exerciseRow(entry, hw, i, old, main) {
  const r = findExercise(entry.id, hw.id, i), it = r.item, st = secState(it, "main");
  const tempos = it.noTempos ? [] : temposOf(it, "main"), ticks = st.ticks || [];
  const m = moduleOf(it.kind), done = st.done || (tempos.length && tempos.every(t => ticks.includes(t)));
  const fresh = unread(entry, "student", hw.id, i).length;
  return el("a", { class: "prow hw-row" + (done ? " done" : ""), href: hwHref(entry.id, hw.id, i) },
    el("span", { class: "tile hw" }, icon("home", 22)),
    el("span", { class: "grow" },
      el("div", { class: "kicker" }, old ? el("span", { "data-notr": "" }, dateLabel(hw.date || hw.id) + " · ") : null,
        el("span", { "data-notr": !m && it.type ? "" : null }, m ? kicker(it) : it.type || "Huiswerk"), old && st.pin ? [" · ", icon("pin", 12)] : null),
      el("div", { class: "t" }, el("span", { "data-notr": "" }, it.title), done ? " ✓" : ""),
      fresh ? el("div", { class: "p", style: "color:var(--accent-ink);font-weight:600" }, "Nieuw antwoord") : null,
      tempos.length ? el("div", { class: "p" }, tempos.join(" · ") + (unitOf(it) === "s" ? " s" : " bpm"),
        el("span", { class: "dots" }, tempos.map(t => el("i", { class: ticks.includes(t) ? "f" : "" })))) : null),
    hwMenuButton(entry, hw, i, old, it, st),
    el("span", { class: "go" + (main ? " main" : "") }, icon("play", 16)));
}
// ⋯ on a homework row, only when there is something to do: stop practising an older exercise you kept (📌), and
// when you are your own teacher, edit the homework or take the exercise out. Another teacher's homework stays theirs.
function hwMenuButton(entry, hw, i, old, it, st) {
  const kept = old && st.pin, own = !!user && entry.teacher === user.uid;
  if (!kept && !own) return null;
  return el("button", { class: "small ghost more-btn", title: "Meer", "aria-label": "Meer", onclick: ev => {
    ev.preventDefault(); ev.stopPropagation();
    const go = f => () => { ov.remove(); f(); };
    const ov = overlay(it.title,
      el("div", { class: "row", style: "margin:0" },
        kept ? el("button", { onclick: go(() => setSec(it, "main", Object.assign({}, st, { pin: false }))) }, "📌 Niet meer oefenen") : null,
        own ? el("button", { onclick: go(() => { location.hash = "#/leraar/" + encodeURIComponent(entry.id); }) }, "✏️ Huiswerk bewerken") : null,
        own ? el("button", { class: "ghost danger", onclick: go(async () => {
          if (!(await ask("‘" + it.title + "’ uit het huiswerk halen?" + (hw.exercises.length === 1 ? " Het is de enige oefening: het hele huiswerk gaat dan weg." : ""), { yes: "Verwijderen", danger: true }))) return;
          try { await removeExercise(entry, hw, i); toast("Verwijderd"); }
          catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); }
        }) }, "🗑 Verwijderen") : null),
      el("div", { class: "row", style: "margin-top:18px" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
  } }, icon("more", 20));
}
const goalsDone = (entry, hw) => hw.exercises.filter((_, i) => { const p = exerciseProgress(entry, hw, i); return p.done || (p.of && p.ticks === p.of); }).length;

// For the start screen (screens/list.js), per teacher:
//   current: a small line "🏠 Huiswerk van X · 2 dec · 1 van 3 gehaald" (+ the teacher's notes) and the rows
//   older:   "Vorige opdrachten", folded, at the bottom
// Which instrument a teacher's homework is for: set on the student (teacher screen), or else what its exercises are
// for (a groove → drums). It shows under that instrument and under "Alles"; also always when you don't have that
// instrument in your own list (so homework can never disappear) or when nothing tells.
function entryInstrument(e) {
  if (e.instrument) return e.instrument;
  const count = {};
  (e.homework[0] ? e.homework[0].exercises : []).forEach(x => { const m = moduleOf(x.kind); if (m) { const k = x.instrument || instrumentsOf(m)[0]; count[k] = (count[k] || 0) + 1; } });
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
}
const showsEntry = e => { const k = entryInstrument(e), tab = currentTab(); return !k || tab === "all" || tab === k || !myInstruments().includes(k); };
const visible = () => mine.filter(showsEntry);
function homeworkNow() {
  const out = [];
  visible().forEach(entry => {
    const [cur] = entry.homework, n = unread(entry, "student").length;
    if (!cur) return;
    out.push(el("div", { class: "hw-line" },
      "Huiswerk van ", el("span", { "data-notr": "" }, entry.teacherName || "je leraar"),
      el("span", { "data-notr": "" }, " · " + dateLabel(cur.date || cur.id) + " · "),
      el("span", null, goalsDone(entry, cur) + " van " + cur.exercises.length + " gehaald"),
      n ? el("span", { class: "badge inline", "aria-label": n + " nieuwe berichten" }, String(n)) : null));
    // what's left of lessons you paid ahead, or still to pay (only when the teacher shows it: screens/teacher.js)
    const bal = entry.balance;
    if (bal && Math.abs(bal.amount) >= 0.005) out.push(el("p", { class: "hw-balance" }, bal.amount > 0
      ? [el("span", null, "Tegoed: "), el("b", { "data-notr": "" }, eur(bal.amount)), bal.lessons ? el("span", null, " (" + bal.lessons + (bal.lessons === 1 ? " les" : " lessen") + ")") : null]
      : [el("span", null, "Nog te betalen: "), el("b", { "data-notr": "" }, eur(-bal.amount))]));
    // goals the teacher set (🎯 with a target tempo and a date)
    out.push(...goalCards(entry, false));
    // the teacher's points for every week, then this week's notes
    if ((entry.always || []).length) out.push(el("p", { class: "hw-always" }, icon("pin", 16), el("span", { "data-notr": "" }, entry.always.join(" · "))));
    if ((cur.notes || []).length) out.push(noteBlock(cur.notes));
    // the teacher's routine: the exercises in order, with a timer per step (screens/routine.js)
    const r = routineById(hwRoutineId(entry.id, cur.id));
    if (r) out.push(el("div", { class: "rrow hw-routine" },
      el("span", { class: "grow" },
        el("div", { class: "kicker" }, "Routine · " + r.steps.length + (r.steps.length === 1 ? " stap" : " stappen") + " · " + totalMin(r) + " min"),
        el("div", { class: "p", "data-notr": "" }, r.steps.map(stepTitle).join(" → "))),
      el("a", { class: "btn small primary", href: routineHref(r, 0), onclick: () => startStep(r, 0, true) }, "▶ Start")));
    cur.exercises.forEach((_, i) => out.push(exerciseRow(entry, cur, i, false, !out.some(x => x.classList && x.classList.contains("prow")))));
    // exercises from earlier homework you chose to keep practising (📌), until you can do them
    entry.homework.slice(1).forEach(h => h.exercises.forEach((_, i) => {
      const st = ((entry.progress[h.id] || {}).sections || {})[i] || {};
      if (st.pin && !st.done && h.exercises[i].verdict !== "ok") out.push(exerciseRow(entry, h, i, true));
    }));
  });
  return out;
}
function homeworkOlder() {
  const older = visible().flatMap(entry => entry.homework.slice(1).map(h => [entry, h]));
  if (!older.length) return null;
  const box = el("details", { class: "resting" }, el("summary", null, "Vorige opdrachten · " + older.length));
  older.forEach(([entry, h]) => {
    const d = el("details", { class: "song hw-old" }, el("summary", null,
      el("span", { "data-notr": "" }, dateLabel(h.date || h.id) + " · " + (h.title || "Huiswerk"))));
    let built = false;
    d.addEventListener("toggle", () => { if (d.open && !built) { built = true; d.append(el("div", { class: "song-body" },
      el("p", { class: "hint", style: "margin:0 0 8px" }, "Nog niet klaar met een oefening? Open ze en tik op 📌 Blijven oefenen: dan blijft ze bij Nu oefenen."),
      h.exercises.map((_, i) => exerciseRow(entry, h, i, true)))); } });
    box.append(d);
  });
  return box;
}
// a student without homework yet: one line, so they know it will come here
const homeworkEmpty = () => visible().filter(e => !e.homework.length).map(e => el("p", { class: "hint" },
  "Nog geen huiswerk van ", el("span", { "data-notr": "" }, e.teacherName || "je leraar"), ". Na je volgende les staat het hier."));

// #/berichten: every conversation with your teacher(s), newest first, unread ones marked (💬 at the top of the list).
// One row per exercise: its title, the homework date, who wrote last and how it starts. Tap → that exercise.
function inboxScreen() {
  app.className = "";
  app.append(el("div", { class: "top" },
    el("button", { class: "back small", onclick: () => { if (history.length > 1) history.back(); else location.hash = "#/"; } }, "← Terug"),
    el("h1", { class: "grow", style: "font-size:1.25em;margin:0" }, "Berichten")));
  const threads = [];
  mine.forEach(entry => {
    const by = {};
    (entry.messages || []).forEach(m => { (by[m.hw + "~" + m.ex] = by[m.hw + "~" + m.ex] || []).push(m); });
    Object.values(by).forEach(list => {
      const last = list[list.length - 1], hw = entry.homework.find(h => h.id === last.hw);
      threads.push({ entry, hw, last, fresh: unread(entry, "student", last.hw, last.ex).length });
    });
  });
  if (!threads.length) { app.append(el("p", { class: "empty" }, "Nog geen berichten. Onder elke huiswerkoefening kan je je leraar een vraag stellen of een opname sturen.")); return; }
  threads.sort((a, b) => (b.fresh > 0) - (a.fresh > 0) || b.last.at - a.last.at);
  threads.forEach(({ entry, hw, last, fresh }) => {
    const who = last.from === "teacher" ? entry.teacherName || "Leraar" : "Jij";
    const what = last.text || (last.clip ? "🎙️ Opname" : "");
    app.append(el(hw ? "a" : "div", { class: "prow", href: hw ? hwHref(entry.id, hw.id, last.ex) : null },
      el("span", { class: "grow" },
        el("div", { class: "kicker", "data-notr": "" }, (hw ? dateLabel(hw.date || hw.id) + " · " : "") + (entry.teacherName || "")),
        el("div", { class: "t" }, el("span", { "data-notr": "" }, last.exTitle || "Oefening"),
          fresh ? el("span", { class: "badge inline", "aria-label": fresh + " nieuwe berichten" }, String(fresh)) : null),
        el("div", { class: "p" }, el("b", { "data-notr": last.from === "teacher" ? "" : null }, who), ": ",
          el("span", { "data-notr": "" }, what.length > 80 ? what.slice(0, 80) + "…" : what))),
      hw ? el("span", { class: "go" }, icon("right", 16)) : null));
  });
}

// #/huiswerk/<sid>/<hid>/<i>: the normal practice screen, without editing, pinning or settings
function homeworkScreen(sid, hid, i) {
  const r = findExercise(sid, hid, i);
  if (!r) { app.append(el("p", { class: "error" }, "Deze oefening bestaat niet meer. ", el("a", { href: "#/" }, "Naar de lijst"))); return null; }
  const sec = { key: "main", title: r.item.title, text: "" };   // a free exercise's text is in the notes
  practiceScreen(r.item, sec, { hw: true, keep: r.entry.homework[0] && r.entry.homework[0].id !== hid });
  app.append(messageCard(r.entry, r.hw, i, "student", () => route(), { teacher: r.entry.teacherName }));
  markSeen(r.entry, "student", hid, i).catch(() => {});   // the "nieuw" labels stay until you leave this screen
  return r;
}

export { homeworkEmpty, homeworkNow, homeworkOlder, homeworkScreen, inboxScreen };
