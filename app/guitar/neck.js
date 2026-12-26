import { note } from "../core/i18n.js";
import { el } from "../core/dom.js";
import { audio } from "../core/metronome.js";
import { ensureAudio, pluck, strum } from "./sound.js";
import { IVNAME, SCALES, noteName, tuningOf } from "./theory.js";

const SVGNS = "http://www.w3.org/2000/svg";
function sv(tag, attrs, ...kids) {
  const n = document.createElementNS(SVGNS, tag);
  for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
  kids.forEach(k => k != null && n.append(typeof k === "string" ? document.createTextNode(k) : k));
  return n;
}
// a longer note name (Sol, Fa♯, Sol♯: do ré mi) in smaller letters, so it fits its dot
const fit = (txt, px) => { const n = String(txt || "").replace(/\u2060/, "").length; return n > 2 ? "font-size:" + (n > 3 ? px - 3 : px - 1.5) + "px" : ""; };
// Fretboard: high e on top (like tab). A note can bring its own colour and text (cls, txt). Returns { svg, hit(note) } to light up the note being played.
function fretboard(d, notes, label) {
  const hals = d.pos === "hals";
  const T0 = tuningOf(d), n = T0.open.length, top = n - 1;   // strings: 6 on a guitar, 4 or 5 on a bass
  const minF = Math.min(...notes.map(n => n.f)), maxF = Math.max(...notes.map(n => n.f));
  // d.win: [lowest, highest fret] to show, whatever the notes are (a board that changes while it stays in place)
  const lo = hals ? 0 : d.win ? d.win[0] : minF === 0 ? 0 : minF - 1, hi = hals ? (d.hi || 15) : d.win ? d.win[1] : Math.max(maxF, lo + 4);
  // L: room left of the nut; with open strings (lo 0) more, so the string names stay left of the strings
  const W = hals ? 46 : 58, G = 26, L = lo === 0 ? 48 : 34, T = 14;
  const width = L + (hi - lo) * W + 12, height = T + top * G + 34;
  const s = sv("svg", { viewBox: "0 0 " + width + " " + height, class: "fb" + (hals ? " hals" : ""), role: "img", "aria-label": d.title || "hals" });
  const x = f => L + (f - lo) * W, xc = f => f === 0 ? L - 16 : L + (f - lo - .5) * W, y = st => T + (top - st) * G;
  [3, 5, 7, 9, 15].forEach(f => { if (f > lo && f <= hi) s.append(sv("circle", { cx: xc(f), cy: T + top / 2 * G, r: 5, class: "fb-mark" })); });
  if (12 > lo && 12 <= hi) [top / 2 - 1, top / 2 + 1].forEach(k => s.append(sv("circle", { cx: xc(12), cy: T + k * G, r: 5, class: "fb-mark" })));
  for (let f = lo; f <= hi; f++) s.append(sv("line", { x1: x(f), x2: x(f), y1: T, y2: T + top * G, class: f === 0 ? "fb-nut" : "fb-fret" }));
  for (let st = 0; st < n; st++) {
    s.append(sv("line", { x1: L - (lo === 0 ? 26 : 0), x2: x(hi), y1: y(st), y2: y(st), class: "fb-string", "stroke-width": 1 + (top - st) * .35 + (T0.bass ? .6 : 0) }));
    s.append(sv("text", { x: note("E") === "E" ? 8 : 1, y: y(st) + 5, class: "fb-sname", style: fit(note(T0.names[st]), 13) }, note(T0.names[st])));
  }
  for (let f = Math.max(lo, 0) + (lo === 0 ? 1 : 1); f <= hi; f++) s.append(sv("text", { x: xc(f), y: T + top * G + 26, class: "fb-num", "text-anchor": "middle" }, String(f)));
  const dots = {};
  notes.forEach(n => {
    const txt = n.txt != null ? note(n.txt) : label === "interval" ? IVNAME[n.d] : label === "noot" ? note(noteName(d.root, d.type, n.p)) : "";
    const g = sv("g", { class: "fb-dot" + (n.cls != null ? " " + n.cls : n.d === 0 ? " root" : n.d === (SCALES[d.type] || {}).blue ? " blue" : "") + (n.f === 0 ? " open" : "") },
      sv("circle", { cx: xc(n.f), cy: y(n.s), r: 11 }),
      txt ? sv("text", { x: xc(n.f), y: y(n.s) + 4.5, "text-anchor": "middle", style: fit(txt, 11) }, txt) : null);
    dots[n.s + ":" + n.f] = g;
    g.addEventListener("click", () => { ensureAudio(); pluck(audio.currentTime + .02, n.p, .45, 1.6, d.instrument || "guitar"); g.classList.add("hit"); setTimeout(() => g.classList.remove("hit"), 400); });
    s.append(g);
  });
  let lit = [];
  const hitAll = list => { lit.forEach(g => g.classList.remove("hit")); lit = (list || []).map(n => dots[n.s + ":" + n.f]).filter(Boolean); lit.forEach(g => g.classList.add("hit")); };
  // extra dots (games) and tap zones per string/fret
  const extra = [];
  const addDot = (n, cls, name, ttl) => {
    const txt = name && note(name);
    const g = sv("g", { class: "fb-dot extra " + (cls || "") }, sv("circle", { cx: xc(n.f), cy: y(n.s), r: 11 }),
      txt ? sv("text", { x: xc(n.f), y: y(n.s) + 4.5, "text-anchor": "middle", style: fit(txt, 11) }, txt) : null);
    s.append(g); extra.push(g);
    if (ttl) setTimeout(() => g.remove(), ttl);
    return g;
  };
  const clear = () => { extra.forEach(g => g.remove()); extra.length = 0; };
  const zones = cb => {
    for (let st = 0; st < n; st++) for (let f = lo; f <= hi; f++) {
      const x0 = f === 0 ? L - 30 : x(f - 1), x1 = f === 0 ? L : x(f);
      const r = sv("rect", { x: x0, y: y(st) - G / 2, width: x1 - x0, height: G, class: "fb-zone" });
      r.addEventListener("click", () => cb({ s: st, f }));
      s.append(r);
    }
  };
  return { svg: s, hit: n => hitAll(n ? [n] : []), hitAll, addDot, clear, zones };
}
function chordDiagram(ch) {
  const used = ch.frets.filter(f => f !== "x" && f > 0);
  const maxF = used.length ? Math.max(...used) : 0, minF = used.length ? Math.min(...used) : 0;
  const base = maxF > 4 ? minF : 1;
  // as many strings as the chord has frets (6 on a guitar, 4 on a ukulele): the same width, wider apart
  const top = ch.frets.length - 1, W = 90 / top, L = 22, T = 40, H = 22, rows = 5;
  const s = sv("svg", { viewBox: "0 0 " + (L + top * W + 22) + " " + (T + rows * H + 10), class: "cd", role: "img", "aria-label": ch.name });
  s.append(sv("text", { x: L + top / 2 * W, y: 16, "text-anchor": "middle", class: "cd-name" }, ch.name));
  s.append(sv("line", { x1: L, x2: L + top * W, y1: T, y2: T, class: base === 1 ? "fb-nut" : "fb-fret" }));
  for (let r = 1; r <= rows; r++) s.append(sv("line", { x1: L, x2: L + top * W, y1: T + r * H, y2: T + r * H, class: "fb-fret" }));
  for (let i = 0; i <= top; i++) s.append(sv("line", { x1: L + i * W, x2: L + i * W, y1: T, y2: T + rows * H, class: "fb-string" }));
  if (base > 1) s.append(sv("text", { x: L + top * W + 9, y: T + H * .7, class: "cd-base" }, base + "fr"));
  // barre: the lowest fret held on 3+ strings, from the first such string to the highest one (never over an open string)
  const bar = base > 1 || minF > 0 ? minF : 0;
  const barStr = bar ? ch.frets.map((f, i) => f === bar ? i : -1).filter(i => i >= 0) : [];
  if (bar && barStr.length >= 3 && ch.frets[top] === bar && !ch.frets.slice(barStr[0]).includes(0)) {
    const a = barStr[0], yy = T + (bar - base + .5) * H;
    s.append(sv("rect", { x: L + a * W - 7, y: yy - 7, width: (top - a) * W + 14, height: 14, rx: 7, class: "cd-dot" }));
  }
  ch.frets.forEach((f, i) => {
    const xx = L + i * W;
    if (f === "x") s.append(sv("text", { x: xx, y: T - 5, "text-anchor": "middle", class: "cd-x" }, "×"));
    else if (f === 0) s.append(sv("circle", { cx: xx, cy: T - 10, r: 5, class: "cd-open" }));
    else s.append(sv("circle", { cx: xx, cy: T + (f - base + .5) * H, r: 7, class: "cd-dot" }));
  });
  return s;
}
// a chord diagram you can tap to hear
function chordCell(c, onTap) {
  const cell = el("div", { class: "chord tap", title: "Tik om te horen" }, chordDiagram(c));
  cell.addEventListener("click", () => { strum(c.frets, null, null, null, c.open); onTap && onTap(cell); });
  return cell;
}

export { SVGNS, chordCell, chordDiagram, fretboard, sv };
