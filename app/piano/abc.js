import { el } from "../core/dom.js";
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
// plays notes [{ t, d, midi }] (and chords for the left hand: [{ t, d, midis }]) with a one-bar count-in;
// onBar(n) for the bar that starts (bars = start times of the bars, else every `beats`)
function playSheet({ notes, extra = [], bpm, beats = 4, bars = null, note, chord, onBar, onStop, countIn = true }) {
  const all = notes.map(x => Object.assign({ kind: "n" }, x)).concat(extra.map(x => Object.assign({ kind: "c" }, x)));
  const length = Math.max(...all.map(x => x.t + x.d));
  const pre = countIn ? beats : 0, steps = {};
  all.forEach(x => { const k = Math.round((x.t + pre) * 4); (steps[k] = steps[k] || []).push(x); });
  const starts = bars || Array.from({ length: Math.ceil(length / beats) }, (_, i) => i * beats);
  const total = Math.round((length + pre) * 4);
  startSeq(bpm, 4, (i, time, later) => {
    if (i > total) return;
    if (i === total) { later(time, () => onStop && onStop(true)); return; }
    const q = i / 4 - pre;
    if (i % 4 === 0 && q < 0) click(time, i === 0);                 // count-in
    (steps[i] || []).forEach(x => x.kind === "n" ? note(time, x.midi, .42, 60 / bpm * x.d * .95) : chord(time, x.midis, .28, 60 / bpm * x.d * .95));
    const b = starts.indexOf(q);
    if (b >= 0 && onBar) later(time, () => onBar(b));
  }, () => onStop && onStop(false));
}

export { loadAbcjs, playSheet, sheet };
