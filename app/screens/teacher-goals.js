import { ask } from "../core/ask.js";
import { addDays, el, put, rid, toast, today, todayKey, ymd } from "../core/dom.js";
import { dateLabel, updateStudent } from "../core/homework.js";
import { icon } from "../core/icons.js";
import { route } from "../router.js";
import { field, overlay } from "./forms.js";
import { milestones } from "./goals.js";

// ================= goals a teacher sets for a student (🎯) =================
// "Mario fill at 135 bpm by 20 January": one homework exercise (by its title, so the copies given again in later
// homework count too), a start tempo, a target tempo and an end date. Progress is the best tempo the student got on
// it (ticked steps, "Lukt al op", or the teacher's "✓ Kan het" in the lesson), with milestones from start to target
// spread over the weeks (screens/goals.js milestones), so both see whether it's on schedule.
// Stored on the student entry (the teacher writes it, both read it): goals: [{id, title, ex, from, target, start, end,
// done?}]. Shown on the teacher's student page (to edit) and above the student's homework.
const DAY = 864e5;
const parse = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
const between = (a, b) => Math.round((b - a) / DAY);
const norm = s => String(s || "").trim().toLowerCase();
const goalsOf = e => e.goals || [];
const activeGoals = e => goalsOf(e).filter(g => !g.done);

// every exercise of this student with the goal's title: [{hw, i, ex, p (their progress)}]
const matches = (e, title) => e.homework.flatMap(h => h.exercises.map((ex, i) => ({ hw: h, i, ex, p: ((e.progress[h.id] || {}).sections || {})[i] || {} })))
  .filter(m => norm(m.ex.title) === norm(title));
// the best tempo so far: ticked steps, "Lukt al op", and the steps of an exercise the teacher said they can do
function bestTempo(e, g) {
  let best = 0;
  matches(e, g.ex).forEach(({ ex, p }) => {
    const tempos = (p.tempos && p.tempos.length ? p.tempos : ex.tempos) || [];
    (p.ticks || []).forEach(t => { best = Math.max(best, t); });
    if (p.reached && p.reached.bpm) best = Math.max(best, p.reached.bpm);
    if (ex.verdict === "ok" && tempos.length) best = Math.max(best, ...tempos);
  });
  return best;
}
const bar = (frac, cls) => el("div", { class: "gbar" + (cls ? " " + cls : "") }, el("i", { style: "width:" + Math.round(Math.max(0, Math.min(1, frac)) * 100) + "%" }));
const fmt = d => dateLabel(ymd(d));

