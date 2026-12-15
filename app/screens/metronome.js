import { app, el, prefs, savePrefs, toast } from "../core/dom.js";
import { overlay } from "./forms.js";
import { icon } from "../core/icons.js";
import { audio, keepAwake, meterOf, setMetro, stopMetronome } from "../core/metronome.js";
import { ensureAudio } from "../guitar/sound.js";

// ================= metronome (#/metronoom) =================
// A full metronome of its own, next to the tuner: tempo (−/+, slider, type it, tap it), time signature (two wheels:
// 1–16 beats over 2/4/8/16), a level per beat (tap a beat: accent → middle → normal → silent), subdivisions (8ths,
// triplets, 16ths, sextuplets, swing), three sounds and a volume, a count-in bar, speed training (+n bpm every n bars up
// to a goal), silent bars (n bars on, n bars silent), silent beats (the beats you pick, or by chance), a timer that
// stops after n minutes, and saved setups. Numbers are picked on scroll wheels, not typed. Everything is kept per
// device (prefs.mt) and applies at once while it plays. It shares the app's on/off (core/metronome.js: setMetro), so
// leaving the screen or starting another click stops it. Keys: space = start/stop, ↑/↓ = ±1 bpm (shift: ±5), T = tap.
const MIN = 20, MAX = 300;
const DEFAULTS = { bpm: 100, beats: 4, unit: 4, acc: {}, sub: 1, sound: "klik", vol: .8, countIn: false,
  speed: false, step: 5, every: 4, target: 140, speedBy: "bars", everySec: 30, gap: false, on: 2, off: 2, stopAfter: 0, presets: [],
  missOn: false, missSel: {}, missRand: false, missPct: 30 };
const UNITS = [2, 4, 8, 16];
const SUBS = [[1, "Geen"], [2, "8sten"], [3, "Triolen"], [4, "16den"], [6, "Zestallen"], ["sw", "Swing"]];
const SOUNDS = [["klik", "Klik"], ["hout", "Hout"], ["piep", "Piep"]];
const STOPS = [0, 1, 2, 5, 10, 15, 20, 30, 45, 60];
const TEMPI = [[24, "Larghissimo"], [40, "Grave"], [60, "Largo"], [66, "Larghetto"], [76, "Adagio"], [108, "Andante"],
  [120, "Moderato"], [156, "Allegro"], [176, "Vivace"], [200, "Presto"], [999, "Prestissimo"]];
const tempoName = b => TEMPI.find(([t]) => b < t)[1];
const clamp = b => Math.max(MIN, Math.min(MAX, Math.round(+b) || 100));

const conf = () => {
  const c = Object.assign({}, DEFAULTS, prefs.mt || {});
  c.acc = Object.assign({}, c.acc); c.presets = (c.presets || []).slice(); c.missSel = Object.assign({}, c.missSel);
  return c;
};
// the level of every beat (3 accent, 2 middle, 1 normal, 0 silent); by default the one, and in /8 the start of every
// group (6/8: 1 and 4; 7/8 as 2+2+3; 5/8 as 3+2)
const sig = c => c.beats + "/" + c.unit;
function defaultAcc(beats, unit) {
  let groups = meterOf(beats + "/" + unit).groups;
  if (unit === 8 && beats === 7) groups = [2, 4];
  if (unit === 8 && beats === 5) groups = [3];
  return Array.from({ length: beats }, (_, i) => i === 0 ? 3 : groups.includes(i) ? 2 : 1);
}
const accOf = c => { const a = c.acc[sig(c)]; return a && a.length === c.beats ? a : defaultAcc(c.beats, c.unit); };
const SUB_MARK = { 2: "♫", 3: "³", 4: "♬", 6: "⁶", sw: "swing" };
// the beats that drop out in "Stille tellen" (fixed choice), per time signature
const missOf = c => (c.missSel[sig(c)] || []).filter(i => i < c.beats);

