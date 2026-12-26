import { note as noteText } from "../core/i18n.js";
import { el, prefs, savePrefs } from "../core/dom.js";
import { startMetronome } from "../core/metronome.js";
import { fretboard } from "../guitar/neck.js";
import { instrumentOf } from "../core/instruments.js";
import { click, pluck, startSeq } from "../guitar/sound.js";
import { IVNAME, OPEN, ROOTS, SCALES, STR, TUNINGS, defaultTuning, linearOpen, reentrant, mod12, noteName, pcOf, tuningKeyOf, tuningOf, tuningSuffix, tuningsFor } from "../guitar/theory.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// One position = 2 notes per string (pentatonic/blues: the 5 standard boxes) or 3 per string (7-note scales),
// starting on scale degree <pos> on the lowest string. <open> = the open strings (tuning). "oct" = one octave from the root, "hals" = all notes, frets 0-15.
// Re-entrant (ukulele G C E A): the G string is higher than the C, so a position starting on it would jump an
// octave. Positions use the C, E and A strings (as ukulele players do); the whole neck shows the G too.
function scaleNotes(root, type, pos, open = OPEN) {
  if (!reentrant(open)) return linearScale(root, type, pos, open);
  if (pos !== "hals") return linearScale(root, type, pos, open.slice(1)).map(n => Object.assign({}, n, { s: n.s + 1 }));
  return linearScale(root, type, pos, linearOpen(open)).map(n => n.s === 0 ? Object.assign({}, n, { p: n.p + 12 }) : n);
}
function linearScale(root, type, pos, open) {
  const sc = SCALES[type], r = pcOf(root), iv = sc.iv;
  const deg = p => mod12(p - r);
  if (pos === "hals") {
    const out = [];
    open.forEach((o, s) => { for (let f = 0; f <= 15; f++) { const d = deg(o + f); if (iv.includes(d) || d === sc.blue) out.push({ s, f, p: o + f, d }); } });
    return out;
  }
  const k = iv.length >= 7 ? 3 : 2;
  const start = pos === "oct" ? 0 : (+pos - 1) % iv.length;
  for (const shift of [0, 12]) {
    let p = open[0] + mod12(r + iv[start] - open[0]) + shift, ok = true;
    const out = [];
    for (let s = 0; s < open.length && ok; s++) for (let j = 0; j < k; j++) {
      const f = p - open[s];
      if (f < 0) { ok = false; break; }
      out.push({ s, f, p, d: deg(p) });
      do p++; while (!iv.includes(deg(p)));
    }
    if (!ok) continue;
    if (sc.blue != null) {           // blues: add the b5 wherever it falls inside the box
      const lo = Math.min(...out.map(n => n.f)), hi = Math.max(...out.map(n => n.f));
      open.forEach((o, s) => { for (let f = lo; f <= hi; f++) if (deg(o + f) === sc.blue && !out.some(n => n.p === o + f)) {
        const mine = out.filter(n => n.s === s);
        if (mine.length && o + f > Math.min(...mine.map(n => n.p)) && o + f < Math.max(...mine.map(n => n.p)) + 3) out.push({ s, f, p: o + f, d: sc.blue });
      } });
    }
    out.sort((a, b) => a.p - b.p);
    if (pos === "oct") return out.filter(n => n.p <= out[0].p + 12);
    return out;
  }
  return [];
}
function positionOptions(root, type, open) {
  const n = SCALES[type].iv.length, opts = [["oct", "1 octaaf (beginner)"]];
  for (let i = 1; i <= n; i++) {
    const notes = scaleNotes(root, type, String(i), open);
    if (!notes.length) continue;
    const lo = Math.min(...notes.map(x => x.f)), hi = Math.max(...notes.map(x => x.f));
    opts.push([String(i), "Positie " + i + " · fret " + lo + "–" + hi]);
  }
  opts.push(["hals", "Hele hals (fret 0–15)"]);
  return opts;
}
const posLabel = (root, type, pos, open) => (positionOptions(root, type, open).find(o => o[0] === pos) || [, ""])[1].replace(/ \(beginner\)/, "");
const scaleTitle = d => d.root + " " + SCALES[d.type].name + (d.pos === "hals" ? " · hele hals" : d.pos === "oct" ? " · 1 octaaf" : " · positie " + d.pos) + tuningSuffix(d);

// tab of the scale up and down (as text, like a printed exercise)
function scaleTab(notes, names = STR) {
  if (!notes.length) return "";
  const seq = notes.concat(notes.slice(0, -1).reverse());
  const rows = [];
  for (let i = 0; i < seq.length; i += 16) {
    const part = seq.slice(i, i + 16);
    rows.push(names.map((_, s) => s).reverse().map(s => names[s] + "|-" + part.map(n => (n.s === s ? String(n.f) : "").padEnd(2, "-") + "-").join("") + "|").join("\n"));
  }
  return rows.join("\n\n");
}

