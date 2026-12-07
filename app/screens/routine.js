import { app, el, mmss, put, rid, toast, todayKey } from "../core/dom.js";
import { INSTRUMENTS, currentTab, instrumentOf, myInstruments, shows } from "../core/instruments.js";
import { audio, keepAwake, metro, startMetronome, stopMetronome } from "../core/metronome.js";
import { findExercise, isHwId, mine as myTeachers } from "../core/homework.js";
import { meta, pinnedParts, songs } from "../core/state.js";
import { store } from "../core/store.js";
import { ensureAudio, pluck } from "../guitar/sound.js";
import { partsOf } from "../guitar/tab.js";
import { isDrill } from "../modules/index.js";
import { route } from "../router.js";
import { field, overlay } from "./forms.js";
import { practiceScreen } from "./practice.js";
import { practised } from "./celebrate.js";
import { shareRoutine } from "./library.js";
import { libraryVisible } from "../core/library.js";

// ================= routines (builder, part 1) =================
// A routine is your own practice session: steps that each point at a part of one of your items (a scale, a chord
// drill, a song part…) or are free ("opwarmen"), each with a number of minutes.
// Stored in the user's folder doc: meta.routines = [{ id, title, steps: [{ song, part, min } | { label, min }] }].
// #/routine/<id>/<n> = step n: the normal practice screen with a timer bar on top; n = steps.length = done.
// The timer keeps running while you go back to the list (a "▶ Verder" banner brings you back).

const routinesOf = () => meta.routines || [];
// a teacher's routine with homework (id "hw~<sid>~<hid>"): its steps point at that homework's exercises
function hwRoutine(id) {
  const [, sid, hid] = id.split("~"), e = myTeachers.find(x => x.id === sid), h = e && e.homework.find(x => x.id === hid);
  if (!h || !h.routine || !(h.routine.steps || []).length) return null;
  return { id, hw: true, title: "Routine van " + (e.teacherName || "je leraar"),
    steps: h.routine.steps.map(s => s.ex != null ? { song: ["hw", sid, hid, s.ex].join("~"), part: "main", min: s.min } : { label: s.label, min: s.min }) };
}
const hwRoutineId = (sid, hid) => ["hw", sid, hid].join("~");
const routineById = id => isHwId(id) ? hwRoutine(id) : routinesOf().find(r => r.id === id);
// a homework exercise as a step: { song: "hw~<sid>~<hid>~<i>", part: "main" } (core/homework.js), like homeworkScreen
const hwPart = item => ({ key: "main", title: item.title, text: "" });
const stepTarget = st => {
  if (!st || !st.song) return null;
  if (isHwId(st.song)) { const [, sid, hid, i] = st.song.split("~"), r = findExercise(sid, hid, i); return r ? [r.item, hwPart(r.item)] : null; }
  const s = songs.find(x => x.id === st.song), sec = s && partsOf(s).find(x => x.key === st.part);
  return s && sec ? [s, sec] : null;
};
// "Song · Main Riff"; just the title for an exercise, a drill, homework or a song's only part
const partTitle = (it, sec) => sec.title === it.title || isDrill(it) || it.hw || sec.key === "geheel" ? (sec.key === "geheel" && it.kind === "oefening" ? it.title : sec.key === "geheel" ? it.title : sec.title) : it.title + " · " + sec.title;
const stepTitle = st => {
  const t = stepTarget(st);
  if (t) return partTitle(t[0], t[1]);
  return st.song ? "(verwijderd)" : st.label || "Vrij oefenen";
};
// homework you can put in a routine: this week's, and older exercises you keep practising (📌), as on the list
function homeworkParts() {
  const out = [];
  myTeachers.forEach(entry => entry.homework.forEach((h, n) => h.exercises.forEach((_, i) => {
    const r = findExercise(entry.id, h.id, i);
    if (!r) return;
    const st = (r.item.sections || {}).main || {};
    if (n === 0 || (st.pin && !st.done && h.exercises[i].verdict !== "ok")) out.push([r.item, hwPart(r.item)]);
  })));
  return out;
}
// what's under "Nu oefenen" for the instrument on screen: homework first, then what you pinned
const nowParts = () => homeworkParts().concat(pinnedParts()).filter(([it]) => shows(it));
const totalMin = r => r.steps.reduce((a, s) => a + (+s.min || 0), 0);
const routineHref = (r, n) => "#/routine/" + encodeURIComponent(r.id) + "/" + n;

