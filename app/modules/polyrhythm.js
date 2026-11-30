import { el } from "../core/dom.js";
import { audio, metro, setMetro, stopMetronome, vizStart } from "../core/metronome.js";
import { secState } from "../core/state.js";
import { field } from "../screens/forms.js";
import { ensureAudio, master } from "../guitar/sound.js";
import { sel } from "./index.js";

// ================= module: polyritme (drums) =================
// Two click layers at once in a ratio a:b (3:2, 4:3, …), each with its own sound; either can be muted, so you play
// one layer while you hear the other. Item fields: a, b (2–9, a ≠ b), soundA, soundB, mute ("none" / "a" / "b"),
// accent (the shared downbeat louder), bpm = tempo of layer B (the pulse): one cycle = b beats.
// The practice screen has quick controls that are not saved: mute, swap, sounds, ratio, volume, fade-out.
const PRESETS = [[3, 2], [2, 3], [4, 3], [3, 4], [5, 4], [5, 3], [7, 4]];
const SOUNDS = [["click-high", "Klik hoog"], ["click-low", "Klik laag"], ["woodblock", "Woodblock"], ["cowbell", "Koebel"],
  ["rimshot", "Rimshot"], ["hihat", "Hi-hat"], ["kick", "Bass drum"]];
const gcd = (x, y) => y ? gcd(y, x % y) : x;
const lcm = (x, y) => x * y / gcd(x, y);
const okRatio = d => d.a >= 2 && d.a <= 9 && d.b >= 2 && d.b <= 9 && d.a !== d.b;
const defaults = s => ({ a: +s.a || 3, b: +s.b || 2, soundA: s.soundA || "click-high", soundB: s.soundB || "click-low",
  mute: s.mute || "none", accent: !!s.accent, bpm: +s.bpm || 80 });

// ---- sounds (synthesised, scheduled on the audio clock) ----
let noise = null;
function noiseBuf() {
  if (noise) return noise;
  noise = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate);
  const y = noise.getChannelData(0); for (let i = 0; i < y.length; i++) y[i] = Math.random() * 2 - 1;
  return noise;
}
function hit(sound, t, vol) {
  const out = audio.createGain(); out.gain.value = vol; out.connect(master || audio.destination);
  const env = (node, peak, dur) => { const g = audio.createGain(); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); node.connect(g).connect(out); return g; };
  const osc = (type, f, dur, peak) => { const o = audio.createOscillator(); o.type = type; o.frequency.value = f; env(o, peak, dur); o.start(t); o.stop(t + dur + .02); return o; };
  const hiss = (type, f, dur, peak) => {
    const s = audio.createBufferSource(), fl = audio.createBiquadFilter(); s.buffer = noiseBuf(); fl.type = type; fl.frequency.value = f;
    s.connect(fl); env(fl, peak, dur); s.start(t); s.stop(t + dur + .02);
  };
  if (sound === "click-high") osc("square", 1600, .04, .25);
  else if (sound === "click-low") osc("square", 700, .05, .3);
  else if (sound === "woodblock") { osc("sine", 1250, .06, .7); osc("triangle", 2500, .02, .2); }
  else if (sound === "cowbell") { osc("square", 540, .25, .15); osc("square", 800, .25, .15); }
  else if (sound === "rimshot") { osc("triangle", 1700, .03, .5); hiss("bandpass", 3000, .05, .8); }
  else if (sound === "hihat") hiss("highpass", 7000, .05, .7);
  else if (sound === "kick") { const o = osc("sine", 150, .3, .9); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + .25); }
}

// counting grid: one syllable per subdivision (lcm(a, b) per cycle), e.g. 3:2 → "1 & a 2 & a"
const SYL = { 1: [], 2: ["&"], 3: ["&", "a"], 4: ["e", "&", "a"] };
function gridCount(a, b) {
  const per = lcm(a, b) / b, out = [];
  for (let beat = 1; beat <= b; beat++) out.push(String(beat), ...(SYL[per] || Array(per - 1).fill("·")));
  return out;
}

