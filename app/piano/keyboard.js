import { note } from "../core/i18n.js";
import { NOTES_F, NOTES_S } from "../guitar/theory.js";

// ---- an on-screen piano keyboard (SVG) ----
// keyboard(lo, hi, marks) draws the keys from MIDI lo to hi (both white keys). marks: { [midi]: { cls, label } }
// cls "root" (the root, red), "in" (part of the scale/chord), "l" / "r" (left / right hand, in two colours).
// .light(midi or [midis]) lights keys up (the note that sounds now), .light(null) clears it.
const BLACK = [1, 3, 6, 8, 10];
const isBlack = m => BLACK.includes(((m % 12) + 12) % 12);
const NS = "http://www.w3.org/2000/svg";
const s = (t, a, text) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (text != null) n.textContent = text; return n; };

function keyboard(lo, hi, marks = {}, flats = false, onKey = null) {
  const W = 24, H = 110, BW = 15, BH = 68;
  const whites = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const svg = s("svg", { viewBox: "0 0 " + (whites.length * W + 2) + " " + (H + 2), class: "kb", role: "img" });
  const keys = {};
  const label = (m, x, y, mk, black) => {
    if (!mk || !mk.label) return;
    svg.append(s("text", { x, y, "text-anchor": "middle", class: "kb-lbl" + (black ? " on-black" : ""), style: String(note(mk.label)).length > 4 ? "font-size:6.5px" : "" }, note(mk.label)));
  };
  whites.forEach((m, i) => {
    const mk = marks[m];
    const r = s("rect", { x: 1 + i * W, y: 1, width: W, height: H, rx: 3, class: "kb-w" + (mk ? " " + mk.cls : "") });
    svg.append(r); keys[m] = r;
    if (((m % 12) + 12) % 12 === 0 && !mk) svg.append(s("text", { x: 1 + i * W + W / 2, y: H - 6, "text-anchor": "middle", class: "kb-c" }, note("C" + (Math.floor(m / 12) - 1))));
    label(m, 1 + i * W + W / 2, H - 8, mk, false);
  });
  whites.forEach((m, i) => {
    const b = m + 1;
    if (b > hi || !isBlack(b)) return;
    const mk = marks[b], x = 1 + (i + 1) * W - BW / 2;
    const r = s("rect", { x, y: 1, width: BW, height: BH, rx: 2, class: "kb-b" + (mk ? " " + mk.cls : "") });
    svg.append(r); keys[b] = r;
    label(b, x + BW / 2, BH - 7, mk, true);
  });
  if (onKey) Object.entries(keys).forEach(([m, r]) => { r.style.cursor = "pointer"; r.addEventListener("click", () => onKey(+m)); });
  let lit = [], marked = [];
  return {
    svg,
    // colour keys (cls "good" / "bad"), null clears
    mark(ms, cls) {
      marked.forEach(([m, c]) => keys[m] && keys[m].classList.remove(c));
      marked = ms == null ? [] : [].concat(ms).map(m => [m, cls]);
      marked.forEach(([m, c]) => keys[m] && keys[m].classList.add(c));
    },
    light(ms) {
      lit.forEach(m => keys[m] && keys[m].classList.remove("lit"));
      lit = ms == null ? [] : [].concat(ms);
      lit.forEach(m => keys[m] && keys[m].classList.add("lit"));
    }
  };
}
// the white keys around a set of notes: from the C (or F) below the lowest to the B (or E) above the highest
function rangeFor(midis) {
  let lo = Math.min(...midis), hi = Math.max(...midis);
  while (isBlack(lo) || ![0, 5].includes(((lo % 12) + 12) % 12)) lo--;
  while (isBlack(hi) || ![4, 11].includes(((hi % 12) + 12) % 12)) hi++;
  return [lo, hi];
}
const keyName = (m, flats) => (flats ? NOTES_F : NOTES_S)[((m % 12) + 12) % 12];

export { isBlack, keyName, keyboard, rangeFor };
