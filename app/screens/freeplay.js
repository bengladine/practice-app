import { app, el, put, toast, todayKey } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { keepAwake, metro, startMetronome, stopMetronome } from "../core/metronome.js";
import { addFree, playedOn, tagFree } from "../core/played.js";
import { meta } from "../core/state.js";
import { streakInfo } from "../core/streak.js";
import { overlay } from "./forms.js";
import { practised } from "./celebrate.js";
import { route } from "../router.js";

// ================= "Gewoon spelen" =================
// Playing without an exercise (jamming, playing along with songs) counts as practising too. A timer you start and stop
// (#/spelen), or minutes you add afterwards. The timer runs on the clock, so it keeps going when the screen turns off
// or you leave the screen: {start, acc, running, bpm} in localStorage. From MIN minutes (the same rule as an exercise
// screen, core/playtime.js) the day counts; adding minutes afterwards counts at once. Saved in meta.played (core/played.js).
const MIN = 3, KEY = "pa-free", TAGS = ["Meespelen met nummers", "Jammen", "Grooves", "Fills", "Iets nieuws"];
const load = () => { try { const r = JSON.parse(localStorage.getItem(KEY)); return r && r.day === todayKey ? r : null; } catch (e) { return null; } };
const store = r => { try { r ? localStorage.setItem(KEY, JSON.stringify(r)) : localStorage.removeItem(KEY); } catch (e) {} };
const elapsed = r => r ? r.acc + (r.running ? Date.now() - r.start : 0) : 0;
// put() adds to what is there; these show one thing at a time
const set = (n, ...kids) => { n.textContent = ""; return put(n, ...kids); };
// the metronome's tempo: − 90 bpm +, or type it; the last one is remembered (this device)
const TKEY = "pa-free-tempo";
const lastTempo = () => { try { return clampT(+localStorage.getItem(TKEY) || 90); } catch (e) { return 90; } };
const clampT = v => Math.max(30, Math.min(300, Math.round(v) || 90));
function tempoStepper(value, onChange) {
  const inp = el("input", { type: "number", min: 30, max: 300, inputmode: "numeric", value, class: "fp-bpm", "aria-label": "Tempo" });
  const go = v => { v = clampT(v); inp.value = v; try { localStorage.setItem(TKEY, v); } catch (e) {} onChange(v); };
  inp.onchange = () => go(+inp.value);
  return el("div", { class: "fp-tempo" },
    el("button", { type: "button", class: "fp-step", "aria-label": "Langzamer", onclick: () => go(+inp.value - 5) }, "−"),
    inp, el("span", { class: "fp-unit", "data-notr": "" }, "bpm"),
    el("button", { type: "button", class: "fp-step", "aria-label": "Sneller", onclick: () => go(+inp.value + 5) }, "+"));
}
const mmss = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
// a timer from today that is still open (for "Verder met gewoon spelen" on the start screen)
const freeRunning = () => load();
const freeElapsed = () => elapsed(load());

// the sheet: start the timer, or add what you already played
function freePlaySheet() {
  const help = el("p", { class: "hint fp-help", hidden: true }, "Gewoon spelen is ook oefenen: je ontdekt wat je al kan, en je hebt er plezier in. Vanaf " + MIN + " minuten telt het als oefendag.");
  const sw = el("input", { type: "checkbox", role: "switch", class: "mtr-sw", id: "fp-metro-sw" });
  let tempo = lastTempo();
  const tempoRow = tempoStepper(tempo, v => { tempo = v; });
  tempoRow.hidden = true;
  sw.onchange = () => { tempoRow.hidden = !sw.checked; };
  let pick = 0;
  const add = el("button", { type: "button", class: "fp-add", disabled: true, onclick: () => {
    if (!pick) return;
    ov.remove();
    addFree(pick);
    // the day counts at once; "Goed geoefend!" waits until this sheet is closed
    doneSheet(pick, () => { practised(); if (!location.hash || location.hash === "#/") route(); }, true);
  } }, "Toevoegen");
  const chips = el("div", { class: "fp-chips", role: "group", "aria-label": "Al gespeeld zonder timer?" }, [10, 20, 30, 45, 60].map(m => {
    const b = el("button", { type: "button", "aria-pressed": "false", onclick: () => {
      pick = pick === m ? 0 : m;
      chips.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b && !!pick)));
      add.disabled = !pick;
      set(add, pick ? [el("span", null, "Toevoegen"), el("span", { "data-notr": "" }, " · "), el("span", null, label(pick))] : "Toevoegen");
    } }, label(m));
    return b;
  }));
  const ov = overlay("Gewoon spelen",
    el("button", { type: "button", class: "sheet-info", "aria-label": "Uitleg", onclick: () => { help.hidden = !help.hidden; } }, icon("info", 20)),
    el("p", { class: "fp-lead" }, "Speel wat je wil: meespelen met nummers, jammen, grooves uitproberen. Het telt als oefendag."), help,
    el("button", { class: "primary fp-start", onclick: () => {
      ov.remove();
      store({ day: todayKey, start: Date.now(), acc: 0, running: true, metroOn: sw.checked, tempo });
      location.hash = "#/spelen";
    } }, icon("play", 18), " Start"),
    el("div", { class: "set-row fp-metro" }, icon("metronome", 20), el("label", { class: "grow", for: "fp-metro-sw" }, "Metronoom erbij"), sw),
    tempoRow,
    el("p", { class: "label", style: "margin:20px 0 8px" }, "Al gespeeld zonder timer?"), chips, add);
  ov.canClose = () => true;
}
const label = m => m === 60 ? "1 uur" : m + " min";