async function saveRoutines(list) {
  meta.routines = list;
  route();
  try { await store.saveMeta({ routines: list }); } catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
}

// ---- the running session: one at a time ----
let session = null;   // { id, n, running, endAt (ms, when running), left (ms, when paused), rang, spent (ms) }
let rtTimer = null;
function startStep(r, n, running) {
  const prev = session && session.id === r.id ? session : null;
  if (prev && prev.n !== n) prev.spent += stepElapsed(prev);
  const ms = (+(r.steps[n] || {}).min || 0) * 60000;
  session = { id: r.id, n, running: !!running, endAt: Date.now() + ms, left: ms, full: ms, rang: false, spent: prev ? prev.spent : 0 };
  if (!rtTimer) rtTimer = setInterval(rtTick, 250);
}
const leftMs = () => !session ? 0 : session.running ? session.endAt - Date.now() : session.left;
const stepElapsed = s => Math.max(0, Math.min(s.full, s.full - (s.running ? s.endAt - Date.now() : s.left)));
function toggleRun() {
  if (!session) return;
  if (session.running) { session.left = session.endAt - Date.now(); session.running = false; }
  else { session.endAt = Date.now() + session.left; session.running = true; }
  rtTick();
}
// pressing ▶ in a groove / rudiment of the current step starts a paused timer (modules/groove.js)
window.addEventListener("groove-play", e => {
  if (!session || session.running || !e.detail.playing || !document.getElementById("rt-bar")) return;
  toggleRun();
  toast("⏱ De timer loopt mee met de groove");
});
function stopSession() { session = null; clearInterval(rtTimer); rtTimer = null; }
function chime() {
  ensureAudio();
  const t = audio.currentTime + .05;
  [76, 83, 88].forEach((m, i) => pluck(t + i * .16, m, .5, 1.4));
  try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {}
}
// updates the bar (if it's on screen) and rings once when the step's time is up
function rtTick() {
  if (!session) return;
  const left = leftMs();
  if (left <= 0 && !session.rang && session.full > 0) { session.rang = true; chime(); toast("⏰ Tijd! Tik op ‘Volgende’ als je klaar bent.", 3500); }
  const time = document.getElementById("rt-time");
  if (!time) return;
  const s = Math.round(Math.abs(left) / 1000);
  time.textContent = (left < 0 ? "+" : "") + mmss(s);
  const bar = document.getElementById("rt-bar");
  bar.classList.toggle("over", left <= 0 && session.full > 0);
  bar.classList.toggle("paused", !session.running);
  document.getElementById("rt-fill").style.width = (session.full ? Math.min(100, 100 * (1 - Math.max(0, left) / session.full)) : 100) + "%";
  document.getElementById("rt-play").textContent = session.running ? "⏸ Pauze" : "▶ Start";
}
function goStep(r, n) {
  startStep(r, n, session ? session.running || session.rang : true);
  history.replaceState(history.state, "", routineHref(r, n));
  route();
}

