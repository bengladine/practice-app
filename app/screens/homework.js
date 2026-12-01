import { app, el, put } from "../core/dom.js";
import { dateLabel, findExercise, markSeen, mine, unread } from "../core/homework.js";
import { route } from "../router.js";
import { messageCard } from "./messages.js";
import { temposOf, kicker, secState } from "../core/state.js";
import { moduleOf, unitOf } from "../modules/index.js";
import { practiceScreen } from "./practice.js";

// ================= homework: the student's side =================
// On the list: "📚 Huiswerk van <teacher>" with the newest homework (older ones folded), each exercise a row that
// opens the normal practice screen (#/huiswerk/<sid>/<hid>/<i>). Data and saving: core/homework.js.
const hwHref = (sid, hid, i) => "#/huiswerk/" + encodeURIComponent(sid) + "/" + encodeURIComponent(hid) + "/" + i;

function exerciseRow(entry, hw, i) {
  const r = findExercise(entry.id, hw.id, i), it = r.item, st = secState(it, "main");
  const tempos = it.noTempos ? [] : temposOf(it, "main"), ticks = st.ticks || [];
  const m = moduleOf(it.kind);
  return el("a", { class: "prow", href: hwHref(entry.id, hw.id, i) },
    el("span", { class: "grow" },
      el("div", { class: "kicker" }, (m ? m.icon + " " : "📝 ") + (m ? kicker(it) : it.type || "Oefening")),
      el("div", { class: "t" }, el("span", { "data-notr": "" }, it.title + (st.done ? " ✓" : "")),
        unread(entry, "student", hw.id, i).length ? el("span", { class: "chip msg-new", style: "margin-left:6px" }, "💬 nieuw antwoord") : null),
      it.goal ? el("div", { class: "p", "data-notr": "" }, "🎯 " + it.goal) : null,
      tempos.length ? el("div", { class: "p" }, tempos.join(" · ") + (unitOf(it) === "s" ? " s" : " bpm"),
        el("span", { class: "dots" }, tempos.map(t => el("i", { class: ticks.includes(t) ? "f" : "" })))) : null),
    el("span", { class: "go" }, "›"));
}
function homeworkCard(entry, hw) {
  return put(el("section", { class: "card hw-card" }),
    el("div", { class: "kicker", "data-notr": "" }, dateLabel(hw.date || hw.id)),
    el("h3", { style: "margin:2px 0 8px", "data-notr": "" }, hw.title || "Huiswerk"),
    (hw.notes || []).length ? el("ul", { class: "hw-notes", "data-notr": "" }, hw.notes.map(n => el("li", null, n))) : null,
    hw.exercises.map((_, i) => exerciseRow(entry, hw, i)));
}
function homeworkSection() {
  if (!mine.length) return null;
  const wrap = el("div");
  mine.forEach(entry => {
    const [cur, ...older] = entry.homework;
    const n = unread(entry, "student").length;
    wrap.append(el("p", { class: "label" }, "📚 Huiswerk van ", el("span", { "data-notr": "" }, entry.teacherName || "je leraar"),
      n ? el("span", { class: "badge inline", "aria-label": n + " nieuwe berichten" }, String(n)) : null));
    if (!cur) return wrap.append(el("p", { class: "empty" }, "Nog geen huiswerk. Na je volgende les staat het hier."));
    wrap.append(homeworkCard(entry, cur));
    if (older.length) {
      const box = el("details", { class: "resting" }, el("summary", null, "Eerder huiswerk · " + older.length));
      older.forEach(h => box.append(homeworkCard(entry, h)));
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
