import { current } from "../router.js";
import { overlay, tempoBox } from "../screens/forms.js";
import { el, prefs, savePrefs } from "./dom.js";
import { icon } from "./icons.js";
import { wheel } from "./wheel.js";
import { secState } from "./state.js";

// ================= metronome =================
let audio = null, metro = null;
// what plays along with or instead of the click (core/backing.js): { start(), stop(), beat(time, seconds, bar) → true = no click, opts() }
let beatHook = null;
// time signature → beats per bar + where the groups of three start (6/8: 1 2 3 4 5 6 → accents on 1 and 4)
const MAATSOORTEN = ["4/4", "3/4", "2/4", "6/8", "12/8", "9/8", "5/4", "7/8"];
function meterOf(maat) {
  const m = String(maat || "4/4").match(/^(\d+)\/(\d+)$/);
  const n = m ? Math.max(1, Math.min(16, +m[1])) : 4, d = m ? +m[2] : 4;
  const groups = d === 8 && n % 3 === 0 && n > 3 ? Array.from({ length: n / 3 - 1 }, (_, i) => (i + 1) * 3) : [];
  return { bar: n, groups };
}
// options for the click (⚙︎ in the metronome bar; per device, in prefs.metro), read at every bar so changes apply at once:
// speed: +step bpm every `every` bars, up to `upTo` bpm above where you started (0 = no limit, max 300);
// gap: `on` bars of click, then `off` bars of silence: keep the time yourself (the dots keep going, dimmed).
// miss: beats that drop out in every bar: the ones you picked (missSel: per number of beats in the bar), or by chance (missPct);
// countIn: one bar of higher clicks before the real start (the pendulum waits, the bar says "Aftellen…")
const METRO_DEFAULTS = { speed: false, step: 5, every: 4, upTo: 20, gap: false, on: 2, off: 2, countIn: false, missOn: false, missSel: {}, missRand: false, missPct: 30 };
const metroOpts = () => Object.assign({}, METRO_DEFAULTS, prefs.metro || {});
const missOf = (o, bar) => o.missOn && !o.missRand ? (o.missSel[bar] || []).filter(i => i < bar) : [];
// does the click leave out beat i (from 0) of a bar of `bar` beats? Ask once per beat: by chance, it throws the dice
function beatMissing(i, bar) {
  const o = metroOpts();
  return o.missOn && (o.missRand ? Math.random() * 100 < o.missPct : missOf(o, bar).includes(i));
}
const maatOf = (song, key) => (key && secState(song, key).maat) || song.maat || "4/4";
// one bar of higher clicks from t; returns when the real start is
function countInFrom(t, bar, bpm) {
  for (let i = 0; i < bar; i++, t += 60 / bpm) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = i === 0 ? 2200 : 1800;
    g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.05);
  }
  return t;
}
// what bar number n (0, 1, …) does with the options o: the tempo from there on (start: where you began, cur: now), silent or not
function barPlan(o, n, start, cur) {
  if (o.speed && n > 0 && n % Math.max(1, o.every) === 0) cur = Math.min(o.upTo > 0 ? Math.min(300, start + o.upTo) : 300, cur + Math.max(1, o.step));
  return { bpm: cur, silent: !!o.gap && n % (Math.max(1, o.on) + Math.max(1, o.off)) >= Math.max(1, o.on) };
}
function startMetronome(bpm, onStop, maat) {
  const { bar, groups } = meterOf(maat);
  stopMetronome();
  audio = audio || new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  beatHook && beatHook.start();
  let next = audio.currentTime + 0.1, beat = 0, cur = bpm, silent = false;
  const counting = metroOpts().countIn;
  if (counting) next = countInFrom(next, bar, bpm);
  const timers = [];
  // what the metronome bar shows follows the sound: changed when that bar starts, not when it's scheduled
  const showAt = (t, patch) => timers.push(setTimeout(() => { if (metro && metro.timer === timer) Object.assign(metro.visual, patch); },
    Math.max(0, (t - audio.currentTime) * 1000)));
  const tick = () => {
    while (next < audio.currentTime + 0.2) {
      const b = beat % bar;
      if (b === 0 && beat > 0) {
        const p = barPlan(metroOpts(), beat / bar, bpm, cur);
        if (p.silent !== silent || p.bpm !== cur) { cur = p.bpm; silent = p.silent; showAt(next, { t0: next, bpm: cur, gap: silent }); }
      }
      if (!silent && !(beatHook && beatHook.beat(next, 60 / cur)) && !beatMissing(b, bar)) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = b === 0 ? 1500 : groups.includes(b) ? 1250 : 1000;
        g.gain.setValueAtTime(0.5, next); g.gain.exponentialRampToValueAtTime(0.001, next + 0.05);
        o.connect(g).connect(audio.destination); o.start(next); o.stop(next + 0.06);
      }
      else if (silent) beatHook && beatHook.skip();
      next += 60 / cur; beat++;
    }
  };
  const t0 = next;
  tick();
  const timer = setInterval(tick, 50);
  // metro.bpm stays the tempo you started (the ladder button that's "on"); visual.bpm is what plays now
  metro = { bpm, timer, onStop: () => { timers.forEach(clearTimeout); onStop && onStop(); }, visual: { t0, bpm, bar, groups, maat: maat || "4/4", gap: false, click: true, countUntil: counting ? t0 : 0 } };
  vizStart();
}
function stopMetronome() {
  if (!metro) return;
  clearInterval(metro.timer);
  const f = metro.onStop; metro = null; beatHook && beatHook.stop(); f && f();
}
// ---- visual metronome: a classic wooden metronome with a swinging pendulum + a light that flashes on every beat ----
// Driven by the audio clock, so the swing reaches its end exactly on the click (like a real one).
// The weight sits higher for slow tempos and lower for fast ones, as on a real metronome.
let viz = null;
function vizEl() {
  if (viz) return viz;
  const NS = "http://www.w3.org/2000/svg", s = (t, a) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); return n; };
  const svg = s("svg", { viewBox: "0 0 120 150", class: "mt-svg", "aria-hidden": "true" });
  const defs = s("defs", {});
  const wood = s("linearGradient", { id: "mtWood", x1: "0", x2: "1" });
  [["0", "#7a4a2a"], [".5", "#a8693d"], ["1", "#6c3f23"]].forEach(([o, c]) => wood.append(s("stop", { offset: o, "stop-color": c })));
  defs.append(wood); svg.append(defs);
  svg.append(s("path", { d: "M22 146 L98 146 L78 10 Q60 2 42 10 Z", fill: "url(#mtWood)" }));          // body
  svg.append(s("path", { d: "M47 24 L73 24 L80 118 L40 118 Z", fill: "#f4ead8" }));                    // scale plate
  for (let i = 0; i < 9; i++) { const y = 32 + i * 10; svg.append(s("line", { x1: 50 + i * .4, x2: 54 + i * .4, y1: y, y2: y, stroke: "#b89c78", "stroke-width": 1.2 })); }
  svg.append(s("rect", { x: 18, y: 140, width: 84, height: 8, rx: 3, fill: "#4f2f19" }));             // foot
  const arm = s("g", {});
  arm.append(s("line", { x1: 60, y1: 128, x2: 60, y2: 18, stroke: "#c9ced6", "stroke-width": 3, "stroke-linecap": "round" }));
  const weight = s("path", { d: "M51 0 L69 0 L66 12 L54 12 Z", fill: "#c9ced6", stroke: "#8f959e", "stroke-width": 1 });
  arm.append(weight);
  svg.append(arm);
  svg.append(s("rect", { x: 40, y: 118, width: 40, height: 22, rx: 3, fill: "#5e3820" }));            // cover over the pivot
  svg.append(s("circle", { cx: 60, cy: 128, r: 3.5, fill: "#2b1a0e" }));
  const bpmTxt = el("div", { class: "mt-bpm" });
  const dots = el("div", { class: "mt-dots" });
  const info = el("div", { class: "mt-info" });
  const box = el("div", { class: "mt", role: "status" }, svg, el("div", { class: "mt-mid" }, dots, info),
    el("div", { class: "mt-side" }, bpmTxt, el("div", { class: "row", style: "margin:0;gap:6px;flex-wrap:nowrap" },
      el("button", { class: "small mt-stop", onclick: () => stopMetronome() }, "■ Stop"),
      el("button", { class: "small", title: "Opties", "aria-label": "Opties", onclick: () => metroForm() }, "⚙︎"))));
  document.body.append(box);
  viz = { box, arm, weight, bpmTxt, dots, info, raf: 0, bar: 0, bpm: 0, maat: "" };
  return viz;
}
function vizStart() {
  const v = vizEl();
  v.box.classList.add("on"); document.body.classList.add("mt-on");
  cancelAnimationFrame(v.raf);
  const frame = () => {
    const m = metro && metro.visual;
    if (!m) { v.box.classList.remove("on"); document.body.classList.remove("mt-on"); return; }
    if (v.bpm !== m.bpm || v.maat !== (m.maat || "")) {          // move the weight: 40 bpm high on the arm, 208 bpm low
      v.bpm = m.bpm; v.maat = m.maat || ""; v.bpmTxt.textContent = m.bpm + " bpm" + (m.maat && m.maat !== "4/4" ? " · " + m.maat : "");
      const y = 26 + (Math.min(208, Math.max(40, m.bpm)) - 40) / 168 * 70;
      v.weight.setAttribute("transform", "translate(0 " + y.toFixed(1) + ")");
    }
    v.box.classList.toggle("gap", !!m.gap);
    if (m.countUntil && audio.currentTime < m.countUntil) {
      const left = Math.ceil((m.countUntil - audio.currentTime) * m.bpm / 60 * (m.per || 1)), txt = "Aftellen… " + left;
      if (v.info.textContent !== txt) v.info.textContent = txt;
    } else if (m.click) {
      const o = metroOpts(), txt = [o.speed ? "⏫ +" + o.step + " bpm per " + (o.every === 1 ? "maat" : o.every + " maten") : "", o.gap ? "🔇 " + o.on + " aan, " + o.off + " stil" : ""].filter(Boolean).join(" · ");
      if (v.info.textContent !== txt) v.info.textContent = txt;
    } else if (v.info.textContent) v.info.textContent = "";
    if (v.bar !== m.bar) {
      v.bar = m.bar; v.dots.textContent = "";
      for (let i = 0; i < m.bar; i++) v.dots.append(el("i", { class: i === 0 ? "one" : (m.groups || []).includes(i) ? "grp" : null }));
      v.dots.classList.toggle("many", m.bar > 4);
    }
    const lat = (audio.outputLatency || audio.baseLatency || 0);
    const beats = (audio.currentTime - lat - m.t0) * m.bpm / 60 * (m.per || 1);   // per: beats in a quarter note (core/band.js: 6/8 = 2)
    const angle = 26 * Math.cos(Math.PI * beats);                 // at the end of the swing on every beat
    v.arm.setAttribute("transform", "rotate(" + (beats < 0 ? 26 : angle).toFixed(2) + " 60 128)");
    const n = Math.floor(beats), idx = ((n % m.bar) + m.bar) % m.bar;
    const miss = missOf(metroOpts(), m.bar);
    [...v.dots.children].forEach((d, i) => { d.classList.toggle("f", beats >= 0 && i === idx); d.classList.toggle("miss", miss.includes(i)); });
    v.raf = requestAnimationFrame(frame);
  };
  v.raf = requestAnimationFrame(frame);
}