// #/spelen: the timer
function freePlayScreen() {
  let r = load();
  if (!r) { location.replace("#/"); return; }
  app.className = "freeplay";
  // older timers kept the tempo as bpm (0 = off)
  if (r.tempo == null) { r.tempo = r.bpm || lastTempo(); r.metroOn = !!r.bpm; }
  const time = el("span", { class: "fp-time", role: "timer" }, mmss(elapsed(r)));
  const state = el("p", { class: "fp-state", "aria-live": "polite" });
  const pause = el("button", { class: "fp-pause" });
  const metroTxt = el("span", { class: "grow" }), metroBtn = el("button", { class: "linkish" });
  const drawMetro = () => {
    const on = !!metro;
    set(metroTxt, on ? "Metronoom" : "Metronoom uit");
    metroBtn.textContent = on ? "Uitzetten" : "Aanzetten";
  };
  const startMetro = () => { startMetronome(r.tempo, drawMetro); drawMetro(); };
  metroBtn.onclick = () => { if (metro) { stopMetronome(); r.metroOn = false; } else { r.metroOn = true; startMetro(); } store(r); drawMetro(); };
  // the tempo can change while you play: the metronome follows at once
  const tempoRow = tempoStepper(r.tempo, v => { r.tempo = v; store(r); if (metro) startMetro(); });
  let counted = elapsed(r) >= MIN * 60000;
  const draw = () => {
    if (!time.isConnected) return clearInterval(tick);
    const ms = elapsed(r);
    time.textContent = mmss(ms);
    if (!counted && ms >= MIN * 60000) { counted = true; practised(); }
    const left = Math.ceil((MIN * 60000 - ms) / 60000);
    set(state, counted || (meta.days || []).includes(todayKey) ? "✓ Vandaag telt als oefendag" : [el("span", null, "Nog {#} min tot je oefendag".replace("{#}", left))]);
    pause.textContent = r.running ? "Pauze" : "Verder";
  };
  pause.onclick = () => {
    if (r.running) { r.acc = elapsed(r); r.running = false; stopMetronome(); }
    else { r.start = Date.now(); r.running = true; if (r.metroOn) startMetro(); }
    store(r); draw(); drawMetro();
  };
  const done = () => {
    const min = Math.round(elapsed(r) / 60000);
    store(null); stopMetronome(); keepAwake(false);
    if (min < 1) { toast("Te kort om te bewaren"); location.hash = "#/"; return; }
    addFree(min);
    // the sheet over the timer screen; closing it goes to the start screen (and "Goed geoefend!", if that is waiting)
    doneSheet(min, () => { location.hash = "#/"; }, counted);
  };
  put(app, el("div", { class: "fp-screen" },
    el("div", { class: "fp-top" }, el("span", { class: "grow fp-title" }, "Gewoon spelen"),
      // leaving keeps the timer running: the start screen shows "Verder met gewoon spelen"
      el("a", { class: "fp-close", href: "#/", "aria-label": "Sluiten" }, icon("x", 18))),
    el("div", { class: "fp-mid" }, time, state),
    el("div", { class: "fp-metro-row" }, icon("metronome", 20), metroTxt, metroBtn), tempoRow,
    el("div", { class: "fp-btns" }, pause, el("button", { class: "primary fp-done", onclick: done }, "Klaar")),
    el("p", { class: "fp-foot" }, "De tijd loopt door, ook als je scherm uitgaat.")));
  const tick = setInterval(draw, 500);
  if (r.running && r.metroOn) startMetro(); else drawMetro();
  keepAwake(true);
  draw();
}

// afterwards: how long, the streak, and (if you like) what you played
function doneSheet(min, after, counts) {
  const d = playedOn(), tags = new Set(d.tags || []);
  const note = el("textarea", { rows: 2, class: "fp-text", placeholder: "Wat speelde je?", hidden: !d.note }, d.note || "");
  const save = () => tagFree([...tags], note.value.trim());
  const counted = counts || (meta.days || []).includes(todayKey);
  const n = streakInfo(meta.days).n + ((meta.days || []).includes(todayKey) ? 0 : counted ? 1 : 0);
  const ov = overlay("Lekker gespeeld",
    el("div", { class: "fp-check" }, icon("check", 30)),
    el("p", { class: "fp-sum" }, el("span", { "data-notr": "" }, label(min)),
      counted ? [el("span", { "data-notr": "" }, " · "), el("span", null, n === 1 ? "1 dag op rij" : "{#} dagen op rij".replace("{#}", n))] : null),
    counted ? null : el("p", { class: "hint", style: "text-align:center" }, "Vanaf " + MIN + " minuten telt het als oefendag."),
    el("p", { class: "label", style: "margin:18px 0 8px" }, "Wat speelde je? ", el("span", { class: "fp-opt" }, "(mag je overslaan)")),
    el("div", { class: "fp-chips fp-tags" }, TAGS.map(t => el("button", { type: "button", "aria-pressed": String(tags.has(t)), onclick: e => {
      tags.has(t) ? tags.delete(t) : tags.add(t);
      e.currentTarget.setAttribute("aria-pressed", String(tags.has(t)));
    } }, t))),
    el("button", { type: "button", class: "linkish fp-note", hidden: !!d.note, onclick: e => { e.currentTarget.hidden = true; note.hidden = false; note.focus(); } }, "+ Notitie"), note,
    el("button", { class: "primary fp-ok", onclick: () => { save(); ov.remove(); after(); } }, "Klaar"));
  // closing it another way keeps what you chose (nothing to throw away)
  ov.canClose = () => { save(); setTimeout(after); return true; };
}

export { TAGS, freeElapsed, freePlayScreen, freePlaySheet, freeRunning };
