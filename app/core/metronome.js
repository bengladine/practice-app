import { current } from "../router.js";
import { el } from "./dom.js";
import { secState } from "./state.js";

// ================= metronome =================
let audio = null, metro = null;
// time signature → beats per bar + where the groups of three start (6/8: 1 2 3 4 5 6 → accents on 1 and 4)
const MAATSOORTEN = ["4/4", "3/4", "2/4", "6/8", "12/8", "9/8", "5/4", "7/8"];
function meterOf(maat) {
  const m = String(maat || "4/4").match(/^(\d+)\/(\d+)$/);
  const n = m ? Math.max(1, Math.min(16, +m[1])) : 4, d = m ? +m[2] : 4;
  const groups = d === 8 && n % 3 === 0 && n > 3 ? Array.from({ length: n / 3 - 1 }, (_, i) => (i + 1) * 3) : [];
  return { bar: n, groups };
}
const maatOf = (song, key) => (key && secState(song, key).maat) || song.maat || "4/4";
function startMetronome(bpm, onStop, maat) {
  const { bar, groups } = meterOf(maat);
  stopMetronome();
  audio = audio || new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  let next = audio.currentTime + 0.1, beat = 0;
  const tick = () => {
    while (next < audio.currentTime + 0.2) {
      const o = audio.createOscillator(), g = audio.createGain();
      const b = beat % bar;
      o.frequency.value = b === 0 ? 1500 : groups.includes(b) ? 1250 : 1000;
      g.gain.setValueAtTime(0.5, next); g.gain.exponentialRampToValueAtTime(0.001, next + 0.05);
      o.connect(g).connect(audio.destination); o.start(next); o.stop(next + 0.06);
      next += 60 / bpm; beat++;
    }
  };
  const t0 = next;
  tick();
  metro = { bpm, timer: setInterval(tick, 50), onStop, visual: { t0, bpm, bar, groups, maat: maat || "4/4" } };
  vizStart();
}
function stopMetronome() {
  if (!metro) return;
  clearInterval(metro.timer);
  const f = metro.onStop; metro = null; f && f();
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
  const box = el("div", { class: "mt", role: "status" }, svg, dots,
    el("div", { class: "mt-side" }, bpmTxt, el("button", { class: "small mt-stop", onclick: () => stopMetronome() }, "■ Stop")));
  document.body.append(box);
  viz = { box, arm, weight, bpmTxt, dots, raf: 0, bar: 0, bpm: 0, maat: "" };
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
    if (v.bar !== m.bar) {
      v.bar = m.bar; v.dots.textContent = "";
      for (let i = 0; i < m.bar; i++) v.dots.append(el("i", { class: i === 0 ? "one" : (m.groups || []).includes(i) ? "grp" : null }));
      v.dots.classList.toggle("many", m.bar > 4);
    }
    const lat = (audio.outputLatency || audio.baseLatency || 0);
    const beats = (audio.currentTime - lat - m.t0) * m.bpm / 60;
    const angle = 26 * Math.cos(Math.PI * beats);                 // at the end of the swing on every beat
    v.arm.setAttribute("transform", "rotate(" + (beats < 0 ? 26 : angle).toFixed(2) + " 60 128)");
    const n = Math.floor(beats), idx = ((n % m.bar) + m.bar) % m.bar;
    [...v.dots.children].forEach((d, i) => d.classList.toggle("f", beats >= 0 && i === idx));
    v.raf = requestAnimationFrame(frame);
  };
  v.raf = requestAnimationFrame(frame);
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
export function setMetro(v) { return (metro = v); }

export { MAATSOORTEN, audio, keepAwake, maatOf, meterOf, metro, startMetronome, stopMetronome, viz, vizEl, vizStart, wake };
