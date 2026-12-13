import { addDays, el, put, rid, slug, toast, today, todayKey, ymd } from "../core/dom.js";
import { after, confetti, mark, pop, take } from "../core/fx.js";
import { icon } from "../core/icons.js";
import { lang, locale } from "../core/i18n.js";
import { INSTRUMENTS, currentTab, instrumentOf, myInstruments, shows } from "../core/instruments.js";
import { meta, practiceHref, reload, secState, songs, temposOf } from "../core/state.js";
import { store } from "../core/store.js";
import { partsOf } from "../guitar/tab.js";
import { MODULES, instrumentsOf, isDrill, moduleOf, unitOf } from "../modules/index.js";
import { route } from "../router.js";
import { field, overlay } from "./forms.js";
import { stepTarget, stepTitle } from "./routine.js";
import { practised } from "./celebrate.js";

// ================= goals (🎯 Doelen) =================
// A goal is something you want to reach by a date ("150 bpm in 4/4 by March"), with a plan: exercises on fixed
// weekdays ("Tuesday: double strokes, 10 min"). Seeing the end of the tunnel keeps you going.
// With a target tempo the plan spreads the way there over the weeks: the tempo ladder of every exercise that counts
// for the tempo becomes the milestones (start → target), each due at its own date, so the card can say what's up
// this week and whether you're on schedule. Reached = every such exercise has the target ticked.
// Stored in the user's folder doc: meta.goals = [{ id, title, ins, target, from, start, end,
//   steps: [{ song, part, days: [0..6, Monday = 0], min, plan }], log: { "yyyy-mm-dd": ["song|part", …] },
//   reached (day), done (day) }].
// Practising a planned part (a tempo ticked, a clean run… see core/state.js setSec) ticks it for today by itself.

const WD = ["ma", "di", "wo", "do", "vr", "za", "zo"];
const DAY = 864e5;
const wdOf = d => (d.getDay() + 6) % 7;
const parse = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
const between = (a, b) => Math.round((b - a) / DAY);
const goalsOf = () => meta.goals || [];
const stepKey = st => st.song + "|" + st.part;
const fmtDate = d => d.toLocaleDateString(locale(), { day: "numeric", month: "short" });

async function saveGoals(list, quiet) {
  meta.goals = list;
  if (!quiet) route();
  try { await store.saveMeta({ goals: list }); } catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
}

// ---- the plan ----
// does this step count for the target tempo (an exercise measured in bpm, not in seconds)
const countsForTempo = (g, st) => { const t = stepTarget(st); return !!(g.target && st.plan !== false && t && !t[0].hw && unitOf(t[0]) === "bpm"); };
// the milestones from start to target tempo: about one every two weeks (3 to 8), on round numbers
function milestones(from, target, start, end) {
  const weeks = Math.max(1, Math.ceil(between(parse(start), parse(end)) / 7));
  const span = target - from, r = Math.abs(span) >= 40 ? 5 : Math.abs(span) >= 12 ? 2 : 1;
  // a step of at least 2 bpm: a small gap gets fewer milestones
  const n = Math.max(2, Math.min(8, Math.round(weeks / 2) + 1, Math.floor(Math.abs(span) / 2) + 1));
  const out = [];
  for (let i = 0; i < n; i++) out.push(i === 0 ? from : i === n - 1 ? target : Math.round((from + span * i / (n - 1)) / r) * r);
  return [...new Set(out)];
}
// when each milestone is due: spread evenly from the start to the end date
const dueOf = (g, i, n) => addDays(parse(g.start), Math.round(between(parse(g.start), parse(g.end)) * (n < 2 ? 1 : i / (n - 1))));
// the best tempo you ticked on a step's part
const bestOf = st => { const t = stepTarget(st); return t ? Math.max(0, ...((secState(t[0], t[1].key).ticks) || [])) : 0; };
// where you are on the tempo: { low: the lowest best of the steps that count (they all have to get there; 0 = one
// not ticked yet), shown: the lowest that has a tick, frac: the average way from start to target (for the bar) }
function tempoNow(g) {
  const bs = g.steps.filter(st => countsForTempo(g, st)).map(bestOf);
  if (!bs.length) return null;
  const ticked = bs.filter(Boolean), span = g.target - g.from;
  const frac = bs.reduce((a, b) => a + (span > 0 ? Math.max(0, Math.min(1, (b - g.from) / span)) : b >= g.target ? 1 : 0), 0) / bs.length;
  return { low: Math.min(...bs), shown: ticked.length ? Math.min(...ticked) : 0, frac };
}
// the milestone that's due now (the last one whose date has passed) and the next one
function schedule(g) {
  const ms = milestones(g.from, g.target, g.start, g.end), el2 = between(parse(g.start), today);
  let due = 0;
  ms.forEach((m, i) => { if (between(parse(g.start), dueOf(g, i, ms.length)) <= el2) due = i; });
  return { ms, due: ms[due], next: ms[due + 1] != null ? [ms[due + 1], dueOf(g, due + 1, ms.length)] : null };
}
// planned days from the start up to (and including) a day, and how many of those were ticked
function adherence(g, upto) {
  let planned = 0, done = 0;
  const end = parse(g.end) < upto ? parse(g.end) : upto;
  for (let d = parse(g.start); d <= end; d = addDays(d, 1)) {
    const k = ymd(d), log = (g.log || {})[k] || [];
    g.steps.forEach(st => { if ((st.days || []).includes(wdOf(d))) { planned++; if (log.includes(stepKey(st))) done++; } });
  }
  return { planned, done };
}
const todaySteps = g => g.steps.filter(st => (st.days || []).includes(wdOf(today)));
const isActive = g => !g.done;