function routineBar(r, n) {
  const next = r.steps[n + 1];
  const bar = el("div", { class: "rtbar", id: "rt-bar" },
    el("div", { class: "rt-top" },
      el("span", { class: "kicker grow" }, r.title + " · stap " + (n + 1) + " van " + r.steps.length),
      el("button", { class: "small ghost", title: "Routine stoppen", onclick: () => { stopSession(); location.hash = "#/"; } }, "✕ Stop")),
    el("div", { class: "rt-main" },
      el("span", { class: "rt-time", id: "rt-time" }, "0:00"),
      el("button", { class: "small", id: "rt-play", onclick: toggleRun }, "▶ Start"),
      n > 0 ? el("button", { class: "small", onclick: () => goStep(r, n - 1) }, "←") : null,
      el("button", { class: "small primary", onclick: () => goStep(r, n + 1) }, next ? "Volgende →" : "Klaar ✓")),
    el("div", { class: "rt-prog" }, el("i", { id: "rt-fill" })),
    el("div", { class: "hint", style: "margin:6px 0 0" }, next ? "Hierna: " + stepTitle(next) + " · " + next.min + " min" : "Dit is de laatste stap."));
  return bar;
}

// the screen for #/routine/<id>/<n>
function routineScreen(r, n) {
  if (!session || session.id !== r.id || session.n !== n) startStep(r, n, false);
  if (n >= r.steps.length) return finishScreen(r);
  const st = r.steps[n], t = stepTarget(st);
  document.title = stepTitle(st) + " – " + r.title;
  if (t) practiceScreen(t[0], t[1], { inRoutine: true, hw: !!t[0].hw });
  else {
    app.className = "wide";
    const bpms = [60, 80, 100, 120];
    put(app, el("section", { class: "card" },
      el("p", { class: "label" }, "Vrije stap"),
      el("div", { class: "ttl" }, st.song ? "Dit stuk bestaat niet meer" : st.label || "Vrij oefenen"),
      el("p", { class: "hint" }, st.song ? "Pas de routine aan met ✏️ op de lijst." : "Metronoom nodig? Tik op een tempo."),
      el("div", { class: "row" }, bpms.map(b => { const btn = el("button", { class: "small", onclick: () => {
        if (metro && metro.bpm === b) return stopMetronome();
        startMetronome(b, () => btn.classList.remove("on")); btn.classList.add("on"); } }, "🥁 " + b); return btn; }))));
    keepAwake(true);
  }
  app.prepend(routineBar(r, n));
  rtTick();
}

function finishScreen(r) {
  const min = Math.max(1, Math.round(((session && session.spent) || 0) / 60000));
  stopSession();
  app.className = "";
  document.title = r.title + " – klaar";
  put(app, el("section", { class: "card", style: "text-align:center" },
    el("div", { style: "font-size:3rem" }, "🎉"),
    el("div", { class: "ttl" }, r.title + " gedaan!"),
    el("p", { class: "hint" }, r.steps.length + " stappen · ongeveer " + min + " min geoefend. Vandaag staat aangevinkt."),
    el("div", { class: "row", style: "justify-content:center" },
      el("a", { class: "btn primary", href: "#/" }, "Naar de lijst"),
      el("a", { class: "btn", href: routineHref(r, 0), onclick: () => startStep(r, 0, true) }, "↺ Nog eens"))));
  practised();   // the day counts; "Goed geoefend!" shows when you're back on the list
}

// ---- on the list ----
function routinesSection() {
  // a routine shows when one of its steps is for an instrument on screen (or it has only free steps)
  const list = routinesOf().filter(r => { const its = r.steps.map(stepTarget).filter(Boolean); return !its.length || its.some(([it]) => shows(it)); });
  const wrap = el("div");
  const running = session && routineById(session.id);
  if (running) wrap.append(el("a", { class: "rt-resume", href: routineHref(running, session.n) },
    "▶ Verder met " + running.title + " · stap " + (session.n + 1) + " van " + running.steps.length));
  // nothing on the start screen until you have a routine: "Routine maken" is behind + (screens/list.js)
  if (!list.length) return wrap;
  wrap.append(el("p", { class: "label" }, "Mijn routines"));
  list.forEach(r => wrap.append(el("div", { class: "rrow" },
    el("span", { class: "grow" },
      el("div", { class: "kicker" }, r.steps.length + (r.steps.length === 1 ? " stap" : " stappen") + " · " + totalMin(r) + " min"),
      el("div", { class: "t" }, r.title),
      el("div", { class: "p" }, r.steps.map(stepTitle).join(" → "))),
    el("button", { class: "small", title: "Bewerken", onclick: () => routineForm(r) }, "✏️"),
    el("a", { class: "btn small primary", href: routineHref(r, 0), onclick: () => startStep(r, 0, true) }, "▶ Start"))));
  return wrap;
}

