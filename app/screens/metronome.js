import { app, el, prefs, savePrefs, toast } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { audio, keepAwake, meterOf, setMetro, stopMetronome } from "../core/metronome.js";
import { ensureAudio } from "../guitar/sound.js";

// ================= metronome (#/metronoom) =================
// A full metronome of its own, next to the tuner: tempo (−/+, slider, type it, tap it), time signature (1–16 beats,
// /4 or /8), a level per beat (tap a beat: accent → middle → normal → silent), subdivisions (8ths, triplets, 16ths,
// swing), three sounds and a volume, a count-in bar, speed training (+n bpm every n bars up to a goal), gaps in the
// click (n bars on, n bars silent), a timer that stops after n minutes, and saved setups. Everything is kept per
// device (prefs.mt) and applies at once while it plays. It shares the app's on/off (core/metronome.js: setMetro), so
// leaving the screen or starting another click stops it. Keys: space = start/stop, ↑/↓ = ±1 bpm (shift: ±5), T = tap.
const MIN = 20, MAX = 300;
const DEFAULTS = { bpm: 100, beats: 4, unit: 4, acc: {}, sub: 1, sound: "klik", vol: .8, countIn: false,
  speed: false, step: 5, every: 4, target: 140, gap: false, on: 2, off: 2, stopAfter: 0, presets: [] };
const QUICK = ["2/4", "3/4", "4/4", "5/4", "6/8", "7/8", "9/8", "12/8"];
const SUBS = [[1, "Geen"], [2, "8sten"], [3, "Triolen"], [4, "16den"], ["sw", "Swing"]];
const SOUNDS = [["klik", "Klik"], ["hout", "Hout"], ["piep", "Piep"]];
const STOPS = [0, 1, 2, 5, 10, 15, 20, 30, 45, 60];
const TEMPI = [[24, "Larghissimo"], [40, "Grave"], [60, "Largo"], [66, "Larghetto"], [76, "Adagio"], [108, "Andante"],
  [120, "Moderato"], [156, "Allegro"], [176, "Vivace"], [200, "Presto"], [999, "Prestissimo"]];
const tempoName = b => TEMPI.find(([t]) => b < t)[1];
const clamp = b => Math.max(MIN, Math.min(MAX, Math.round(+b) || 100));