// a planned part was practised (core/state.js): tick it for today in every goal that has it today, quietly
function practisedPart(songId, part) {
  const key = songId + "|" + part;
  let changed = false;
  const list = goalsOf().map(g => {
    if (!isActive(g) || g.start > todayKey) return g;
    if (!todaySteps(g).some(st => stepKey(st) === key)) return g;
    const log = Object.assign({}, g.log), day = log[todayKey] || [];
    if (day.includes(key)) return g;
    log[todayKey] = day.concat(key); changed = true;
    return Object.assign({}, g, { log });
  });
  if (changed) saveGoals(list, true);
}
function toggleToday(g, st) {
  const key = stepKey(st), log = Object.assign({}, g.log), day = log[todayKey] || [], on = !day.includes(key);
  log[todayKey] = on ? day.concat(key) : day.filter(x => x !== key);
  if (on) { mark("gstep:" + g.id + ":" + key); practised(); }
  saveGoals(goalsOf().map(x => x.id === g.id ? Object.assign({}, x, { log }) : x));
}

// ---- on the list ----
// finishing: with "Ongedaan maken" for a few seconds; a finished goal can be opened again (its row, or the form)
const setDone = (g, day) => saveGoals(goalsOf().map(x => x.id === g.id ? Object.assign({}, x, { done: day }) : x));
function finishGoal(g) {
  setDone(g, todayKey);
  const t = toast("✓ Doel afgerond", 6000);
  t.classList.add("toast-act");
  t.append(el("button", { type: "button", class: "small", onclick: () => { t.remove(); setDone(g, null); } }, "Ongedaan maken"));
}
function reopenGoal(g) {
  setDone(g, null);
  toast("Doel staat weer open");
}

function goalsSection() {
  const shown = g => { const its = g.steps.map(stepTarget).filter(Boolean); return its.length ? its.some(([it]) => shows(it)) : true; };
  const active = goalsOf().filter(g => isActive(g) && shown(g)), done = goalsOf().filter(g => !isActive(g) && shown(g));
  if (!active.length && !done.length) return null;
  const wrap = el("div");
  if (active.length) wrap.append(el("p", { class: "label" }, active.length === 1 ? "Mijn doel" : "Mijn doelen"));
  active.forEach(g => wrap.append(goalCard(g)));
  if (done.length) {
    const box = el("details", { class: "resting" }, el("summary", null, "Afgeronde doelen · " + done.length));
    done.forEach(g => box.append(el("div", { class: "rrow" },
      el("span", { class: "tile" }, icon("target", 20)),
      el("span", { class: "grow" }, el("div", { class: "t", "data-notr": "" }, g.title),
        el("div", { class: "p" }, (g.reached ? "🎯 Bereikt op " : "Afgerond op ") + fmtDate(parse(g.reached || g.done)))),
      el("button", { class: "small", onclick: () => reopenGoal(g) }, "↺ Heropenen"),
      el("button", { class: "small", title: "Bewerken", "aria-label": "Bewerken", onclick: () => goalForm(g) }, "✏️"))));
    wrap.append(box);
  }
  return wrap;
}