// the lanes: A, B, the composite (both) and the counting grid; set(pos 0–1 or null) moves the playhead,
// light(lane, i) flashes a dot
function lanes(d, withGrid) {
  const L = lcm(d.a, d.b);
  const lane = (label, n, cls) => {
    const row = el("div", { class: "pr-lane " + cls }, el("span", { class: "pr-name" }, label));
    const track = el("div", { class: "pr-track" });
    for (let i = 0; i < n.length; i++) track.append(el("i", { class: n[i].cls, style: "left:" + (n[i].p * 100).toFixed(2) + "%" }));
    row.append(track); return { row, dots: [...track.children] };
  };
  const evenly = (n, cls) => Array.from({ length: n }, (_, i) => ({ p: i / n, cls }));
  const comp = [];
  for (let i = 0; i < L; i++) { const A = i % (L / d.a) === 0, B = i % (L / d.b) === 0; if (A || B) comp.push({ p: i / L, cls: A && B ? "ab" : A ? "a" : "b", step: i }); }
  const la = lane("A · " + d.a, evenly(d.a, "a"), "a"), lb = lane("B · " + d.b, evenly(d.b, "b"), "b"), lc = lane("Samen", comp, "c");
  const grid = el("div", { class: "pr-lane grid" }, el("span", { class: "pr-name" }, "Tellen"),
    el("div", { class: "pr-track", "data-notr": "" }, ...gridCount(d.a, d.b).map((s, i) => el("b", { style: "left:" + (i / L * 100).toFixed(2) + "%" }, s))));
  const head = el("div", { class: "pr-head" });
  const box = el("div", { class: "pr" }, la.row, lb.row, lc.row, withGrid ? grid : null, head);
  const flash = n => { n.classList.remove("lit"); void n.offsetWidth; n.classList.add("lit"); };
  return {
    box,
    set: p => { head.style.display = p == null ? "none" : ""; if (p != null) head.style.left = "calc(64px + (100% - 64px) * " + p.toFixed(4) + ")"; },
    light: (step) => {
      if (step % (L / d.a) === 0) flash(la.dots[step / (L / d.a)]);
      if (step % (L / d.b) === 0) flash(lb.dots[step / (L / d.b)]);
      const c = comp.findIndex(x => x.step === step); if (c >= 0) flash(lc.dots[c]);
    }
  };
}

// plays cur (read live, so mute/sound/volume changes are heard at once): one cycle count-in on B, then the layers
function play(cur, bpm, view, onStop) {
  stopMetronome();
  ensureAudio();
  const L = lcm(cur.a, cur.b), step = 60 / bpm * cur.b / L;
  const t0 = audio.currentTime + .12, start = t0 + cur.b * 60 / bpm;       // start = after the count-in
  const timers = [], later = (t, fn) => timers.push(setTimeout(fn, Math.max(0, (t - audio.currentTime) * 1000)));
  let next = t0, i = -L, raf = 0;
  const tick = () => {
    while (next < audio.currentTime + .2) {
      const pos = ((i % L) + L) % L, cycle = Math.floor(i / L), down = pos === 0;
      if (i < 0) { if (pos % (L / cur.b) === 0) hit(cur.soundB, next, (pos === 0 ? 1 : .7) * cur.volB); }
      else {
        const fade = cur.fadeN && Math.floor(cycle / cur.fadeN) % 2 === 1 ? cur.fade : "";
        const vol = down && cur.accent ? 1.6 : 1;
        if (pos % (L / cur.a) === 0 && cur.mute !== "a" && fade !== "a") hit(cur.soundA, next, vol * cur.volA);
        if (pos % (L / cur.b) === 0 && cur.mute !== "b" && fade !== "b") hit(cur.soundB, next, vol * cur.volB);
        const p = pos; later(next, () => view.light(p));
      }
      next += step; i++;
    }
  };
  const frame = () => {
    const lat = audio.outputLatency || audio.baseLatency || 0, t = audio.currentTime - lat;
    view.set(t < start ? null : ((t - start) / (L * step)) % 1);
    raf = requestAnimationFrame(frame);
  };
  tick();
  raf = requestAnimationFrame(frame);
  setMetro({ bpm, timer: setInterval(tick, 40), visual: { t0, bpm, bar: cur.b },
    onStop: () => { timers.forEach(clearTimeout); cancelAnimationFrame(raf); view.set(null); onStop && onStop(); } });
  vizStart();
}