const conf = () => {
  const c = Object.assign({}, DEFAULTS, prefs.mt || {});
  c.acc = Object.assign({}, c.acc); c.presets = (c.presets || []).slice();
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
const SUB_MARK = { 2: "♫", 3: "³", 4: "♬", sw: "swing" };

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

let keyHandler = null;

function metronomeScreen() {
  app.className = "";
  let c = conf(), run = null, taps = [];
  const save = () => { prefs.mt = c; savePrefs(); };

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
          if (c.speed && r.bar > 0 && r.bar % Math.max(1, c.every) === 0 && r.cur !== c.target) {
            const s = Math.max(1, c.step);
            r.cur = r.cur < c.target ? Math.min(c.target, r.cur + s) : Math.max(c.target, r.cur - s);
          }
          r.silent = !!c.gap && r.bar % (Math.max(1, c.on) + Math.max(1, c.off)) >= Math.max(1, c.on);
        }
        const count = r.bar < 0, lv = count ? (b === 0 ? 3 : 2) : accOf(c)[b], spb = 60 / r.cur;
        if (!r.silent) {
          if (lv > 0) voice(r.out, c.sound, t, lv, false, count);
          if (!count) {
            const subs = c.sub === "sw" ? [2 / 3] : Array.from({ length: (+c.sub || 1) - 1 }, (_, k) => (k + 1) / c.sub);
            subs.forEach(f => voice(r.out, c.sound, t + f * spb, 1, true));
          }
        }
        r.queue.push({ t, b, bar: r.bar, silent: r.silent, lv, bpm: r.cur });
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
    barInfo.textContent = count ? "Aftellen… " + (c.beats - q.b) : q.silent ? "Stil: tel zelf door · maat " + (q.bar + 1) : "Maat " + (q.bar + 1);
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
    a.forEach((lv, i) => beatsRow.append(el("button", { class: "mtr-beat l" + lv, "aria-label": "Tel " + (i + 1),
      title: "Tik: accent, middel, normaal of stil", onclick: () => { const n = accOf(c).slice(); n[i] = (n[i] + 3) % 4; c.acc[sig(c)] = n; save(); drawBeats(); } },
      el("i"), el("small", { "data-notr": "" }, String(i + 1)))));
    beatsTxt.textContent = c.beats; unitSeg.querySelectorAll("button").forEach(b => b.classList.toggle("on", +b.dataset.u === c.unit));
    quick.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.s === sig(c)));
  };
  const setSig = (beats, unit) => { c.beats = Math.max(1, Math.min(16, beats)); c.unit = unit; save(); drawBeats(); };
  const beatsTxt = el("b", { class: "mtr-num", "data-notr": "" });
  const unitSeg = el("div", { class: "seg mtr-seg" }, [4, 8].map(u => el("button", { "data-u": u, "data-notr": "", onclick: () => setSig(c.beats, u) }, "/" + u)));
  const quick = el("div", { class: "mtr-chips" }, QUICK.map(s => el("button", { class: "small", "data-s": s, "data-notr": "", onclick: () => { const [n, d] = s.split("/"); setSig(+n, +d); } }, s)));

  // ---- the options ----
  const seg = (list, key, after) => {
    const box = el("div", { class: "mtr-chips" });
    const draw = () => { box.textContent = ""; list.forEach(([v, n]) => box.append(el("button", { class: "small" + (c[key] === v ? " on" : ""), onclick: () => { c[key] = v; save(); draw(); after && after(); } }, n))); };
    draw(); return box;
  };
  const num = (key, min, max) => { const i = el("input", { type: "number", inputmode: "numeric", min, max, value: c[key], style: "width:4.5em" });
    i.onchange = () => { c[key] = Math.max(min, Math.min(max, Math.round(+i.value) || DEFAULTS[key])); i.value = c[key]; save(); drawBpm(); }; return i; };
  const check = (key, label, after) => { const i = el("input", { type: "checkbox", checked: !!c[key] }); i.onchange = () => { c[key] = i.checked; save(); drawBpm(); after && after(); }; return el("label", { class: "check" }, i, label); };
  const vol = el("input", { type: "range", min: 0, max: 1, step: .05, value: c.vol, class: "mtr-slider", "aria-label": "Volume" });
  vol.oninput = () => { c.vol = +vol.value; save(); if (run) run.out.gain.setTargetAtTime(c.vol, audio.currentTime, .02); };
  const stopSel = el("select");
  STOPS.forEach(m => stopSel.append(el("option", { value: m, selected: m === c.stopAfter }, m ? m + " min" : "Nooit")));
  stopSel.onchange = () => { c.stopAfter = +stopSel.value; save(); };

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

  const drawAll = () => { drawBpm(); drawBeats(); drawPlay(); drawPresets(); subSeg.replaceWith(subSeg = seg(SUBS, "sub")); };
  let subSeg = seg(SUBS, "sub");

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
    el("section", { class: "card" },
      el("p", { class: "label" }, "Maatsoort"),
      el("div", { class: "row mtr-sig" },
        el("button", { class: "small mtr-pm", "aria-label": "Minder tellen", onclick: () => setSig(c.beats - 1, c.unit) }, "−"),
        beatsTxt,
        el("button", { class: "small mtr-pm", "aria-label": "Meer tellen", onclick: () => setSig(c.beats + 1, c.unit) }, "+"),
        unitSeg),
      quick,
      el("p", { class: "label" }, "Onderverdeling"),
      subSeg,
      el("p", { class: "label" }, "Geluid"),
      seg(SOUNDS, "sound"),
      el("label", { class: "field", style: "margin-top:6px" }, "Volume", vol)),
    el("section", { class: "card" },
      el("p", { class: "label" }, "Oefenen"),
      check("countIn", "Eén maat aftellen"),
      el("p", { class: "hint" }, "Eerst een maat hogere tikken, dan begin je samen met de klik."),
      check("speed", "Sneller worden"),
      el("p", { class: "row mtr-opts" }, "+", num("step", 1, 20), "bpm elke", num("every", 1, 32), "maten, tot", num("target", MIN, MAX), "bpm"),
      el("p", { class: "hint" }, "Begin op een tempo dat lukt; de klik gaat zelf omhoog. Kies een doel lager dan je tempo om juist trager te worden."),
      check("gap", "Gaten in de klik"),
      el("p", { class: "row mtr-opts" }, num("on", 1, 16), "maten klik,", num("off", 1, 16), "maten stil"),
      el("p", { class: "hint" }, "In de stille maten hou je zelf de tijd. Zit je nog gelijk als de klik terugkomt?"),
      el("label", { class: "field", style: "margin-top:10px" }, "Stoppen na", stopSel)),
    el("section", { class: "card" },
      el("p", { class: "label" }, "Bewaard"),
      presetBox,
      el("p", { class: "hint" }, "Bewaar je tempo, maatsoort en onderverdeling, en zet ze later met één tik terug.")),
    el("p", { class: "hint mtr-keys" }, "Toetsen: spatie = start/stop, ↑ ↓ = tempo, T = tikken."));

  app.append(el("div", { class: "top" }, el("a", { class: "btn small back", href: "#/" }, "← Terug"),
    el("h1", { class: "grow", style: "font-size:1.25em;margin:0" }, "Metronoom")), root);
  drawAll();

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