function bar(frac, cls) {
  return el("div", { class: "gbar" + (cls ? " " + cls : "") }, el("i", { style: "width:" + Math.round(Math.max(0, Math.min(1, frac)) * 100) + "%" }));
}

function goalCard(g) {
  const start = parse(g.start), end = parse(g.end), total = Math.max(1, between(start, end)), gone = between(start, today);
  const left = between(today, end), weeksLeft = Math.ceil(left / 7);
  const card = el("section", { class: "card goal" });
  // the head: what, until when
  put(card, el("div", { class: "goal-head" },
    el("span", { class: "tile" }, icon("target", 22)),
    el("span", { class: "grow" },
      el("div", { class: "kicker" }, "Doel" + (g.ins && INSTRUMENTS[g.ins] && myInstruments().length > 1 ? " · " + INSTRUMENTS[g.ins].name : "")),
      el("div", { class: "t", "data-notr": "" }, g.title)),
    el("button", { class: "small ghost", title: "Bewerken", "aria-label": "Bewerken", onclick: () => goalForm(g) }, icon("edit", 18))));
  // time: how far along, how long still
  const timeTxt = gone < 0 ? "Begint op " + fmtDate(start) : left > 13 ? "Nog " + weeksLeft + " weken · tot " + fmtDate(end)
    : left > 1 ? "Nog " + left + " dagen · tot " + fmtDate(end) : left === 1 ? "Nog 1 dag · tot morgen" : left === 0 ? "Vandaag is de laatste dag" : "De tijd is om";
  put(card, el("div", { class: "goal-line" }, el("span", null, "Tijd"), el("span", { class: "hint" }, timeTxt)), bar(gone / total));
  // tempo: where you are, what's due this week, on schedule or not
  const now = tempoNow(g);
  let reached = false;
  if (g.target && now != null) {
    const sc = schedule(g);
    reached = now.low >= g.target;
    const behind = !reached && gone >= 0 && left >= 0 && now.low < sc.due && sc.due > g.from;
    put(card, el("div", { class: "goal-line" }, el("span", null, "Tempo"),
        el("span", { class: "hint" }, (now.shown ? "nu " + now.shown : "nog niets afgevinkt") + " · doel " + g.target + " bpm")),
      bar(now.frac, reached ? "ok" : behind ? "behind" : ""),
      reached || left < 0 ? null : el("p", { class: "goal-plan" + (behind ? " behind" : "") },
        behind ? "Iets achter op schema: haal nu " + sc.due + " bpm." : sc.next ? "Op schema ✓ Volgende stap: " + sc.next[0] + " bpm, rond " + fmtDate(sc.next[1]) + "." : "Op schema ✓ Nu nog " + g.target + " bpm."));
  }
  // reached: once, confetti; then you can close it
  if (reached && !g.reached) {
    g.reached = todayKey; mark("goal:" + g.id);
    saveGoals(goalsOf().map(x => x.id === g.id ? Object.assign({}, x, { reached: todayKey }) : x), true);
  }
  if (reached || g.reached) {
    const msg = el("div", { class: "celebrate" }, "🎯 Doel bereikt! Goed gedaan.");
    card.append(msg, el("div", { class: "row", style: "margin:10px 0 0" },
      el("button", { class: "small primary", onclick: () => finishGoal(g) }, "✓ Afronden"),
      el("button", { class: "small", onclick: () => goalForm(g) }, "Hoger mikken")));
    if (take("goal:" + g.id)) after(() => { pop(msg, .6); confetti(msg, true); });
    return card;
  }
  if (left < 0) {
    card.append(el("p", { class: "goal-plan behind" }, "De tijd is om. Bijna? Geef jezelf wat meer tijd."),
      el("div", { class: "row", style: "margin:6px 0 0" },
        el("button", { class: "small primary", onclick: () => saveGoals(goalsOf().map(x => x.id === g.id ? Object.assign({}, x, { end: ymd(addDays(today, 30)) }) : x)) }, "+ 1 maand"),
        el("button", { class: "small", onclick: () => finishGoal(g) }, "Afronden")));
    return card;
  }
  // this week: one dot per day (planned, done, today), and how many planned sessions you did so far
  const monday = addDays(today, -wdOf(today));
  const week = el("div", { class: "gweek" });
  WD.forEach((nm, i) => {
    const d = addDays(monday, i), k = ymd(d), plan = g.steps.filter(st => (st.days || []).includes(i));
    const inRange = d >= start && d <= end, log = (g.log || {})[k] || [];
    const all = plan.length && plan.every(st => log.includes(stepKey(st)));
    week.append(el("span", { class: "gday" + (k === todayKey ? " today" : "") + (plan.length && inRange ? " plan" : "") + (all && inRange ? " on" : "") + (d < today && plan.length && !all && inRange ? " miss" : "") },
      nm, el("b", null, all && inRange ? icon("check", 12) : plan.length && inRange ? String(plan.length) : "·")));
  });
  const ad = adherence(g, addDays(today, -1));
  card.append(el("div", { class: "goal-line", style: "margin-top:12px" }, el("span", null, "Deze week"),
    ad.planned ? el("span", { class: "hint" }, ad.done + " van " + ad.planned + " keer gedaan") : null), week);
  // today: the planned exercises, each to open (▶) and to tick
  const tod = gone >= 0 ? todaySteps(g) : [];
  if (tod.length) {
    const log = (g.log || {})[todayKey] || [];
    card.append(el("p", { class: "label", style: "margin:14px 0 6px" }, "Vandaag"));
    tod.forEach(st => {
      const t = stepTarget(st), on = log.includes(stepKey(st));
      const best = countsForTempo(g, st) ? bestOf(st) : null;
      const tick = el("button", { class: "small gtick" + (on ? " on" : ""), "aria-label": on ? "Gedaan" : "Afvinken", title: on ? "Gedaan" : "Afvinken", onclick: () => toggleToday(g, st) }, icon("check", 16));
      if (take("gstep:" + g.id + ":" + stepKey(st))) after(() => pop(tick));
      card.append(el("div", { class: "gstep" + (on ? " on" : "") },
        t ? el("a", { class: "grow", href: practiceHref(t[0], t[1]) },
          el("div", { class: "t", "data-notr": !isDrill(t[0]) }, stepTitle(st)),
          el("div", { class: "p" }, (st.min || 10) + " min" + (best != null ? " · " + (best ? "beste " + best + " bpm" : "tempo-trap: " + temposOf(t[0], t[1].key).join(" · ")) : "")))
          : el("span", { class: "grow" }, el("div", { class: "t" }, stepTitle(st)), el("div", { class: "p" }, "Deze oefening bestaat niet meer")),
        tick));
    });
  } else if (gone >= 0 && g.steps.length) {
    const nextDay = [1, 2, 3, 4, 5, 6, 7].map(n => addDays(today, n)).find(d => d <= end && g.steps.some(st => (st.days || []).includes(wdOf(d))));
    card.append(el("p", { class: "hint", style: "margin:12px 0 0" }, "Vandaag niets gepland voor dit doel." + (nextDay ? " Volgende keer: " + WD[wdOf(nextDay)] + "." : "")));
  } else if (!g.steps.length) card.append(el("p", { class: "hint", style: "margin:12px 0 0" }, "Nog geen oefeningen gepland. Tik op ✏️ om ze toe te voegen."));
  return card;
}

