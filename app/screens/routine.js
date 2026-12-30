import { ask } from "../core/ask.js";
import { app, el, mmss, put, rid, toast, todayKey } from "../core/dom.js";
import { INSTRUMENTS, currentTab, instrumentOf, myInstruments, newItemInstrument, shortKicker, shows } from "../core/instruments.js";
import { tr } from "../core/i18n.js";
import { icon } from "../core/icons.js";
import { addPreset, ownPreset, presetGroups } from "../modules/presets.js";
import { audio, keepAwake, metro, startMetronome, stopMetronome } from "../core/metronome.js";
import { findExercise, isHwId, mine as myTeachers } from "../core/homework.js";
import { meta, pinnedParts, secState, songs } from "../core/state.js";
import { store } from "../core/store.js";
import { addFree } from "../core/played.js";
import { ensureAudio, pluck } from "../guitar/sound.js";
import { partsOf } from "../guitar/tab.js";
import { isDrill } from "../modules/index.js";
import { route } from "../router.js";
import { field, overlay, songForm } from "./forms.js";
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
// a "Vrij spelen" step: added with the button (free: true), or an older own step called that
const isFree = st => !!st && (st.free || (!st.song && /^vrij spelen$/i.test((st.label || "").trim())));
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
  if (prev && prev.n !== n) {
    const ms = stepElapsed(prev);
    prev.spent += ms;
    // a "Vrij spelen" step: its minutes count as free playing (core/played.js)
    if (isFree(r.steps[prev.n]) && ms >= 60000) addFree(ms / 60000);
  }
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
// resume: the "▶ Verder met …" banner of a running routine (false: the start screen shows it at the top itself)
function routinesSection(resume = true) {
  // a routine shows when one of its steps is for an instrument on screen (or it has only free steps)
  const list = routinesOf().filter(r => { const its = r.steps.map(stepTarget).filter(Boolean); return !its.length || its.some(([it]) => shows(it)); });
  const wrap = el("div");
  const running = session && routineById(session.id);
  if (running && resume) wrap.append(el("a", { class: "rt-resume", href: routineHref(running, session.n) },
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
// A step's exercise, picked from a searchable list: "Nu oefenen" first, then your other exercises, then the built-in
// ones you don't have yet (picking one makes it yours), a free step, and "+ Nieuwe oefening" (the add form; what you
// save there comes back as the step). done({ song, part } | { label: "" }) once something is picked.
function stepPicker(done) {
  const q = el("input", { type: "search", placeholder: "Zoeken", "aria-label": "Zoeken", class: "pick-q" });
  const rows = [];
  const row = (ic, title, sub, go, notr) => {
    const b = el("button", { type: "button", class: "set-row pick-row", "data-q": (title + " " + (sub || "")).toLowerCase(), onclick: go },
      el("span", { class: "pick-ic" }, icon(ic, 18)), el("span", { class: "grow" }, el("span", { class: "add-t", "data-notr": notr }, title), sub ? el("span", { class: "add-s" }, sub) : null));
    rows.push(b);
    return b;
  };
  const group = (name, list) => list.length ? el("div", { class: "pick-group" }, el("p", { class: "add-lbl" }, name), el("div", { class: "set-list" }, list)) : null;
  const pick = st => { ov.remove(); done(st); };
  const icOf = it => isDrill(it) ? "drill" : it.kind === "oefening" ? "note" : "music";
  const partRow = ([it, sec]) => row(icOf(it), partTitle(it, sec), shortKicker(it), () => pick({ song: it.id, part: sec.key }), !isDrill(it));
  const now = nowParts(), nowKeys = new Set(now.map(([it, sec]) => it.id + "|" + sec.key));
  const rest = songs.filter(shows).flatMap(it => partsOf(it).map(sec => [it, sec])).filter(([it, sec]) => !nowKeys.has(it.id + "|" + sec.key) && !secState(it, sec.key).done);
  const ins = newItemInstrument();
  const lib = presetGroups(ins).map(g => [g.name, g.items.filter(d => !ownPreset(d))]).filter(([, l]) => l.length);
  const ov = overlay("Kies een oefening", q,
    group("Nu oefenen", now.map(partRow)),
    group("Je andere oefeningen", rest.map(partRow)),
    lib.length ? el("div", { class: "pick-libbox" }, el("p", { class: "add-lbl pick-lib" }, "Uit de bibliotheek"),
      lib.map(([name, list]) => group(name, list.map(d => row("library", d.title, null, async () => {
        const { item, part } = await addPreset(d);
        pick({ song: item.id, part });
      }))))) : null,
    group("Anders", [
      row("edit", "Eigen stap", "bv. opwarmen of vrij spelen", () => pick({ label: "" })),
      row("plus", "Nieuwe oefening", "Komt daarna terug in je routine", () => {
        ov.remove();
        songForm(null, null, { onSaved: id => { const it = songs.find(x => x.id === id); if (it) done({ song: id, part: partsOf(it)[0].key }); } });
      })]),
    el("p", { class: "hint pick-none", hidden: true }, "Niets gevonden."));
  ov.classList.add("pick-sheet");
  q.oninput = () => {
    const t = q.value.trim().toLowerCase();
    rows.forEach(b => { b.hidden = !!t && !b.dataset.q.includes(t); });
    ov.querySelectorAll(".pick-group").forEach(g => { g.hidden = ![...g.querySelectorAll(".pick-row")].some(b => !b.hidden); });
    ov.querySelectorAll(".pick-libbox").forEach(x => { x.hidden = ![...x.querySelectorAll(".pick-group")].some(g => !g.hidden); });
    ov.querySelector(".pick-none").hidden = rows.some(b => !b.hidden);
  };
  setTimeout(() => q.focus(), 50);
}

function routineForm(r) {
  const s = r || {};
  const steps = (s.steps || []).map(x => Object.assign({}, x));
  const title = el("input", { value: s.title || "", placeholder: "bv. Ochtendroutine" });
  const list = el("div", { class: "rsteps" });
  const total = el("p", { class: "hint", style: "margin:4px 0 12px" });
  const value = st => st.song ? st.song + "|" + st.part : "";
  const draw = () => {
    list.textContent = "";
    if (!steps.length) list.append(el("p", { class: "hint" }, "Nog geen stappen. Tik op ‘+ Stap’, of neem alles over uit ‘Nu oefenen’."));
    steps.forEach((st, i) => {
      const free = !st.song && st.label != null;
      const picker = el("button", { type: "button", class: "pick-btn" + (st.song || free ? "" : " empty"), onclick: () => stepPicker(got => {
        delete st.song; delete st.part; delete st.label;
        Object.assign(st, got); draw();
      }) }, el("span", { class: "grow", "data-notr": !!st.song }, st.song ? stepTitle(st) : free ? "Eigen stap" : "Kies een oefening"), icon("search", 16));
      const label = el("input", { value: st.label || "", placeholder: "Wat doe je? (bv. opwarmen, vrij spelen)" });
      const min = el("input", { type: "number", min: 1, max: 120, value: st.min || 5, class: "rmin" });
      const move = d => { const j = i + d; if (j < 0 || j >= steps.length) return; [steps[i], steps[j]] = [steps[j], steps[i]]; draw(); };
      label.oninput = () => { st.label = label.value; };
      min.oninput = () => { st.min = Math.max(1, Math.min(120, Math.round(+min.value) || 1)); total.textContent = "Samen " + steps.reduce((a, x) => a + (+x.min || 0), 0) + " minuten."; };
      list.append(el("div", { class: "rstep" },
        el("span", { class: "rnum" }, String(i + 1)),
        el("div", { class: "grow" }, picker, free ? label : null),
        el("label", { class: "rminl" }, min, "min"),
        el("span", { class: "rbtns" },
          el("button", { type: "button", class: "small", disabled: i === 0, onclick: () => move(-1) }, "↑"),
          el("button", { type: "button", class: "small", disabled: i === steps.length - 1, onclick: () => move(1) }, "↓"),
          el("button", { type: "button", class: "small", onclick: () => { steps.splice(i, 1); draw(); } }, "✕"))));
    });
    total.textContent = steps.length ? "Samen " + steps.reduce((a, x) => a + (+x.min || 0), 0) + " minuten." : "";
    freeBtn.hidden = steps.some(isFree);
  };
  // optional: end with free playing (it counts as "Gewoon spelen", core/played.js)
  const freeBtn = el("button", { type: "button", class: "small", onclick: () => { steps.push({ label: "Vrij spelen", min: 5, free: true }); draw(); } }, "+ Vrij spelen aan het einde");
  // a new step: pick its exercise right away (closing the list leaves "Kies een oefening")
  const addStep = () => {
    const st = { min: 5 };
    steps.push(st); draw();
    stepPicker(got => { Object.assign(st, got); draw(); });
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
    const used = steps.filter(st => st.song || st.label != null);
    if (!used.length) return toast("Voeg minstens één stap toe");
    const clean = used.map(st => st.song ? { song: st.song, part: st.part, min: +st.min || 5 }
      : Object.assign({ label: (st.label || "").trim(), min: +st.min || 5 }, st.free ? { free: true } : null));
    const data = { id: s.id || rid(), title: title.value.trim() || tr("Mijn routine"), steps: clean };
    if (s.libId) data.libId = s.libId;        // shared in the library (screens/library.js)
    if (s.fromLib) data.fromLib = s.fromLib;  // copied from it
    const all = routinesOf().filter(x => x.id !== data.id);
    const at = routinesOf().findIndex(x => x.id === data.id);
    all.splice(at < 0 ? all.length : at, 0, data);
    ov.remove();
    saveRoutines(all);
    toast(s.id ? "Opgeslagen" : "Routine gemaakt · tik op ▶ Start");
  };
  const del = async () => {
    if (!(await ask("Routine ‘" + s.title + "’ verwijderen?", { yes: "Verwijderen", danger: true }))) return;
    if (session && session.id === s.id) stopSession();
    ov.remove();
    saveRoutines(routinesOf().filter(x => x.id !== s.id));
  };
  const ov = overlay(r ? "Routine bewerken" : "Nieuwe routine",
    field("Naam", title),
    el("p", { class: "label", style: "margin:12px 0 6px" }, "Stappen"), list, total,
    el("div", { class: "row", style: "margin:0 0 16px" },
      el("button", { type: "button", class: "small", onclick: addStep }, "+ Stap"),
      el("button", { type: "button", class: "small", onclick: addPinned }, "+ Alles uit ‘Nu oefenen’"), freeBtn),
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: save }, r ? "Opslaan" : "Routine maken"),
      r && !r.fromLib && libraryVisible() ? el("button", { onclick: () => { ov.remove(); shareRoutine(r); } }, "📤 Delen in de bibliotheek") : null,
      r ? el("button", { class: "ghost", style: "margin-inline-start:auto;color:#b3261e", onclick: del }, "🗑 Verwijderen") : null));
}

export { hwRoutineId };
export { chime, finishScreen, goStep, leftMs, routineBar, routineById, routineForm, routineHref, routineScreen, routinesOf, routinesSection, rtTick, rtTimer, saveRoutines, session, startStep, stepElapsed, stepTarget, stepTitle, stopSession, toggleRun, totalMin };