// ---- make / edit a routine ----
function routineForm(r) {
  const s = r || {};
  const steps = (s.steps || []).map(x => Object.assign({}, x));
  const title = el("input", { value: s.title || "", placeholder: "bv. Ochtendroutine" });
  const list = el("div", { class: "rsteps" });
  const total = el("p", { class: "hint", style: "margin:4px 0 12px" });
  const value = st => st.song ? st.song + "|" + st.part : "";
  const partSelect = st => {
    const x = el("select");
    x.append(el("option", { value: "", selected: !st.song }, "✍︎ Eigen stap (bv. opwarmen)"));
    const opt = (it, sec) => el("option", { value: it.id + "|" + sec.key, selected: it.id + "|" + sec.key === value(st) }, partTitle(it, sec));
    // only the instrument on screen (all of yours under "Alles"); with more than one, its icon in front of each group
    const many = currentTab() === "all" && myInstruments().length > 1;
    const icon = it => many ? INSTRUMENTS[instrumentOf(it)].name + " · " : "";
    const hw = homeworkParts().filter(([it]) => shows(it));
    if (hw.length) { const g = el("optgroup", { label: "🏠 Huiswerk" }); hw.forEach(([it, sec]) => g.append(opt(it, sec))); x.append(g); }
    const mine = songs.filter(shows);
    myInstruments().forEach(k => {
      const drills = mine.filter(it => isDrill(it) && instrumentOf(it) === k);
      if (drills.length) { const g = el("optgroup", { label: (many ? INSTRUMENTS[k].name + " · " : "") + INSTRUMENTS[k].modules }); drills.forEach(d => g.append(opt(d, partsOf(d)[0]))); x.append(g); }
    });
    mine.filter(it => !isDrill(it)).forEach(it => {
      const g = el("optgroup", { label: icon(it) + (it.kind === "oefening" ? "Oefening · " : "") + it.title });
      partsOf(it).forEach(sec => g.append(opt(it, sec)));
      x.append(g);
    });
    // a step for another instrument (made under "Alles" or another tab) stays as it is
    if (st.song && !x.querySelector("option[selected]")) {
      const t = stepTarget(st);
      x.append(el("option", { value: value(st), selected: true }, t ? partTitle(t[0], t[1]) : "(verwijderd)"));
    }
    return x;
  };
  const draw = () => {
    list.textContent = "";
    if (!steps.length) list.append(el("p", { class: "hint" }, "Nog geen stappen. Tik op ‘+ Stap’, of neem alles over uit ‘Nu oefenen’."));
    steps.forEach((st, i) => {
      const picker = partSelect(st);
      const label = el("input", { value: st.label || "", placeholder: "Wat doe je? (bv. opwarmen, vingeroefening)" });
      const min = el("input", { type: "number", min: 1, max: 120, value: st.min || 5, class: "rmin" });
      const move = d => { const j = i + d; if (j < 0 || j >= steps.length) return; [steps[i], steps[j]] = [steps[j], steps[i]]; draw(); };
      picker.onchange = () => {
        const [song, part] = picker.value.split("|");
        if (picker.value) { st.song = song; st.part = part; delete st.label; } else { delete st.song; delete st.part; }
        draw();
      };
      label.oninput = () => { st.label = label.value; };
      min.oninput = () => { st.min = Math.max(1, Math.min(120, Math.round(+min.value) || 1)); total.textContent = "Samen " + steps.reduce((a, x) => a + (+x.min || 0), 0) + " minuten."; };
      list.append(el("div", { class: "rstep" },
        el("span", { class: "rnum" }, String(i + 1)),
        el("div", { class: "grow" }, picker, st.song ? null : label),
        el("label", { class: "rminl" }, min, "min"),
        el("span", { class: "rbtns" },
          el("button", { type: "button", class: "small", disabled: i === 0, onclick: () => move(-1) }, "↑"),
          el("button", { type: "button", class: "small", disabled: i === steps.length - 1, onclick: () => move(1) }, "↓"),
          el("button", { type: "button", class: "small", onclick: () => { steps.splice(i, 1); draw(); } }, "✕"))));
    });
    total.textContent = steps.length ? "Samen " + steps.reduce((a, x) => a + (+x.min || 0), 0) + " minuten." : "";
  };
  const addStep = () => {
    // the first pinned part that isn't in the routine yet, else a free step
    const used = new Set(steps.map(value));
    const p = nowParts().find(([it, sec]) => !used.has(it.id + "|" + sec.key));
    steps.push(p ? { song: p[0].id, part: p[1].key, min: 5 } : { label: "", min: 5 });
    draw();
  };
  const addPinned = () => {
    const used = new Set(steps.map(value));
    const add = nowParts().filter(([it, sec]) => !used.has(it.id + "|" + sec.key));
    if (!add.length) return toast("Alles uit ‘Nu oefenen’ zit er al in");
    add.forEach(([it, sec]) => steps.push({ song: it.id, part: sec.key, min: 5 }));
    draw();
  };
  draw();
  const save = () => {
    if (!steps.length) return toast("Voeg minstens één stap toe");
    const clean = steps.map(st => st.song ? { song: st.song, part: st.part, min: +st.min || 5 } : { label: (st.label || "").trim(), min: +st.min || 5 });
    const data = { id: s.id || rid(), title: title.value.trim() || "Mijn routine", steps: clean };
    if (s.libId) data.libId = s.libId;        // shared in the library (screens/library.js)
    if (s.fromLib) data.fromLib = s.fromLib;  // copied from it
    const all = routinesOf().filter(x => x.id !== data.id);
    const at = routinesOf().findIndex(x => x.id === data.id);
    all.splice(at < 0 ? all.length : at, 0, data);
    ov.remove();
    saveRoutines(all);
    toast(s.id ? "Opgeslagen" : "Routine gemaakt · tik op ▶ Start");
  };
  const del = () => {
    if (!confirm("Routine ‘" + s.title + "’ verwijderen?")) return;
    if (session && session.id === s.id) stopSession();
    ov.remove();
    saveRoutines(routinesOf().filter(x => x.id !== s.id));
  };
  const ov = overlay(r ? "Routine bewerken" : "Nieuwe routine",
    field("Naam", title),
    el("p", { class: "label", style: "margin:12px 0 6px" }, "Stappen"), list, total,
    el("div", { class: "row", style: "margin:0 0 16px" },
      el("button", { type: "button", class: "small", onclick: addStep }, "+ Stap"),
      el("button", { type: "button", class: "small", onclick: addPinned }, "+ Alles uit ‘Nu oefenen’")),
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: save }, r ? "Opslaan" : "Routine maken"),
      el("button", { onclick: () => ov.remove() }, "Annuleren"),
      r && !r.fromLib && libraryVisible() ? el("button", { onclick: () => { ov.remove(); shareRoutine(r); } }, "📤 Delen") : null,
      r ? el("button", { class: "ghost", style: "margin-left:auto;color:#b3261e", onclick: del }, "🗑 Verwijderen") : null));
}

export { hwRoutineId };
export { chime, finishScreen, goStep, leftMs, routineBar, routineById, routineForm, routineHref, routineScreen, routinesOf, routinesSection, rtTick, rtTimer, saveRoutines, session, startStep, stepElapsed, stepTarget, stepTitle, stopSession, toggleRun, totalMin };