// ---- suggestions: exercises to reach a tempo, per instrument ----
// [kind, fields over the form's defaults, weekdays, minutes]; the target tempo becomes the item's own bpm where it has one
const IDEAS = {
  drums: [["rudiment", { rud: "single" }, [0, 2, 4], 10], ["rudiment", { rud: "double" }, [1, 3], 10], ["rudiment", { rud: "paradiddle" }, [5], 10]],
  guitar: [["toonladder", { type: "pentmin" }, [0, 2, 4], 10], ["strumpatroon", {}, [1, 3], 10]],
  bass: [["toonladder", {}, [0, 2, 4], 10], ["baslijn", {}, [1, 3], 10]],
  ukulele: [["ukeakkoorden", {}, [0, 2, 4], 10], ["strumpatroon", {}, [1, 3], 10]],
  piano: [["pianoladder", {}, [0, 2, 4], 10], ["pianoakkoorden", {}, [1, 3], 10]],
  organ: [["pianoladder", {}, [0, 2, 4], 10], ["pianoakkoorden", {}, [1, 3], 10]],
  cello: [["celloladder", {}, [0, 2, 4], 10], ["strijken", {}, [1, 3], 10]],
  voice: [["inzingen", {}, [0, 1, 2, 3, 4], 10]]
};
// a new item from a module's form with its defaults (+ the fields above), as the form would save it; null if it can't
function makeItem(kind, over, ins, target) {
  const m = moduleOf(kind);
  if (!m || !instrumentsOf(m).includes(ins)) return null;
  try {
    const s = Object.assign({}, over, target ? { bpm: target } : {});
    const d = m.form(s, el("div"), ins).read();
    if (!d) return null;
    const data = Object.assign({ kind: m.kind }, d, over, target && d.bpm != null ? { bpm: target } : {});
    if (m.instruments) data.instrument = ins;
    data.title = m.title(data);
    return data;
  } catch (e) { console.warn("goal idea:", kind, e); return null; }
}
function ideasFor(ins, target) {
  let list = (IDEAS[ins] || []).map(([k, o, days, min]) => [makeItem(k, o, ins, target), days, min]);
  // an instrument without a list: its first two exercises that are measured in bpm
  if (!list.length) list = MODULES.filter(m => instrumentsOf(m).includes(ins) && (m.unit || "bpm") === "bpm").slice(0, 2)
    .map((m, i) => [makeItem(m.kind, {}, ins, target), i ? [1, 3] : [0, 2, 4], 10]);
  return list.filter(([d]) => d);
}