// ---- a scroll wheel to pick a number (no typing): swipe or scroll it, tap a number, or ↑/↓ with the keyboard ----
const ROW = 36;
function wheel(values, get, set, aria, fmt) {
  const txt = v => fmt ? fmt(v) : String(v);
  const items = values.map(v => el("div", { class: "wh-i", "data-notr": /^[\d%]+$/.test(txt(v)) ? "" : null }, txt(v)));
  const box = el("div", { class: "wh", tabindex: 0, role: "spinbutton", "aria-label": aria }, el("div", { class: "wh-pad" }), items, el("div", { class: "wh-pad" }));
  let idx = -1, timer = 0;
  const clampI = i => Math.max(0, Math.min(values.length - 1, i));
  const mark = i => {
    if (i === idx) return;
    if (items[idx]) items[idx].classList.remove("on");
    idx = i; items[i].classList.add("on");
    box.setAttribute("aria-valuenow", values[i]); box.setAttribute("aria-valuetext", items[i].textContent);
  };
  const near = () => clampI(Math.round(box.scrollTop / ROW));
  const commit = () => { const i = near(); mark(i); if (values[i] !== get()) set(values[i]); };
  const go = i => box.scrollTo({ top: clampI(i) * ROW, behavior: "smooth" });
  box.addEventListener("scroll", () => { mark(near()); clearTimeout(timer); timer = setTimeout(commit, 140); }, { passive: true });
  box.addEventListener("keydown", e => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault(); e.stopPropagation(); go(near() + (e.key === "ArrowDown" ? 1 : -1));
  });
  items.forEach((it, i) => it.addEventListener("click", () => go(i)));
  // to the current value (after it changed elsewhere, or once the wheel is on screen)
  box.sync = () => {
    const v = get();
    let i = values.indexOf(v);
    if (i < 0) i = values.reduce((b, x, j) => Math.abs(x - v) < Math.abs(values[b] - v) ? j : b, 0);
    if (box.offsetParent) box.scrollTop = i * ROW;
    mark(i);
  };
  return box;
}
// "Sneller worden" by time: every 10 seconds … 10 minutes
const SECS = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 600];
const secTxt = v => v < 60 ? v + " s" : (v % 60 ? (v / 60).toFixed(1).replace(".", ",") : v / 60) + " min";
const range = (a, b, step = 1) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);

// ---- sound ----
let noise = null, noiseCtx = null;
function noiseBuf() {
  if (noise && noiseCtx === audio) return noise;
  noiseCtx = audio; noise = audio.createBuffer(1, Math.floor(audio.sampleRate * .06), audio.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  return noise;
}
// one click at time t: level 3/2/1 (sub = an in-between click, softer and lower)
function voice(out, sound, t, level, sub, count) {
  const g = audio.createGain();
  g.connect(out);
  const loud = sub ? .32 : [0, .55, .78, 1][level];
  if (sound === "hout") {
    const s = audio.createBufferSource(), f = audio.createBiquadFilter();
    s.buffer = noiseBuf(); f.type = "bandpass"; f.Q.value = 6;
    f.frequency.value = count ? 3400 : sub ? 1300 : [0, 1700, 2200, 2800][level];
    g.gain.setValueAtTime(loud * 2.4, t);
    s.connect(f).connect(g); s.start(t); s.stop(t + .07);
    return;
  }
  const o = audio.createOscillator(), piep = sound === "piep";
  o.type = piep ? "sine" : "triangle";
  o.frequency.value = count ? (piep ? 1975 : 2400) : sub ? (piep ? 660 : 800) : piep ? [0, 880, 1175, 1568][level] : [0, 1000, 1350, 1800][level];
  const len = piep ? .09 : .035;
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud * .6, t + .002);
  g.gain.exponentialRampToValueAtTime(.0001, t + len);
  o.connect(g); o.start(t); o.stop(t + len + .01);
}

let keyHandler = null, freshCss = false;