// ================= module: scale =================
const scaleModule = {
  id: "scale", kind: "toonladder", instrument: "guitar", instruments: ["guitar", "bass", "ukulele"], byInstrument: true,
  addLabel: "🎼 Toonladder oefenen", formName: "toonladder", emptyMessage: "Kies een toonladder",
  icon: "🎼", kicker: () => "Toonladder",
  title: d => scaleTitle(d),
  // practice screen: fretboard (note names / intervals / none), tab up and down, ▶ plays it in eighths
  practice(item, sec) {
  const notes = scaleNotes(item.root, item.type, item.pos, tuningOf(item).open);
  const box = el("div", { class: "fb-wrap" });
  let fb = null;
  const labels = { noot: "Noten", interval: "Intervallen", geen: "Geen namen" };
  const lblBtn = el("button", { class: "small" });
  const draw = () => {
    fb = fretboard(item, notes, prefs.fbLabel || "noot");
    box.textContent = ""; box.append(fb.svg);
    lblBtn.textContent = "🏷 " + labels[prefs.fbLabel || "noot"];
  };
  lblBtn.onclick = () => { const k = Object.keys(labels); prefs.fbLabel = k[(k.indexOf(prefs.fbLabel || "noot") + 1) % k.length]; savePrefs(); draw(); };
  draw();
  const iv = SCALES[item.type].iv.concat(SCALES[item.type].blue != null ? [SCALES[item.type].blue] : []).sort((a, b) => a - b);
  const cards = [
    el("section", { class: "card" },
      el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, "Hals"), lblBtn),
      box,
      el("p", { class: "hint", style: "margin-top:8px" },
        "Noten: " + iv.map(d => noteName(item.root, item.type, pcOf(item.root) + d) + " (" + IVNAME[d] + ")").join(" · ") +
        ". Rood = grondtoon" + (SCALES[item.type].blue != null ? ", groen = blue note" : "") + ".")),
    item.pos !== "hals" ? el("section", { class: "card" }, el("p", { class: "label" }, "Tab · op en neer"), el("pre", { class: "tab" }, scaleTab(notes, tuningOf(item).names))) : null
  ];
  const seq = notes.length > 1 ? notes.concat(notes.slice(1, -1).reverse()) : notes;
  const play = (t, btn) => {
    if (item.pos === "hals") { startMetronome(t, () => btn.classList.remove("on")); btn.classList.add("on"); return; }
    startSeq(t, 2, (i, time, later) => {
      const n = seq[i % seq.length];
      pluck(time, n.p, .45, 60 / t * .9, instrumentOf(item));
      if (i % 2 === 0) click(time, i % 8 === 0);
      later(time, () => fb && fb.hit(n));
    }, () => { btn.classList.remove("on"); fb && fb.hit(null); });
    btn.classList.add("on");
  };
  return { cards, play, playLabel: item.pos === "hals" ? "🥁" : "▶",
           hint: item.pos === "hals" ? "🥁 = metronoom" : "▶ = speelt de toonladder op en neer (achtsten)" };
  },
  preview: item => fretboard(item, scaleNotes(item.root, item.type, item.pos, tuningOf(item).open), "noot").svg,
  // ins: guitar or bass (modules/index.js drillForm): which tunings you can pick
  form(s, preview, ins) {
    let read;
    const content = [];
    const root = sel(ROOTS.map(r => [r, noteText(r)]), s.root || "A");
    const type = sel(Object.entries(SCALES).map(([k, v]) => [k, v.name]), s.type || "pentmin");
    const pos = el("select");
    const tun = sel(tuningsFor(ins).map(([k, v]) => [k, v.name]), tuningKeyOf(Object.assign({}, s, { instrument: ins })));
    const hint = el("p", { class: "hint" });
    const fillPos = keep => {
      const v = keep ? pos.value : (pos.value || s.pos || "1");
      pos.textContent = "";
      positionOptions(root.value, type.value, TUNINGS[tun.value].open).forEach(([k, t]) => pos.append(el("option", { value: k, selected: k === v }, t)));
      if (!pos.value) pos.value = "1";
    };
    const draw = () => {
      const d = { root: root.value, type: type.value, pos: pos.value, tuning: tun.value, instrument: ins };
      preview.textContent = ""; preview.append(fretboard(d, scaleNotes(d.root, d.type, d.pos, tuningOf(d).open), "noot").svg);
      hint.textContent = "Positie 1 begint op de grondtoon op de lage " + tuningOf(d).names[reentrant(tuningOf(d).open) ? 1 : 0] + "-snaar; de andere posities schuiven telkens één noot op. " +
        "Pentatonisch en arpeggio's = 2 noten per snaar, 7-tonig = 3 noten per snaar.";
    };
    root.onchange = type.onchange = tun.onchange = () => { fillPos(true); draw(); };
    pos.onchange = draw;
    pos.value = s.pos || "1"; fillPos(false); if (s.pos) pos.value = s.pos; draw();
    content.push(el("div", { class: "grid3" }, field("Grondtoon", root), field("Toonladder", type), field("Positie", pos)), field("Stemming", tun), preview, hint);
    read = () => ({ root: root.value, type: type.value, pos: pos.value, tuning: tun.value });
    return { content, read };
  }
};

export { posLabel, positionOptions, scaleModule, scaleNotes, scaleTab, scaleTitle };