// ---- a new exercise from inside the goal form: a module's own form, or a free one (a name and a note) ----
// done(data) gets it as the module would save it; it becomes your own item when the goal is saved (like a ✨ one)
function newExercise(ins, done) {
  const label = m => (m.labels && m.labels[ins]) || m.addLabel;
  const kinds = MODULES.filter(m => instrumentsOf(m).includes(ins));
  const row = (ov, ok) => el("div", { class: "row" },
    el("button", { class: "primary", onclick: ok }, "Toevoegen"),
    el("button", { onclick: () => ov().remove() }, "Annuleren"));
  const freeForm = () => {
    const name = el("input", { maxlength: 120, placeholder: "bv. Dubbele bas in 16den" });
    const notes = el("input", { placeholder: "bv. op het pad, met de metronoom" });
    const ov = overlay("Nieuw: vrije oefening", field("Naam", name), field("Notities", notes), row(() => ov, () => {
      const t = name.value.trim();
      if (!t) return toast("Geef de oefening een naam");
      ov.remove();
      done({ kind: "oefening", title: t.slice(0, 120), artist: "", notes: notes.value.trim(), files: [], instrument: ins });
    }));
    name.focus();
  };
  const moduleForm = m => {
    const preview = el("div", { class: "fb-wrap", style: "margin:4px 0 12px" });
    const { content, read } = m.form({}, preview, ins);
    const ov = overlay("Nieuw: " + m.formName, ...content, row(() => ov, () => {
      const d = read();
      if (!d) return toast(m.emptyMessage);
      const data = Object.assign({ kind: m.kind }, d);
      delete data._ask; delete data._new;
      if (m.instruments) data.instrument = ins;
      data.title = m.title(data);
      ov.remove();
      done(data);
    }));
  };
  const pick = overlay("Nieuwe oefening",
    el("p", { class: "hint", style: "margin-top:0" }, "Ze komt bij je oefeningen zodra je het doel bewaart."),
    el("div", { class: "goal-kinds" },
      el("button", { type: "button", onclick: () => { pick.remove(); freeForm(); } }, "📝 Vrije oefening"),
      kinds.map(m => el("button", { type: "button", onclick: () => { pick.remove(); moduleForm(m); } }, label(m)))),
    el("div", { class: "row" }, el("button", { onclick: () => pick.remove() }, "Annuleren")));
}

