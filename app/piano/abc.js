import { backingOn } from "../core/backing.js";
import { el, prefs, savePrefs } from "../core/dom.js";
import { stopMetronome } from "../core/metronome.js";
import { click, startSeq } from "../guitar/sound.js";

// ---- sheet music on screen (abcjs, app/lib/abcjs: loaded the first time a sheet-music module needs it) ----
let loading = null;
function loadAbcjs() {
  if (window.ABCJS) return Promise.resolve(window.ABCJS);
  if (!loading) loading = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = new URL("lib/abcjs/abcjs-basic-min.js", document.baseURI).href;
    s.onload = () => res(window.ABCJS); s.onerror = () => { loading = null; rej(new Error("bladmuziek laden mislukt")); };
    document.head.append(s);
  });
  return loading;
}
// draws abc into a new element (returned right away, filled when abcjs is there); bars light up with .bar(n)
function sheet(abc, opts = {}) {
  // data-notr: the notes, titles and chord symbols are music, not text to translate
  const box = el("div", { class: "sheet-music" + (opts.small ? " small" : ""), "data-notr": "" }, el("p", { class: "hint" }, "…"));
  let lit = [];
  loadAbcjs().then(A => {
    box.textContent = "";
    // narrow staves wrapped at 4 bars a line: readable on a phone (scaled to the width by "resize")
    // a single note (small): a fixed size, no resizing (its padding trick collapses in a small box)
    A.renderAbc(box, abc, opts.small ? { add_classes: true, staffwidth: opts.width || 120, scale: opts.scale || 1.5, paddingleft: 0, paddingright: 0 }
      : { responsive: "resize", add_classes: true, staffwidth: opts.width || 420, paddingleft: 0, paddingright: 0, scale: opts.scale || 1,
          wrap: { minSpacing: 1.6, maxSpacing: 2.6, preferredMeasuresPerLine: 4 } });
  }).catch(e => { box.textContent = e.message; });
  box.bar = n => {
    lit.forEach(x => x.classList.remove("abc-hl"));
    lit = n == null ? [] : [...box.querySelectorAll(".abcjs-mm" + n)];
    lit.forEach(x => x.classList.add("abc-hl"));
  };
  return box;
}
// plays notes [{ t, d, midi }] (and chords for the left hand: [{ t, d, midis }]) after a one-bar count-in.
// tick: a click on every beat (the first of the bar louder); loop: start again at the end (no new count-in), else
// stop the metronome bar at the end. onBar(n) for the bar that starts (bars = start times, else every `beats`).
function playSheet({ notes, extra = [], bpm, beats = 4, bars = null, note, chord, onBar, onStop, tick = true, loop = false }) {
  const all = notes.map(x => Object.assign({ kind: "n" }, x)).concat(extra.map(x => Object.assign({ kind: "c" }, x)));
  const length = Math.max(...all.map(x => x.t + x.d));
  const L = Math.round(Math.ceil(length / beats - 1e-9) * beats * 4);   // whole bars, in sixteenths
  const steps = {};
  all.forEach(x => { const k = Math.round(x.t * 4); (steps[k] = steps[k] || []).push(x); });
  const starts = (bars || Array.from({ length: L / 4 / beats }, (_, i) => i * beats)).map(b => Math.round(b * 4));
  const pre = beats * 4;
  startSeq(bpm, 4, (i, time, later) => {
    if (i < pre) { if (i % 4 === 0) click(time, i === 0, "count"); return; }   // count-in
    const run = i - pre, j = loop ? run % L : run;
    if (!loop && j >= L) { if (j === L) later(time, () => { stopMetronome(); onStop && onStop(true); }); return; }
    if ((tick || backingOn()) && j % 4 === 0) click(time, starts.includes(j), starts.includes(j) ? "bar" : "");
    (steps[j] || []).forEach(x => x.kind === "n" ? note(time, x.midi, .42, 60 / bpm * x.d * .95) : chord(time, x.midis, .28, 60 / bpm * x.d * .95));
    const b = starts.indexOf(j);
    if (b >= 0 && onBar) later(time, () => onBar(b));
  }, () => onStop && onStop(false), 1);
}
// the two switches under a piece (per device): 🔊 a click on every beat, 🔁 play it again and again
function sheetSwitches(loopKey, loopDefault) {
  const on = (k, d) => prefs[k] == null ? d : !!prefs[k];
  const mk = (k, d, text) => {
    const b = el("button", { type: "button", class: "small" });
    const draw = () => { b.classList.toggle("on", on(k, d)); b.textContent = text + (on(k, d) ? " aan" : " uit"); };
    if (k === "sheetTick") b.dataset.tick = "";   // hidden where "Wat speelt mee" has the metronome (screens/practice.js)
    b.onclick = () => { prefs[k] = !on(k, d); savePrefs(); draw(); };
    draw(); return b;
  };
  return { row: el("div", { class: "row", style: "margin:8px 0 0" }, mk("sheetTick", true, "🔊 Tik"), mk(loopKey, loopDefault, "🔁 Herhalen")),
    tick: () => on("sheetTick", true), loop: () => on(loopKey, loopDefault) };
}

export { loadAbcjs, playSheet, sheet, sheetSwitches };