// the card; teacher: with ✏️ and, once reached, "✓ Afronden"
function goalCard(e, g, teacher) {
  const start = parse(g.start), end = parse(g.end), total = Math.max(1, between(start, end)), gone = between(start, today);
  const left = between(today, end), weeksLeft = Math.ceil(left / 7);
  const best = bestTempo(e, g), span = g.target - g.from, reached = best >= g.target;
  const card = el("section", { class: "card goal" },
    el("div", { class: "goal-head" },
      el("span", { class: "tile" }, icon("target", 22)),
      el("span", { class: "grow" },
        el("div", { class: "kicker" }, teacher ? "Doel voor " : "Doel van ", el("span", { "data-notr": "" }, teacher ? e.name : e.teacherName || "je leraar")),
        el("div", { class: "t", "data-notr": "" }, g.title)),
      teacher ? el("button", { class: "small ghost", title: "Bewerken", "aria-label": "Bewerken", onclick: () => goalForm(e, g) }, icon("edit", 18)) : null));
  const timeTxt = gone < 0 ? "Begint op " + fmt(start) : left > 13 ? "Nog " + weeksLeft + " weken · tot " + fmt(end)
    : left > 1 ? "Nog " + left + " dagen · tot " + fmt(end) : left === 1 ? "Nog 1 dag · tot morgen" : left === 0 ? "Vandaag is de laatste dag" : "De tijd is om";
  put(card, el("div", { class: "goal-line" }, el("span", null, "Tijd"), el("span", { class: "hint" }, timeTxt)), bar(gone / total));
  // where they are, and the milestone due now (the last one whose date has passed)
  const ms = milestones(g.from, g.target, g.start, g.end);
  const dueAt = k => addDays(start, Math.round(total * (ms.length < 2 ? 1 : k / (ms.length - 1))));
  let due = 0;
  ms.forEach((m, k) => { if (dueAt(k) <= today) due = k; });
  const behind = !reached && gone >= 0 && left >= 0 && best < ms[due] && ms[due] > g.from;
  put(card, el("div", { class: "goal-line" }, el("span", null, "Tempo"),
      el("span", { class: "hint" }, (best ? "nu " + best : "nog niets afgevinkt") + " · doel " + g.target + " bpm")),
    bar(span > 0 ? (best - g.from) / span : reached ? 1 : 0, reached ? "ok" : behind ? "behind" : ""),
    el("div", { class: "hint", style: "margin:4px 0 0", "data-notr": "" }, "🥁 " + g.ex + " · " + ms.join(" → ") + " bpm"));
  if (reached) {
    card.append(el("div", { class: "celebrate" }, "🎯 Doel bereikt! Goed gedaan."));
    if (teacher) card.append(el("div", { class: "row", style: "margin:10px 0 0" },
      el("button", { class: "small primary", onclick: () => saveGoal(e, Object.assign({}, g, { done: todayKey })) }, "✓ Afronden"),
      el("button", { class: "small", onclick: () => goalForm(e, g) }, "Hoger mikken")));
  } else if (left < 0) {
    card.append(el("p", { class: "goal-plan behind" }, teacher ? "De tijd is om. Geef meer tijd of rond het af." : "De tijd is om. Bespreek het met je leraar."));
    if (teacher) card.append(el("div", { class: "row", style: "margin:6px 0 0" },
      el("button", { class: "small primary", onclick: () => saveGoal(e, Object.assign({}, g, { end: ymd(addDays(today, 30)) })) }, "+ 1 maand"),
      el("button", { class: "small", onclick: () => saveGoal(e, Object.assign({}, g, { done: todayKey })) }, "Afronden")));
  } else if (gone >= 0) {
    const next = ms[due + 1] != null ? [ms[due + 1], dueAt(due + 1)] : null;
    card.append(el("p", { class: "goal-plan" + (behind ? " behind" : "") },
      behind ? "Iets achter op schema: haal nu " + ms[due] + " bpm." : next ? "Op schema ✓ Volgende stap: " + next[0] + " bpm, rond " + fmt(next[1]) + "." : "Op schema ✓ Nu nog " + g.target + " bpm."));
  }
  return card;
}
// the active goals as cards (+ finished ones folded, for the teacher)
function goalCards(e, teacher) {
  const out = activeGoals(e).map(g => goalCard(e, g, teacher));
  const done = goalsOf(e).filter(g => g.done);
  if (teacher && done.length) {
    const box = el("details", { class: "resting" }, el("summary", null, "Afgeronde doelen · " + done.length));
    done.forEach(g => box.append(el("div", { class: "rrow" },
      el("span", { class: "tile" }, icon("target", 20)),
      el("span", { class: "grow" }, el("div", { class: "t", "data-notr": "" }, g.title), el("div", { class: "p" }, "Afgerond op " + dateLabel(g.done))),
      el("button", { class: "small", title: "Bewerken", onclick: () => goalForm(e, g) }, "✏️"))));
    out.push(box);
  }
  return out;
}

async function saveGoals(e, list) {
  try { await updateStudent(e.id, { goals: list }); e.goals = list; route(); }
  catch (err) { toast("Opslaan mislukt: " + (err.code || err.message)); }
}
const saveGoal = (e, g) => saveGoals(e, goalsOf(e).some(x => x.id === g.id) ? goalsOf(e).map(x => x.id === g.id ? g : x) : goalsOf(e).concat(g));