// ⚙︎ the click's options (count-in, speed training, gaps); they apply from the next bar. The same look as the
// metronome screen (screens/metronome.js): switches that fold their settings open, scroll wheels, chips.
// the exercise on screen (screens/practice.js): { here(), get() → bpm, set(bpm), bar() → beats in a bar }, so its tempo is one of the options
let tempoHook = null;
export function setTempoHook(v) { tempoHook = v; }
function metroForm() {
  const o = metroOpts();
  const save = () => {
    prefs.metro = { speed: o.speed, step: o.step, every: o.every, upTo: o.upTo, gap: o.gap, on: o.on, off: o.off, countIn: o.countIn,
      missOn: o.missOn, missSel: o.missSel, missRand: o.missRand, missPct: o.missPct };
    savePrefs();
  };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const wheels = [];
  const syncWheels = () => wheels.forEach(w => w.sync());
  // the beats that drop out, in the meter of what plays or is on screen
  const bar = metro && metro.visual ? metro.visual.bar : tempoHook && tempoHook.here() && tempoHook.bar ? tempoHook.bar() : 4;
  const missRow = el("div", { class: "mtr-miss" });
  const drawMiss = () => {
    const sel = o.missSel[bar] || [];
    missRow.textContent = "";
    range(0, bar - 1).forEach(i => missRow.append(el("button", { type: "button", class: "mtr-missb" + (sel.includes(i) ? " on" : ""), "aria-label": "Tel " + (i + 1), "aria-pressed": String(sel.includes(i)), "data-notr": "",
      onclick: () => { o.missSel = Object.assign({}, o.missSel, { [bar]: sel.includes(i) ? sel.filter(x => x !== i) : sel.concat(i) }); save(); drawMiss(); } }, String(i + 1))));
    missFixed.hidden = o.missRand; missChance.hidden = !o.missRand;
  };
  const num = (key, values, label, fmt) => {
    const w = wheel(values, () => o[key], v => { o[key] = v; save(); }, label, fmt);
    wheels.push(w);
    return el("div", { class: "wh-field" }, el("span", { class: "wh-lbl" }, label), el("div", { class: "wh-wrap" }, w));
  };
  const chips = (list, key, after) => {
    const box = el("div", { class: "mtr-chips" });
    const draw = () => { box.textContent = ""; list.forEach(([v, n]) => box.append(el("button", { type: "button", class: "small" + (o[key] === v ? " on" : ""), onclick: () => { o[key] = v; save(); draw(); after && after(); } }, n))); };
    draw(); return box;
  };
  // a switch; what belongs to it folds open under it when it's on; ⓘ shows what it does
  const option = (key, label, hint, ...body) => {
    const sw = el("input", { type: "checkbox", class: "mtr-sw", checked: !!o[key] });
    const more = body.length ? el("div", { class: "mtr-more", hidden: !o[key] }, body) : null;
    sw.onchange = () => { o[key] = sw.checked; save(); if (more) { more.hidden = !sw.checked; if (sw.checked) requestAnimationFrame(syncWheels); } };
    const help = el("small", { hidden: true }, hint);
    const info = el("button", { type: "button", class: "lib-info mtr-i", "aria-label": "Uitleg", "aria-expanded": "false", onclick: e => {
      e.preventDefault(); e.stopPropagation(); help.hidden = !help.hidden; info.setAttribute("aria-expanded", String(!help.hidden)); } }, icon("info", 16));
    return el("div", { class: "mtr-opt" }, el("label", { class: "mtr-optrow" }, el("span", { class: "grow" }, el("b", null, label), info, help), sw), more);
  };
  const missFixed = el("div", null, missRow, el("p", { class: "hint" }, "Tik op de tellen die wegvallen. Hou ze zelf, de klik komt terug op de andere tellen."));
  const missChance = el("div", null, el("div", { class: "wh-row" }, num("missPct", range(1, 9).map(v => v * 10), "Kans", v => v + "%")),
    el("p", { class: "hint" }, "Elke tel kan wegvallen, je weet niet welke. Blijf zelf in de tijd."));
  drawMiss();
  const ov = overlay("Metronoom",
    tempoHook && tempoHook.here() ? tempoBox(tempoHook.get(), v => tempoHook.set(v)) : null,
    option("countIn", "Eén maat aftellen", "Eerst een maat hogere tikken, dan begin je samen met de klik."),
    option("speed", "Sneller worden", "Begin op een tempo dat lukt; de klik gaat zelf omhoog.",
      el("div", { class: "wh-row" }, num("step", range(1, 20), "+ bpm"), num("every", range(1, 32), "Elke … maten")),
      el("p", { class: "wh-lbl", style: "margin:8px 0 4px" }, "Tot"),
      chips([[10, "+10 bpm"], [20, "+20 bpm"], [40, "+40 bpm"], [0, "Geen limiet"]], "upTo"),
      el("p", { class: "hint" }, "Tik ■ Stop als het niet meer lukt: dat is je tempo voor vandaag.")),
    option("gap", "Stille maten", "Een paar maten klik, dan een paar maten stil.",
      el("div", { class: "wh-row" }, num("on", range(1, 16), "Maten klik"), num("off", range(1, 16), "Maten stil")),
      el("p", { class: "hint" }, "In de stille maten hou je zelf de tijd. Zit je nog gelijk als de klik terugkomt?")),
    option("missOn", "Stille tellen", "Tellen die wegvallen in elke maat.",
      chips([[false, "Kies tellen"], [true, "Willekeurig"]], "missRand", () => { drawMiss(); requestAnimationFrame(syncWheels); }), missFixed, missChance),
    el("p", { class: "hint", style: "margin-top:10px" }, "Geldt voor de klik (liedjes, oefeningen, routines). Drumsheet-oefeningen spelen hun eigen tempo."),
    el("div", { class: "row", style: "justify-content:flex-end;margin-top:14px" }, el("button", { class: "primary", onclick: () => { save(); ov.remove(); } }, "Klaar")));
  ov.canClose = () => { save(); return true; };   // closing it some other way keeps what you set too
  requestAnimationFrame(syncWheels);
}

// keep the phone screen on while practising
let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); }
    if (!on && wake) { await wake.release(); wake = null; }
  } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && current.screen === "oefen") keepAwake(true); });


export function setAudio(v) { return (audio = v); }
export function setBeatHook(v) { beatHook = v; }
export function setMetro(v) { return (metro = v); }

export { METRO_DEFAULTS, MAATSOORTEN, audio, barPlan, beatHook, beatMissing, countInFrom, metroForm, metroOpts, keepAwake, maatOf, meterOf, metro, startMetronome, stopMetronome, viz, vizEl, vizStart, wake };
