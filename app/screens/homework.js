import { app, el, put } from "../core/dom.js";
import { dateLabel, exerciseProgress, findExercise, markSeen, mine, unread } from "../core/homework.js";
import { route } from "../router.js";
import { messageCard } from "./messages.js";
import { temposOf, kicker, secState } from "../core/state.js";
import { moduleOf, unitOf } from "../modules/index.js";
import { practiceScreen } from "./practice.js";

// ================= homework: the student's side =================
// On the list: "📚 Huiswerk van <teacher>" with the newest homework (older ones folded), each exercise a row that
// opens the normal practice screen (#/huiswerk/<sid>/<hid>/<i>). Data and saving: core/homework.js.
const hwHref = (sid, hid, i) => "#/huiswerk/" + encodeURIComponent(sid) + "/" + encodeURIComponent(hid) + "/" + i;

// one exercise: its number, what kind it is, the title (like the drum homework); the rest is on its practice screen
function exerciseRow(entry, hw, i) {
  const r = findExercise(entry.id, hw.id, i), it = r.item, st = secState(it, "main");
  const tempos = it.noTempos ? [] : temposOf(it, "main"), ticks = st.ticks || [];
  const m = moduleOf(it.kind), done = st.done || (tempos.length && tempos.every(t => ticks.includes(t)));
  const fresh = unread(entry, "student", hw.id, i).length;
  return el("a", { class: "prow hw-row", href: hwHref(entry.id, hw.id, i) },
    el("span", { class: "mark" + (done ? " done" : "") }, done ? "✓" : String(i + 1)),
    el("span", { class: "grow" },
      el("div", { class: "kicker", "data-notr": !m && it.type ? "" : null }, m ? kicker(it) : it.type || "Oefening"),
      el("div", { class: "t" }, el("span", { "data-notr": "" }, it.title)),
      fresh ? el("span", { class: "chip msg-new" }, "💬 nieuw antwoord") : null),
    el("span", { class: "go" }, "›"));
}
const goalsDone = (entry, hw) => hw.exercises.filter((_, i) => { const p = exerciseProgress(entry, hw, i); return p.done || (p.of && p.ticks === p.of); }).length;
function homeworkCard(entry, hw) {
  return put(el("section", { class: "card hw-card" }),
    el("div", { class: "kicker", "data-notr": "" }, dateLabel(hw.date || hw.id)),
    el("h3", { style: "margin:2px 0 2px", "data-notr": "" }, hw.title || "Huiswerk"),
    el("p", { class: "hint", style: "margin:0 0 10px" }, goalsDone(entry, hw) + " van " + hw.exercises.length + " doelen gehaald"),
    (hw.notes || []).length ? el("ul", { class: "hw-notes", "data-notr": "" }, hw.notes.map(n => el("li", null, n))) : null,
    hw.exercises.map((_, i) => exerciseRow(entry, hw, i)));
}
function homeworkSection() {
  if (!mine.length) return null;
  const wrap = el("div");
  mine.forEach(entry => {
    const [cur, ...older] = entry.homework;
    const n = unread(entry, "student").length;
    wrap.append(el("p", { class: "label" }, "Huiswerk van ", el("span", { "data-notr": "" }, entry.teacherName || "je leraar"),
      n ? el("span", { class: "badge inline", "aria-label": n + " nieuwe berichten" }, String(n)) : null));
    if (!cur) return wrap.append(el("p", { class: "empty" }, "Nog geen huiswerk. Na je volgende les staat het hier."));
    wrap.append(homeworkCard(entry, cur));
    // older homework: one folded line each, open it to see the exercises
    if (older.length) {
      const box = el("details", { class: "resting" }, el("summary", null, "Vorige opdrachten · " + older.length));
      older.forEach(h => {
        const d = el("details", { class: "song hw-old" }, el("summary", null,
          el("span", { "data-notr": "" }, dateLabel(h.date || h.id) + " · " + (h.title || "Huiswerk"))));
        let built = false;
        d.addEventListener("toggle", () => { if (d.open && !built) { built = true; d.append(el("div", { class: "song-body" }, h.exercises.map((_, i) => exerciseRow(entry, h, i)))); } });
        box.append(d);
      });
      wrap.append(box);
    }
  });
  return wrap;
}

// #/huiswerk/<sid>/<hid>/<i>: the normal practice screen, without editing, pinning or settings
function homeworkScreen(sid, hid, i) {
  const r = findExercise(sid, hid, i);
  if (!r) { app.append(el("p", { class: "error" }, "Deze oefening bestaat niet meer. ", el("a", { href: "#/" }, "Naar de lijst"))); return null; }
  const sec = { key: "main", title: r.item.title, text: "" };   // a free exercise's text is in the notes
  practiceScreen(r.item, sec, { hw: true });
  app.append(messageCard(r.entry, r.hw, i, "student", () => route(), { teacher: r.entry.teacherName }));
  markSeen(r.entry, "student", hid, i).catch(() => {});   // the "nieuw" labels stay until you leave this screen
  return r;
}

export { homeworkScreen, homeworkSection };