function metronomeScreen() {
  app.className = "";
  let c = conf(), run = null, taps = [];
  const save = () => { prefs.mt = c; savePrefs(); drawRows(); };

  const faster = r => {
    if (r.cur === c.target) return;
    const s = Math.max(1, c.step);
    r.cur = r.cur < c.target ? Math.min(c.target, r.cur + s) : Math.max(c.target, r.cur - s);
  };
  // ---- the engine: schedules a little ahead on the audio clock, reads the settings at every beat ----
  const start = () => {
    stopMetronome();
    ensureAudio();
    const out = audio.createGain(); out.gain.value = c.vol; out.connect(audio.destination);
    const t0 = audio.currentTime + .12;
    run = { out, next: t0, t0, beat: 0, bar: c.countIn ? -1 : 0, cur: c.bpm, start: c.bpm, silent: false, queue: [], shown: null, endAt: 0, raf: 0 };
    const r = run;
    const tick = () => {
      const ahead = document.hidden ? 1.5 : .15;
      while (r.next < audio.currentTime + ahead && !r.endAt) {
        if (r.beat >= c.beats) r.beat = 0;
        const b = r.beat, t = r.next;
        if (b === 0 && r.bar >= 0) {
          // a new bar: stop when the time is up, a step faster, silent or not
          if (c.stopAfter && t - r.t0 >= c.stopAfter * 60) { r.endAt = t; break; }
          // a step faster every n bars
          if (c.speed && c.speedBy !== "time" && r.bar > 0 && r.bar % Math.max(1, c.every) === 0) faster(r);
          r.silent = !!c.gap && r.bar % (Math.max(1, c.on) + Math.max(1, c.off)) >= Math.max(1, c.on);
        }
        // or by time: on the first beat once the next n seconds are up (counted from the first real beat)
        if (r.bar >= 0) {
          if (r.stepT == null) r.stepT = t;
          if (c.speed && c.speedBy === "time" && t - r.stepT >= c.everySec - .02) { r.stepT += c.everySec; faster(r); }
        }
        const count = r.bar < 0, lv = count ? (b === 0 ? 3 : 2) : accOf(c)[b], spb = 60 / r.cur;
        // "Stille tellen": this beat drops out (the ones you chose, or by chance)
        const missing = !count && !r.silent && c.missOn && (c.missRand ? Math.random() * 100 < c.missPct : missOf(c).includes(b));
        if (!r.silent && !missing) {
          if (lv > 0) voice(r.out, c.sound, t, lv, false, count);
          if (!count) {
            const subs = c.sub === "sw" ? [2 / 3] : Array.from({ length: (+c.sub || 1) - 1 }, (_, k) => (k + 1) / c.sub);
            subs.forEach(f => voice(r.out, c.sound, t + f * spb, 1, true));
          }
        }
        r.queue.push({ t, b, bar: r.bar, silent: r.silent || missing, gap: r.silent, lv, bpm: r.cur });
        r.next += spb; r.beat++;
        if (r.beat >= c.beats) { r.beat = 0; r.bar++; }
      }
    };
    tick();
    const timer = r.timer = setInterval(tick, 25);
    setMetro({ bpm: c.bpm, timer, onStop: () => cleanup(r), visual: null });
    keepAwake(true);
    const frame = () => {
      if (run !== r) return;
      const now = audio.currentTime - (audio.outputLatency || audio.baseLatency || 0);
      let hit = null;
      while (r.queue.length && r.queue[0].t <= now) hit = r.queue.shift();
      if (hit) show(hit);
      if (r.endAt && audio.currentTime >= r.endAt) { stopMetronome(); toast("Tijd om: " + c.stopAfter + " min geoefend"); return; }
      const secs = Math.max(0, Math.floor(audio.currentTime - r.t0));
      const tm = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
      if (clock.textContent !== tm) clock.textContent = tm;
      r.raf = requestAnimationFrame(frame);
    };
    r.raf = requestAnimationFrame(frame);
    drawPlay();
  };
  const cleanup = r => {
    clearInterval(r.timer); cancelAnimationFrame(r.raf);
    try { r.out.gain.setTargetAtTime(0, audio.currentTime, .01); setTimeout(() => r.out.disconnect(), 300); } catch (e) {}
    if (run !== r) return;
    run = null; keepAwake(false);
    if (r.cur !== r.start) toast("Je haalde " + r.cur + " bpm");
    if (document.body.contains(root)) { drawPlay(); drawBpm(); drawBeats(); ring.classList.remove("silent", "count"); ringNum.textContent = "1"; barInfo.textContent = ""; clock.textContent = ""; }
  };
  const toggle = () => run ? stopMetronome() : start();
  // what the screen shows follows the sound: the beat that is heard now
  const show = q => {
    const count = q.bar < 0;
    ringNum.textContent = String(q.b + 1);
    ring.classList.toggle("count", count);
    ring.classList.toggle("silent", q.silent);
    ring.classList.toggle("one", q.lv === 3 && !count);
    if (!q.silent || count) ring.animate([{ transform: "scale(" + (q.lv === 3 ? 1.12 : 1.06) + ")" }, { transform: "scale(1)" }], { duration: Math.min(260, 60000 / q.bpm * .8), easing: "ease-out" });
    [...beatsRow.children].forEach((d, i) => d.classList.toggle("now", i === q.b));
    barInfo.textContent = count ? "Aftellen… " + (c.beats - q.b) : q.gap ? "Stil: tel zelf door · maat " + (q.bar + 1) : "Maat " + (q.bar + 1);
    if (q.bpm !== shownBpm) drawBpm(q.bpm);
  };

  // ---- tempo ----
  let shownBpm = 0;
  const setBpm = b => {
    c.bpm = clamp(b); save();
    if (run) { run.cur = c.bpm; run.start = c.bpm; }
    drawBpm();
  };
  const bpmIn = el("input", { class: "mtr-bpm", type: "number", inputmode: "numeric", min: MIN, max: MAX, "aria-label": "Tempo in bpm", "data-notr": "" });
  bpmIn.onchange = () => setBpm(bpmIn.value);
  bpmIn.onfocus = () => bpmIn.select();
  const tempoTxt = el("div", { class: "mtr-tempo", "data-notr": "" });
  const slider = el("input", { type: "range", class: "mtr-slider", min: MIN, max: MAX, step: 1, "aria-label": "Tempo" });
  slider.oninput = () => setBpm(slider.value);
  const drawBpm = b => {
    const v = b || (run ? run.cur : c.bpm);
    shownBpm = v;
    if (document.activeElement !== bpmIn) bpmIn.value = v;
    slider.value = v;
    tempoTxt.textContent = tempoName(v);
    goal.textContent = c.speed ? (run ? run.start : c.bpm) + " → " + c.target + " bpm" : "";
  };
  // − and +: hold to keep going
  const hold = (label, d, aria) => {
    const b = el("button", { class: "mtr-step", "aria-label": aria }, label);
    let t1 = 0, t2 = 0;
    const end = () => { clearTimeout(t1); clearInterval(t2); };
    b.addEventListener("pointerdown", e => { e.preventDefault(); setBpm((run ? run.cur : c.bpm) + d); t1 = setTimeout(() => { t2 = setInterval(() => setBpm((run ? run.cur : c.bpm) + d), 70); }, 420); });
    ["pointerup", "pointerleave", "pointercancel"].forEach(x => b.addEventListener(x, end));
    b.addEventListener("click", e => { if (e.detail === 0) setBpm((run ? run.cur : c.bpm) + d); });   // keyboard
    return b;
  };
  // tap: the average of your last taps (a pause of 2 seconds starts over)
  const tapBtn = el("button", { class: "mtr-tap" }, "Tik het tempo");
  const tap = () => {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now); if (taps.length > 6) taps.shift();
    if (taps.length >= 2) setBpm(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
    tapBtn.animate([{ transform: "scale(.94)" }, { transform: "scale(1)" }], { duration: 140 });
    tapBtn.textContent = taps.length < 2 ? "Tik nog eens…" : "Tik het tempo";
  };
  tapBtn.addEventListener("pointerdown", e => { e.preventDefault(); tap(); });
  tapBtn.addEventListener("click", e => { if (e.detail === 0) tap(); });

  // ---- the beat ring and the play button ----
  const ringNum = el("b", { "data-notr": "" }, "1");
  const ring = el("button", { class: "mtr-ring", "aria-label": "Start of stop" }, ringNum);
  ring.onclick = toggle;
  const barInfo = el("div", { class: "mtr-barinfo" });
  const clock = el("div", { class: "mtr-clock", "data-notr": "" });
  const goal = el("div", { class: "mtr-goal", "data-notr": "" });
  const playBtn = el("button", { class: "primary mtr-play" });
  playBtn.onclick = toggle;
  const drawPlay = () => { playBtn.textContent = ""; playBtn.append(icon(run ? "stop" : "play", 18), run ? " Stop" : " Start"); ring.classList.toggle("run", !!run); };

  // ---- time signature and the level of every beat ----
  const beatsRow = el("div", { class: "mtr-beats" });
  const drawBeats = () => {
    const a = accOf(c);
    beatsRow.textContent = "";
    beatsRow.classList.toggle("many", c.beats > 8);
    const miss = c.missOn && !c.missRand ? missOf(c) : [];
    a.forEach((lv, i) => beatsRow.append(el("button", { class: "mtr-beat l" + lv + (miss.includes(i) ? " miss" : ""), "aria-label": "Tel " + (i + 1),
      title: "Tik: accent, middel, normaal of stil", onclick: () => { const n = accOf(c).slice(); n[i] = (n[i] + 3) % 4; c.acc[sig(c)] = n; save(); drawBeats(); } },
      el("i"), el("small", { "data-notr": "" }, String(i + 1)))));
    drawMiss();
  };
  const setSig = (beats, unit) => { c.beats = Math.max(1, Math.min(16, beats)); c.unit = unit; save(); drawBeats(); };
  // the time signature: two wheels, beats per bar over the note value
  const wheels = [];
  const W = (...a) => { const w = wheel(...a); wheels.push(w); return el("div", { class: "wh-wrap" }, w); };
  const syncWheels = () => wheels.forEach(w => w.sync());
  const field = (label, w) => el("div", { class: "wh-field" }, el("span", { class: "wh-lbl" }, label), w);
  // the time signature: chips (beats, note value, the common ones), one tap and you see them all
  const chipRow = (vals, cur, pick, fmt) => el("div", { class: "mtr-chips" }, vals.map(v =>
    el("button", { type: "button", class: "small" + (cur(v) ? " on" : ""), "data-notr": "", onclick: () => pick(v) }, fmt ? fmt(v) : String(v))));
  const sigBox = el("div");
  const drawSig = () => {
    sigBox.textContent = "";
    const redo = f => v => { f(v); drawSig(); };
    sigBox.append(el("p", { class: "label" }, "Tellen"), chipRow(range(1, 16), v => v === c.beats, redo(v => setSig(v, c.unit))),
      el("p", { class: "label" }, "Noot"), chipRow(UNITS, v => v === c.unit, redo(v => setSig(c.beats, v))),
      el("p", { class: "label" }, "Snel kiezen"), chipRow(["4/4", "3/4", "2/4", "6/8", "12/8", "5/4", "7/8"], v => v === sig(c), redo(v => { const [b, u] = v.split("/").map(Number); setSig(b, u); })));
  };

  // ---- the options ----
  const seg = (list, key, after) => {
    const box = el("div", { class: "mtr-chips" });
    const draw = () => { box.textContent = ""; list.forEach(([v, n]) => box.append(el("button", { class: "small" + (c[key] === v ? " on" : ""), onclick: () => { c[key] = v; save(); draw(); after && after(); } }, n))); };
    draw(); return box;
  };
  const num = (key, values, label, aria, fmt) => field(label, W(values, () => c[key], v => { c[key] = v; save(); drawBpm(); }, aria || label, fmt));
  const speedBars = num("every", range(1, 32), "Elke … maten"), speedTime = num("everySec", SECS, "Elke …", "Elke … seconden of minuten", secTxt);
  speedBars.hidden = c.speedBy === "time"; speedTime.hidden = c.speedBy !== "time";
  // a switch; what belongs to it folds open under it when it's on
  const option = (key, label, hint, ...body) => {
    const sw = el("input", { type: "checkbox", class: "mtr-sw", checked: !!c[key] });
    const more = body.length ? el("div", { class: "mtr-more", hidden: !c[key] }, body) : null;
    sw.onchange = () => {
      c[key] = sw.checked; save(); drawBpm(); drawBeats();
      if (more) { more.hidden = !sw.checked; if (sw.checked) requestAnimationFrame(syncWheels); }
    };
    const help = hint ? el("small", { hidden: true }, hint) : null;
    const info = hint ? el("button", { type: "button", class: "lib-info mtr-i", "aria-label": "Uitleg", "aria-expanded": "false", onclick: e => {
      e.preventDefault(); e.stopPropagation(); help.hidden = !help.hidden; info.setAttribute("aria-expanded", String(!help.hidden)); } }, icon("info", 16)) : null;
    return el("div", { class: "mtr-opt" }, el("label", { class: "mtr-optrow" }, el("span", { class: "grow" }, el("b", null, label), info, help), sw), more);
  };
  // "Stille tellen": tap the beats that drop out (they follow the time signature), or let chance pick
  const missRow = el("div", { class: "mtr-miss" });
  const drawMiss = () => {
    missRow.textContent = "";
    const sel = missOf(c);
    for (let i = 0; i < c.beats; i++) missRow.append(el("button", { class: "mtr-missb" + (sel.includes(i) ? " on" : ""), "aria-label": "Tel " + (i + 1), "aria-pressed": sel.includes(i) ? "true" : "false", "data-notr": "",
      onclick: () => { const n = missOf(c); c.missSel[sig(c)] = n.includes(i) ? n.filter(x => x !== i) : n.concat(i).sort((a, b) => a - b); save(); drawBeats(); } }, String(i + 1)));
    missFixed.hidden = c.missRand; missRandBox.hidden = !c.missRand;
  };
  const missFixed = el("div", null, missRow, el("p", { class: "hint" }, "Tik op de tellen die wegvallen. Hou ze zelf, de klik komt terug op de andere tellen."));
  const missRandBox = el("div", null, el("div", { class: "wh-row" }, num("missPct", range(10, 90, 10), "Kans", "Kans per tel", v => v + "%")),
    el("p", { class: "hint" }, "Elke tel kan wegvallen, je weet niet welke. Blijf zelf in de tijd."));
  const missMode = seg([[false, "Kies tellen"], [true, "Willekeurig"]], "missRand", () => { drawBeats(); requestAnimationFrame(syncWheels); });
  const vol = el("input", { type: "range", min: 0, max: 1, step: .05, value: c.vol, class: "mtr-slider", "aria-label": "Volume" });
  vol.oninput = () => { c.vol = +vol.value; save(); if (run) run.out.gain.setTargetAtTime(c.vol, audio.currentTime, .02); };
  const stopWheel = W(STOPS, () => c.stopAfter, v => { c.stopAfter = v; save(); }, "Stoppen na", m => m ? m + " min" : "Nooit");

  // ---- saved setups ----
  const presetBox = el("div", { class: "mtr-chips" });
  const presetName = p => p.bpm + " · " + p.beats + "/" + p.unit + (SUB_MARK[p.sub] ? " · " + SUB_MARK[p.sub] : "");
  const drawPresets = () => {
    presetBox.textContent = "";
    c.presets.forEach((p, i) => presetBox.append(el("span", { class: "mtr-preset" },
      el("button", { class: "small", "data-notr": "", onclick: () => { Object.assign(c, { bpm: p.bpm, beats: p.beats, unit: p.unit, sub: p.sub }); if (p.acc) c.acc[sig(c)] = p.acc; save(); if (run) { run.cur = c.bpm; run.start = c.bpm; } drawAll(); } }, presetName(p)),
      el("button", { class: "small mtr-x", "aria-label": "Verwijderen", onclick: () => { c.presets.splice(i, 1); save(); drawPresets(); } }, "×"))));
    presetBox.append(el("button", { class: "small", onclick: () => {
      const p = { bpm: c.bpm, beats: c.beats, unit: c.unit, sub: c.sub, acc: accOf(c).slice() };
      if (c.presets.some(x => presetName(x) === presetName(p))) return toast("Die staat er al");
      c.presets.push(p); if (c.presets.length > 20) c.presets.shift(); save(); drawPresets();
    } }, "+ Bewaar deze"));
  };

  const drawAll = () => { drawBpm(); drawBeats(); drawPlay(); drawPresets(); drawRows(); syncWheels(); };
  // time signature, subdivision and sound: a row each with its value; a tap opens a small sheet
  const valOf = {
    sig: () => sig(c),
    sub: () => (SUBS.find(([v]) => v === c.sub) || SUBS[0])[1],
    sound: () => (SOUNDS.find(([v]) => v === c.sound) || SOUNDS[0])[1] + " · " + Math.round(c.vol * 100) + "%"
  };
  const vals = {};
  function drawRows() { Object.keys(vals).forEach(k => { vals[k].textContent = valOf[k](); }); }
  const sheet = (title, ...body) => {
    const ov = overlay(title, ...body, el("div", { class: "row", style: "justify-content:flex-end;margin-top:14px" }, el("button", { class: "primary", onclick: () => ov.remove() }, "Klaar")));
    ov.canClose = () => true;   // everything applies at once: nothing to throw away
  };
  const setRow = (key, ic, label, open) => {
    vals[key] = el("span", { class: "hint mtr-val", "data-notr": key === "sig" ? "" : null });
    return el("button", { type: "button", class: "mtr-setrow", onclick: open }, icon(ic, 20), el("span", { class: "grow" }, label), vals[key], icon("right", 18));
  };
  const setRows = el("section", { class: "card mtr-sets" },
    setRow("sig", "metronome", "Maatsoort", () => { drawSig(); sheet("Maatsoort", sigBox); }),
    setRow("sub", "note", "Onderverdeling", () => sheet("Onderverdeling", seg(SUBS, "sub"))),
    setRow("sound", "volume", "Geluid", () => { vol.value = c.vol; sheet("Geluid", seg(SOUNDS, "sound"), el("label", { class: "field", style: "margin-top:10px" }, "Volume", vol)); }));
  vol.addEventListener("change", drawRows);

  const root = el("div", { class: "mtr" },
    el("section", { class: "card mtr-main" },
      el("div", { class: "mtr-top" },
        hold("−5", -5, "5 bpm trager"), hold("−", -1, "Trager"),
        el("div", { class: "mtr-bpmbox" }, bpmIn, el("span", { class: "mtr-unit" }, "bpm"), tempoTxt),
        hold("+", 1, "Sneller"), hold("+5", 5, "5 bpm sneller")),
      slider,
      el("div", { class: "mtr-stage" }, ring, el("div", { class: "mtr-side" }, barInfo, clock, goal)),
      beatsRow,
      el("p", { class: "hint", style: "text-align:center;margin:2px 0 12px" }, "Tik op een tel: accent, middel, normaal of stil."),
      el("div", { class: "row mtr-actions" }, playBtn, tapBtn)),
    setRows,
    el("section", { class: "card" },
      el("p", { class: "label" }, "Oefenen"),
      option("countIn", "Eén maat aftellen", "Eerst een maat hogere tikken, dan begin je samen met de klik."),
      option("speed", "Sneller worden", "De klik gaat zelf omhoog, tot je doel.",
        seg([["bars", "Per maten"], ["time", "Per tijd"]], "speedBy", () => { speedBars.hidden = c.speedBy === "time"; speedTime.hidden = c.speedBy !== "time"; requestAnimationFrame(syncWheels); }),
        el("div", { class: "wh-row" }, num("step", range(1, 20), "+ bpm", "Stap in bpm"),
          speedBars, speedTime, num("target", range(MIN, MAX), "Doel (bpm)")),
        el("p", { class: "hint" }, "Begin op een tempo dat lukt. Kies een doel lager dan je tempo om juist trager te worden.")),
      option("gap", "Stille maten", "Een paar maten klik, dan een paar maten stil.",
        el("div", { class: "wh-row" }, num("on", range(1, 16), "Maten klik"), num("off", range(1, 16), "Maten stil")),
        el("p", { class: "hint" }, "In de stille maten hou je zelf de tijd. Zit je nog gelijk als de klik terugkomt?")),
      option("missOn", "Stille tellen", "Tellen die wegvallen in elke maat.", missMode, missFixed, missRandBox),
      el("div", { class: "mtr-opt" }, el("div", { class: "mtr-optrow" }, el("span", null, el("b", null, "Stoppen na")), stopWheel))),
    el("section", { class: "card" },
      el("p", { class: "label" }, "Bewaard"),
      presetBox),
    el("p", { class: "hint mtr-keys" }, "Toetsen: spatie = start/stop, ↑ ↓ = tempo, T = tikken."));

  app.append(el("div", { class: "top" }, el("a", { class: "btn small back", href: "#/" }, "← Terug"),
    el("h1", { class: "grow", style: "font-size:1.25em;margin:0" }, "Metronoom")), root);
  drawAll();
  requestAnimationFrame(syncWheels);
  // the screen's styles missing (an older app.css from a cache, right after an update): fetch it fresh once
  requestAnimationFrame(() => {
    const w = root.querySelector(".wh");
    if (!w || getComputedStyle(w).overflowY === "auto" || freshCss) return;
    freshCss = true;
    const link = document.querySelector('link[rel="stylesheet"][href*="app.css"]');
    if (!link) return;
    const n = link.cloneNode();
    n.href = link.href.split("?")[0] + "?v=" + Date.now();
    n.onload = () => { link.remove(); syncWheels(); };
    link.after(n);
  });

  if (keyHandler) document.removeEventListener("keydown", keyHandler);
  keyHandler = e => {
    if (!document.body.contains(root)) { document.removeEventListener("keydown", keyHandler); keyHandler = null; return; }
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".overlay")) return;
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "range" && e.target.type !== "checkbox";
    if (e.key === " " && !typing && e.target.tagName !== "BUTTON") { e.preventDefault(); toggle(); }
    else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !typing && e.target.type !== "range") { e.preventDefault(); setBpm((run ? run.cur : c.bpm) + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 5 : 1)); }
    else if ((e.key === "t" || e.key === "T") && !typing) tap();
  };
  document.addEventListener("keydown", keyHandler);
}

export { metronomeScreen };