// make / edit: which exercise, from which tempo to which, by when
function goalForm(e, g0) {
  const titles = [];
  e.homework.forEach(h => h.exercises.forEach(x => { if (x.title && !titles.some(t => norm(t) === norm(x.title))) titles.push(x.title); }));
  if (!titles.length) return toast("Geef eerst huiswerk: een doel hoort bij een oefening uit het huiswerk.");
  const g = g0 || {};
  const ex = el("select", null, titles.map(t => el("option", { value: t, selected: norm(t) === norm(g.ex) }, t)));
  if (g.ex && !titles.some(t => norm(t) === norm(g.ex))) ex.append(el("option", { value: g.ex, selected: true }, g.ex));
  const title = el("input", { value: g.title || "", placeholder: "bv. Mario fill vlot op 135 bpm" });
  const from = el("input", { type: "number", min: 20, max: 400, value: g.from || "" });
  const target = el("input", { type: "number", min: 20, max: 400, value: g.target || "" });
  const end = el("input", { type: "date", value: g.end || ymd(addDays(today, 56)) });
  // a new goal: the tempos of the chosen exercise as a start (where they are now → its highest step)
  const suggest = () => {
    if (g0) return;
    const m = matches(e, ex.value), tempos = m.flatMap(x => (x.p.tempos && x.p.tempos.length ? x.p.tempos : x.ex.tempos) || []);
    const best = bestTempo(e, { ex: ex.value });
    from.value = best || (tempos.length ? Math.min(...tempos) : 60);
    target.value = tempos.length ? Math.max(...tempos) : (+from.value || 60) + 30;
    title.placeholder = ex.value + " op " + target.value + " bpm";
  };
  ex.onchange = suggest;
  suggest();
  const save = () => {
    const f = Math.round(+from.value), t = Math.round(+target.value);
    if (!(f >= 20 && t >= 20 && f <= 400 && t <= 400)) return toast("Vul een start- en doeltempo in");
    if (t <= f) return toast("Het doeltempo moet hoger zijn dan het starttempo");
    if (!end.value || end.value <= todayKey) return toast("Kies een einddatum na vandaag");
    const goal = Object.assign({}, g, { id: g.id || rid(), ex: ex.value, title: title.value.trim() || ex.value + " op " + t + " bpm",
      from: f, target: t, start: g.start || todayKey, end: end.value });
    if (g0 && g0.done && t > g0.target) delete goal.done;   // "Hoger mikken": it's on again
    ov.remove(); saveGoal(e, goal);
  };
  const del = async () => { if (!(await ask("Doel ‘" + g.title + "’ verwijderen?", { yes: "Verwijderen", danger: true }))) return; ov.remove(); saveGoals(e, goalsOf(e).filter(x => x.id !== g.id)); };
  const ov = overlay((g0 ? "Doel bewerken" : "Nieuw doel") + " · " + e.name,
    field("Oefening", ex, "Telt ook als je ze later opnieuw meegeeft."),
    el("div", { class: "grid2" }, field("Van (bpm)", from), field("Naar (bpm)", target)),
    field("Tegen", end), field("Titel", title),
    el("p", { class: "hint" }, "Je leerling ziet dit doel boven het huiswerk, met hoe ver die al staat en of het op schema zit."),
    el("div", { class: "row", style: "margin-top:16px" },
      el("button", { class: "primary", onclick: save }, g0 ? "Opslaan" : "Doel geven"),
      el("button", { onclick: () => ov.remove() }, "Annuleren"),
      g0 ? el("button", { class: "ghost", style: "margin-inline-start:auto;color:#b3261e", onclick: del }, "🗑 Verwijderen") : null));
}

export { activeGoals, goalCards, goalForm };