const muteText = d => d.mute === "a" ? "A stil" : d.mute === "b" ? "B stil" : "";

const polyrhythmModule = {
  id: "polyrhythm", kind: "polyritme", instrument: "drums",
  addLabel: "🔀 Polyritme", formName: "polyritme", emptyMessage: "Kies twee verschillende getallen van 2 tot 9",
  icon: "🔀", kicker: () => "Polyritme · drums",
  title: d => ["Polyritme " + d.a + ":" + d.b, muteText(d)].filter(Boolean).join(" · "),
  defaultTempos: s => { const b = +s.bpm || 80; return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])]; },
  practice(item) {
    const cur = Object.assign(defaults(item), { volA: 1, volB: 1, fade: "", fadeN: 0, grid: true });
    let playing = null;                                     // { bpm, btn } while it plays
    const viewBox = el("div", { class: "fb-wrap" });
    let view = null;
    const draw = () => { view = lanes(cur, cur.grid); view.set(null); viewBox.textContent = ""; viewBox.append(view.box); };
    const restart = () => { draw(); if (playing && metro) { const { bpm, btn } = playing; play(cur, bpm, view, () => { btn.classList.remove("on"); playing = null; }); btn.classList.add("on"); playing = { bpm, btn }; } };
    const ratio = sel(PRESETS.map(([a, b]) => [a + ":" + b, a + ":" + b]).concat(PRESETS.some(([a, b]) => a === cur.a && b === cur.b) ? [] : [[cur.a + ":" + cur.b, cur.a + ":" + cur.b]]), cur.a + ":" + cur.b);
    ratio.onchange = () => { [cur.a, cur.b] = ratio.value.split(":").map(Number); restart(); };
    const swap = el("button", { class: "small", onclick: () => {
      [cur.a, cur.b] = [cur.b, cur.a];
      const v = cur.a + ":" + cur.b;
      if (![...ratio.options].some(o => o.value === v)) ratio.append(el("option", { value: v }, v));
      ratio.value = v; restart();
    } }, "⇄ Wissel A en B");
    const layer = k => {
      const K = k.toUpperCase();
      const snd = sel(SOUNDS, cur["sound" + K]); snd.onchange = () => { cur["sound" + K] = snd.value; ensureAudio(); hit(snd.value, audio.currentTime + .02, 1); };
      const mute = el("button", { class: "small" + (cur.mute === k ? " on" : "") });
      const showMute = () => { mute.textContent = cur.mute === k ? "🔇 " + K + " stil" : "🔊 " + K; mute.classList.toggle("on", cur.mute === k); };
      mute.onclick = () => { cur.mute = cur.mute === k ? "none" : k; layers.forEach(l => l.showMute()); };
      showMute();
      const vol = el("input", { type: "range", min: 0, max: 1.5, step: .05, value: 1 });
      vol.oninput = () => { cur["vol" + K] = +vol.value; };
      return { showMute, row: el("div", { class: "row", style: "align-items:center;flex-wrap:wrap;gap:6px" }, el("b", null, "Laag " + K), mute, snd, vol) };
    };
    const layers = [layer("a"), layer("b")];
    const fade = sel([["", "Uit"], ["a", "Laag A"], ["b", "Laag B"]], "");
    const fadeN = sel([["1", "1 cyclus aan, 1 uit"], ["2", "2 cycli aan, 2 uit"], ["4", "4 cycli aan, 4 uit"]], "2");
    fade.onchange = fadeN.onchange = () => { cur.fade = fade.value; cur.fadeN = fade.value ? +fadeN.value : 0; };
    const grid = el("input", { type: "checkbox", checked: true });
    grid.onchange = () => { cur.grid = grid.checked; draw(); };
    draw();
    const cards = [
      el("section", { class: "card" }, el("p", { class: "label" }, "Polyritme"), viewBox,
        el("p", { class: "hint", style: "margin:8px 0 0" }, "Het tempo is dat van laag B (de puls). Eerst één cyclus aftellen op B.")),
      el("section", { class: "card" }, el("p", { class: "label" }, "Snel aanpassen"),
        el("div", { class: "row", style: "align-items:center;gap:6px" }, field("Verhouding", ratio), swap),
        ...layers.map(l => l.row),
        el("div", { class: "grid2" }, field("Uitfaden", fade), field("Hoe vaak", fadeN)),
        el("p", { class: "hint", style: "margin-top:-4px" }, "Uitfaden: die laag valt om de paar cycli weg. Speel hem zelf door en hoor of je nog gelijk zit als hij terugkomt."),
        el("label", { class: "check" }, grid, "Teltekens tonen"))
    ];
    const start = (t, btn) => {
      play(cur, t, view, () => { btn.classList.remove("on"); playing = null; });
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      playing = { bpm: t, btn };
    };
    return { cards, play: start, playLabel: "🔀", hint: "🔀 = beide lagen op dat tempo (laag B)" };
  },
  preview: item => lanes(defaults(item), false).box,
  form(s, preview) {
    const d0 = defaults(s);
    const preset = sel(PRESETS.map(([a, b]) => [a + ":" + b, a + ":" + b]).concat([["eigen", "Eigen…"]]),
      PRESETS.some(([a, b]) => a === d0.a && b === d0.b) ? d0.a + ":" + d0.b : "eigen");
    const num = v => el("input", { type: "number", min: 2, max: 9, value: v });
    const a = num(d0.a), b = num(d0.b);
    const soundA = sel(SOUNDS, d0.soundA), soundB = sel(SOUNDS, d0.soundB);
    const mute = sel([["none", "Beide hoorbaar"], ["a", "Laag A stil"], ["b", "Laag B stil"]], d0.mute);
    const accent = el("input", { type: "checkbox", checked: d0.accent });
    const bpm = el("input", { type: "number", min: 30, max: 300, value: d0.bpm });
    const own = el("div", { class: "grid2" }, field("Laag A (noten per cyclus)", a), field("Laag B (noten per cyclus)", b));
    const status = el("p", { class: "hint" });
    const cur = () => ({ a: Math.round(+a.value), b: Math.round(+b.value), soundA: soundA.value, soundB: soundB.value, mute: mute.value,
      accent: accent.checked, bpm: Math.max(30, Math.min(300, Math.round(+bpm.value) || 80)) });
    const draw = () => {
      own.style.display = preset.value === "eigen" ? "" : "none";
      const d = cur(); preview.textContent = "";
      status.textContent = okRatio(d) ? (d.soundA === d.soundB ? "Kies voor elke laag een ander geluid, dan hoor je ze uit elkaar." : "") : "Kies twee verschillende getallen van 2 tot 9";
      if (okRatio(d)) preview.append(lanes(d, true).box);
    };
    preset.onchange = () => { if (preset.value !== "eigen") [a.value, b.value] = preset.value.split(":"); draw(); };
    a.oninput = b.oninput = draw; soundA.onchange = soundB.onchange = mute.onchange = draw;
    draw();
    const content = [field("Verhouding (A:B)", preset), own,
      el("div", { class: "grid2" }, field("Geluid laag A", soundA), field("Geluid laag B", soundB)),
      field("Stil", mute, "Een laag stil = jij speelt die, je hoort alleen de andere."),
      el("label", { class: "check", style: "margin:6px 0 10px" }, accent, "Accent op de gezamenlijke eerste tel"),
      field("Doeltempo (bpm van laag B)", bpm, "De tempo-trap wordt 60% → 80% → 100% van dit tempo."), status, preview];
    const read = () => { const d = cur(); return okRatio(d) ? d : null; };
    return { content, read };
  },
  onEdit(old, data) {
    if (old.bpm !== data.bpm) data.sections = { main: Object.assign({}, secState(old, "main"), { tempos: null, ticks: [] }) };
  }
};

export { polyrhythmModule };