// ---- make / edit a goal ----
function goalForm(g0) {
  const g = g0 ? JSON.parse(JSON.stringify(g0)) : null;
  const tab = currentTab();
  let ins = g && g.ins || (tab !== "all" ? tab : myInstruments()[0]) || "guitar";
  const steps = g ? g.steps.map(x => Object.assign({}, x)) : [];
  const title = el("input", { value: g ? g.title : "", maxlength: 120, placeholder: "bv. 150 bpm in 4/4, of Hotel California spelen" });
  const target = el("input", { type: "number", min: 20, max: 400, value: g && g.target || "", placeholder: "bv. 150" });
  const from = el("input", { type: "number", min: 20, max: 400, value: g && g.from || "", placeholder: "automatisch" });
  const startIn = el("input", { type: "date", value: g ? g.start : todayKey });
  const endIn = el("input", { type: "date", value: g ? g.end : ymd(addDays(today, 91)) });
  const insSel = el("select");
  myInstruments().forEach(k => insSel.append(el("option", { value: k, selected: k === ins }, INSTRUMENTS[k].name)));
  insSel.onchange = () => { ins = insSel.value; draw(); };
  // how long: 1, 2, 3 or 6 months from the start (the dates themselves are behind "Aanpassen")
  const lenBar = el("div", { class: "goal-len", role: "group", "aria-label": "Hoe lang?" });
  const months = n => { const s = parse(startIn.value || todayKey); s.setMonth(s.getMonth() + n); return ymd(s); };
  const drawLen = () => lenBar.querySelectorAll("button").forEach(b => { const on = endIn.value === months(+b.dataset.n); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
  [[1, "1 mnd"], [2, "2 mnd"], [3, "3 mnd"], [6, "6 mnd"]].forEach(([n, t]) => lenBar.append(el("button", { type: "button", class: "small", "data-n": n, onclick: () => {
    endIn.value = months(n); drawPlan();
  } }, t)));
  const list = el("div", { class: "goal-steps" });
  // "Aanpassen": the dates, the days and minutes per exercise, the tempo steps
  const adv = el("div", { class: "goal-adv", hidden: true });
  const advList = el("div", { class: "rsteps" });
  const plan = el("span", { class: "grow" });
  const advBtn = el("button", { type: "button", class: "linkish", "aria-expanded": "false", onclick: () => {
    adv.hidden = !adv.hidden; advBtn.setAttribute("aria-expanded", String(!adv.hidden)); advBtn.textContent = adv.hidden ? "Aanpassen" : "Sluiten";
  } }, "Aanpassen");
  const milestonesLine = el("p", { class: "hint" });

  const value = st => st.song ? stepKey(st) : st.make ? "new:" + st.make.title : "";
  const partSelect = st => {
    const x = el("select");
    if (st.make) x.append(el("option", { value: value(st), selected: true }, "✨ Nieuw: " + st.make.title));
    x.append(el("option", { value: "", selected: !st.song && !st.make }, "Kies een oefening…"));
    const opt = (it, sec) => el("option", { value: it.id + "|" + sec.key, selected: it.id + "|" + sec.key === value(st) },
      isDrill(it) || sec.key === "geheel" || partsOf(it).length < 2 ? it.title : it.title + " · " + sec.title);
    const mine = songs.filter(it => instrumentOf(it) === ins);
    const drills = mine.filter(isDrill), rest = mine.filter(it => !isDrill(it));
    if (drills.length) { const og = el("optgroup", { label: INSTRUMENTS[ins].modules }); drills.forEach(d => og.append(opt(d, partsOf(d)[0]))); x.append(og); }
    rest.forEach(it => { const og = el("optgroup", { label: (it.kind === "oefening" ? "Oefening · " : "") + it.title }); partsOf(it).forEach(sec => og.append(opt(it, sec))); x.append(og); });
    // a step for another instrument stays as it is
    if (st.song && !x.querySelector("option[selected]")) x.append(el("option", { value: value(st), selected: true }, stepTitle(st)));
    return x;
  };
  // one text per day, so each is translated
  const daysText = st => (st.days || []).length ? (st.days.length === 7 ? el("span", null, "elke dag") : st.days.flatMap((d, i) => [i ? " · " : null, el("span", null, WD[d])]).filter(Boolean)) : el("span", null, "geen dagen");
  const draw = () => {
    list.textContent = ""; advList.textContent = "";
    if (!steps.length) list.append(el("p", { class: "hint" }, "Nog geen oefeningen. Kies er een van jou of maak een nieuwe."));
    steps.forEach((st, i) => {
      const picker = partSelect(st);
      picker.onchange = () => {
        if (!picker.value || picker.value.startsWith("new:")) { if (!picker.value) { delete st.song; delete st.part; delete st.make; } draw(); return; }
        const [song, part] = picker.value.split("|"); st.song = song; st.part = part; delete st.make; draw();
      };
      list.append(el("div", { class: "goal-step" },
        el("div", { class: "grow" }, picker, el("div", { class: "hint" }, daysText(st), " · ", el("span", null, (st.min || 10) + " min"))),
        el("button", { type: "button", class: "small ghost icon-btn", "aria-label": "Weghalen", onclick: () => { steps.splice(i, 1); draw(); } }, icon("x", 16))));
      const days = el("div", { class: "gdays" });
      WD.forEach((nm, d) => {
        const on = (st.days || []).includes(d);
        days.append(el("button", { type: "button", class: "small" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false", onclick: () => {
          st.days = on ? st.days.filter(x => x !== d) : (st.days || []).concat(d).sort(); draw();
        } }, nm));
      });
      const min = el("input", { type: "number", min: 1, max: 120, value: st.min || 10, class: "rmin" });
      min.oninput = () => { st.min = Math.max(1, Math.min(120, Math.round(+min.value) || 1)); drawPlan(); };
      const t = stepTarget(st), bpmItem = st.make ? (moduleOf(st.make.kind) || {}).unit !== "s" : t && !t[0].hw && unitOf(t[0]) === "bpm";
      const planBox = el("input", { type: "checkbox", checked: st.plan !== false });
      planBox.onchange = () => { st.plan = planBox.checked; drawPlan(); };
      min.onchange = () => draw();
      advList.append(el("div", { class: "rstep" },
        el("div", { class: "grow" }, el("b", { "data-notr": true }, st.make ? st.make.title : st.song ? stepTitle(st) : "…"), days,
          +target.value && bpmItem ? el("label", { class: "gplan" }, planBox, "Telt voor het doeltempo") : null),
        el("label", { class: "rminl" }, min, "min")));
    });
    drawPlan();
  };
  // the plan in words: how many times a week, and the tempo milestones
  const drawPlan = () => {
    const perWeek = steps.reduce((a, st) => a + (st.days || []).length, 0), minWeek = steps.reduce((a, st) => a + (st.days || []).length * (+st.min || 10), 0);
    const t = +target.value, f = +from.value || autoFrom(t), ok = startIn.value && endIn.value && endIn.value > startIn.value;
    const weeks = ok ? Math.ceil(between(parse(startIn.value), parse(endIn.value)) / 7) : 0;
    plan.textContent = ""; milestonesLine.textContent = "";
    if (!ok) plan.append(el("span", null, "Kies een einddatum na de start."));
    else put(plan, perWeek ? el("span", null, "Plan: " + perWeek + " keer per week, " + minWeek + " min.") : null, " ", el("span", null, "Klaar op"), " " + fmtDate(parse(endIn.value)));
    if (t && f && f < t && ok) put(milestonesLine, el("span", null, "Tussenstappen:"), " " + milestones(f, t, startIn.value, endIn.value).join(" → ") + " bpm");
    drawLen();
  };
  // start tempo when left empty: the best you ticked on the tempo steps, else 70% of the target
  function autoFrom(t) {
    if (!t) return 0;
    const best = steps.filter(st => st.song && st.plan !== false).map(bestOf).filter(Boolean);
    const b = best.length ? Math.min(...best) : 0;
    return b && b < t ? b : Math.round(t * .7 / 5) * 5;
  }
  target.oninput = from.oninput = () => draw();
  startIn.onchange = endIn.onchange = drawPlan;
  // a new step: three days a week to start with (to change behind "Aanpassen")
  const addStep = () => { steps.push({ days: [0, 2, 4], min: 10 }); draw(); };
  const makeStep = () => newExercise(ins, data => { steps.push({ make: data, days: [0, 2, 4], min: 10 }); draw(); });
  draw();

  const save = async () => {
    const t = +target.value || null;
    if (!title.value.trim()) return toast("Geef je doel een naam");
    if (!endIn.value || !startIn.value || endIn.value <= startIn.value) return toast("Kies een einddatum na de start");
    if (steps.some(st => !st.song && !st.make)) return toast("Kies een oefening bij elke stap (of haal hem weg met ✕)");
    if (steps.some(st => !(st.days || []).length)) return toast("Kies bij elke oefening minstens één dag");
    if (t && (t < 20 || t > 400)) return toast("Een doeltempo tussen 20 en 400 bpm");
    btn.disabled = true;
    try {
      // the suggested exercises become your own items now
      let made = false;
      for (const st of steps) if (st.make) {
        const id = slug(st.make.title).slice(0, 40) + "-" + rid().slice(0, 4);
        const item = Object.assign({}, st.make, { created: Date.now(), updated: Date.now(), sections: {} });
        await store.saveSong(id, item);
        st.song = id; st.part = partsOf(item)[0].key; delete st.make; made = true;
      }
      if (made) await reload();
      const f = t ? (+from.value || autoFrom(t)) : null;
      const data = { id: g ? g.id : rid(), title: title.value.trim().slice(0, 120), ins, target: t, from: t ? Math.min(f, t) : null,
        start: startIn.value, end: endIn.value, steps: steps.map(st => ({ song: st.song, part: st.part, days: st.days, min: +st.min || 10, plan: st.plan !== false })),
        log: g ? g.log || {} : {}, reached: g && g.target === t ? g.reached || null : null, done: g && g.target === t ? g.done || null : null };
      // the tempo plan becomes the ladder of every exercise that counts for it
      if (t) {
        const ms = milestones(data.from, t, data.start, data.end);
        for (const st of data.steps) if (countsForTempo(data, st)) {
          const [it, sec] = stepTarget(st), cur = secState(it, sec.key);
          if ((cur.tempos || []).join() === ms.join()) continue;
          const next = Object.assign({}, cur, { tempos: ms, pin: cur.pin });
          it.sections = Object.assign({}, it.sections, { [sec.key]: next });
          await store.patchSection(it.id, sec.key, next);
        }
      }
      const all = goalsOf().filter(x => x.id !== data.id), at = goalsOf().findIndex(x => x.id === data.id);
      all.splice(at < 0 ? all.length : at, 0, data);
      ov.remove();
      await saveGoals(all);
      toast(g ? "Opgeslagen" : "Doel gezet. Succes!");
    } catch (e) { btn.disabled = false; toast("Opslaan mislukt: " + (e.code || e.message)); }
  };
  const del = () => {
    if (!confirm("Doel ‘" + g.title + "’ verwijderen? Je oefeningen zelf blijven.")) return;
    ov.remove();
    saveGoals(goalsOf().filter(x => x.id !== g.id));
  };
  const btn = el("button", { class: "primary goal-save" }, icon("target", 18), g ? "Opslaan" : "Doel zetten");
  btn.onclick = save;
  const ov = overlay(g ? "Doel bewerken" : "Doel stellen",
    field("Wat wil je bereiken?", title),
    myInstruments().length > 1 ? field("Instrument", insSel) : null,
    el("div", { class: "grid2" }, field("Doeltempo (bpm)", target), field("Nu haal ik (bpm)", from)),
    el("p", { class: "hint goal-from" }, "Leeg laten: dan komt het uit je vinkjes."),
    el("p", { class: "add-lbl" }, "Hoe lang?"), lenBar,
    el("p", { class: "add-lbl" }, "Oefeningen"),
    list,
    el("div", { class: "row", style: "margin:8px 0 0" },
      el("button", { type: "button", class: "small", onclick: addStep }, icon("plus", 16), "Oefening"),
      el("button", { type: "button", class: "small", onclick: makeStep }, icon("edit", 16), "Nieuwe oefening")),
    el("div", { class: "goal-sum" }, plan, advBtn),
    put(adv, el("div", { class: "grid2" }, field("Start", startIn), field("Klaar op", endIn)),
      el("p", { class: "add-lbl" }, "Oefenplan"), advList, milestonesLine),
    el("div", { class: "row goal-foot" }, btn,
      g && !g.done ? el("button", { onclick: () => { ov.remove(); finishGoal(g); } }, "✓ Afronden") : null,
      g && g.done ? el("button", { onclick: () => { ov.remove(); reopenGoal(g); } }, "↺ Heropenen") : null,
      g ? el("button", { class: "ghost", style: "margin-left:auto;color:#b3261e", onclick: del }, "🗑 Verwijderen") : null));
}

export { goalForm, goalsOf, goalsSection, ideasFor, milestones, practisedPart };
