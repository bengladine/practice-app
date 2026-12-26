import { el } from "../core/dom.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { PROGS, QUAL, progressionChords } from "../guitar/chords.js";
import { fretboard } from "../guitar/neck.js";
import { keyScale, scaleNotes } from "../guitar/scales.js";
import { click, loadStrings, pluck, startSeq } from "../guitar/sound.js";
import { OPEN, ROOTS, SCALES, mod12, noteName, pcOf } from "../guitar/theory.js";
import { keyName, keyboard } from "../piano/keyboard.js";
import { keysSound } from "../piano/sound.js";
import { progressionVoicings } from "../piano/voicing.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";
import { positionOptions } from "./scale.js";
import { strumDir } from "./strum.js";

// ================= module: improviseren (piano / organ / guitar) =================
// A progression plays in a loop (bass + chords, optionally a click), and you improvise over it. The keyboard shows
// what fits the chord that sounds now: its chord tones (the root red), the scale of the key, or both; the next chord
// is shown too, so you can aim for it. Item fields: root, prog (PROGS numerals), show ("akkoord" / "ladder" / "beide"),
// beats (per chord: 2 / 4), click (true / false), bpm.
// Guitar: the neck instead of the keyboard, over a bass and a strummed guitar. Two more fields: ladder ("pent" = the
// pentatonic, "heel" = the whole scale) and pos (a position of that scale, or "hals" = the whole neck).
const SHOWS = [["akkoord", "De akkoordtonen"], ["ladder", "De toonladder van het stuk"], ["beide", "Toonladder, akkoordtonen sterker"]];
const defaults = s => ({ root: ROOTS.includes(s.root) ? s.root : "C", prog: PROGS.some(p => p[1] === s.prog) ? s.prog : PROGS[0][1],
  show: SHOWS.some(x => x[0] === s.show) ? s.show : "beide", beats: [2, 4].includes(+s.beats) ? +s.beats : 4, click: s.click !== false, bpm: +s.bpm || 80 });
const progName = prog => (PROGS.find(p => p[1] === prog) || [, , prog])[2];
const isGtr = s => instrumentOf(Object.assign({ kind: "improviseren" }, s)) === "guitar";
const scaleFor = (d, chords) => keyScale(d, chords, /blues/i.test(progName(d.prog)));
// guitar: the scale you play, five notes or all of them (a blues keeps its blue note)
const gtrScale = (d, chords) => { const t = scaleFor(d, chords); return d.ladder === "heel" || t === "blues" ? t : SCALES[t].minor ? "pentmin" : "pentmaj"; };
const gtrDefaults = (s, chords) => {
  const d = Object.assign(defaults(s), { ladder: s.ladder === "heel" ? "heel" : "pent" });
  const n = SCALES[gtrScale(d, chords || progressionVoicings(d))].iv.length;
  return Object.assign(d, { pos: s.pos === "hals" || (+s.pos >= 1 && +s.pos <= n) ? String(s.pos) : "1" });
};
const SHOWS_GTR = SHOWS.map(([k, t]) => [k, k === "ladder" ? "De toonladder" : t]);
const LADDERS = [["pent", "Pentatonisch (5 noten)"], ["heel", "De hele toonladder"]];
const LO = 48, HI = 83;                                            // C3 … B5: room for the right hand to roam

// ---- guitar ----
// neckFor(d)(i): the neck for chord i. In a position the frets shown stay the same, only the colours change.
function neckFor(d) {
  const chords = progressionVoicings(d), scale = gtrScale(d, chords), sc = SCALES[scale], key = pcOf(d.root);
  const inScale = x => sc.iv.includes(x) || x === sc.blue;
  const box = scaleNotes(d.root, scale, d.pos, OPEN).map(n => n.f), hals = d.pos === "hals";
  const lo = hals ? 0 : Math.min(...box), hi = hals ? 15 : Math.max(...box);
  return i => {
    const c = chords[i], tones = QUAL[c.qual].iv.map(x => mod12(c.pc + x)), notes = [];
    OPEN.forEach((o, s) => { for (let f = lo; f <= hi; f++) {
      const p = o + f, pc = mod12(p), n = { s, f, p, d: mod12(pc - key) };
      if (tones.includes(pc) && d.show !== "ladder") notes.push(Object.assign(n, { cls: pc === c.pc ? "root" : "", txt: noteName(c.name.match(/^[A-G][#b]?/)[0], c.qual, p) }));
      else if (inScale(n.d) && d.show !== "akkoord") notes.push(Object.assign(n, { cls: d.show === "ladder" ? (n.d === 0 ? "root" : "") : "soft", txt: d.show === "ladder" ? noteName(d.root, scale, p) : "" }));
    } });
    return fretboard({ root: d.root, type: scale, pos: d.pos, win: [lo === 0 ? 0 : lo - 1, Math.max(hi, lo + 3)], title: "hals" }, notes, "geen");
  };
}
// the band: bass (root on 1, fifth or root on 3) and a strummed guitar, D – DU – UDU
const STRUM = "D-DU-UDU";
function guitarPractice(item) {
  const d = gtrDefaults(item), chords = progressionVoicings(d), shapes = progressionChords({ root: d.root, prog: d.prog, style: "open" });
  loadStrings("bass");
  const scale = gtrScale(d, chords), neck = neckFor(d), swing = scaleFor(d, chords) === "blues";
  const now = el("div", { class: "imp-now" }), next = el("div", { class: "imp-next" }), box = el("div", { class: "fb-wrap" });
  const draw = i => {
    const left = box.scrollLeft;          // the whole neck scrolls sideways: stay where you are
    box.textContent = ""; box.append(neck(i).svg); box.scrollLeft = left;
    now.textContent = chords[i].name; next.textContent = "→ " + chords[(i + 1) % chords.length].name;
  };
  draw(0);
  const label = d.root + " " + SCALES[scale].name;
  const cards = [el("section", { class: "card" },
    el("p", { class: "label", style: "margin-top:0" }, progName(d.prog)),
    el("div", { class: "row imp-head", style: "align-items:baseline;gap:14px;margin:0 0 8px", "data-notr": "" }, now, next),
    box,
    el("p", { class: "hint", style: "margin-top:8px" }, d.show === "akkoord" ? "Gekleurd = de noten van het akkoord dat nu klinkt (rood = grondtoon)."
      : d.show === "ladder" ? "Gekleurd = de toonladder (" + label + ")." : "Licht = de toonladder (" + label + "), sterk = de noten van het akkoord dat nu klinkt (rood = grondtoon)."),
    el("p", { class: "hint" }, "Begin met twee of drie noten en laat stiltes vallen. Eindig je zin op een sterke noot, net als het akkoord wisselt: dan klinkt het alsof je solo de akkoorden volgt."))];
  const play = (t, btn) => {
    const beat = 60 / t;
    startSeq(t, 2, (i, time, later) => {
      const steps = d.beats * 2, at = i % steps, ci = Math.floor(i / steps) % chords.length, c = chords[ci];
      const low = 28 + mod12(c.pc - 4), fifth = low + QUAL[c.qual].iv[2];
      if (d.click && at % 2 === 0) click(time, at === 0);
      if (at === 0) { pluck(time, low, .5, beat * 1.6, "bass"); later(time, () => draw(ci)); }
      if (at === 4) pluck(time, fifth <= 40 ? fifth : low, .42, beat * 1.6, "bass");
      const x = STRUM[at], when = time + (swing && at % 2 ? beat / 6 : 0);
      if (x !== "-" && shapes[ci]) strumDir({ frets: shapes[ci].frets, open: OPEN }, when, x === "D", x === "D" ? .15 : .1, beat * .9);
    }, () => { btn.classList.remove("on"); draw(0); });
    btn.classList.add("on");
  };
  return { cards, play, playLabel: "🎷", hint: "🎷 = het schema in een lus op dat tempo" };
}

const improviseModule = {
  id: "improvise", kind: "improviseren", instrument: "piano", instruments: ["piano", "organ", "guitar"], byInstrument: true,
  addLabel: "🎷 Improviseren", formName: "improviseren", emptyMessage: "Kies een akkoordenschema",
  icon: "🎷", kicker: s => "Improviseren · " + INSTRUMENTS[instrumentOf(Object.assign({ kind: "improviseren" }, s))].name.toLowerCase(),
  title: s => { const d = defaults(s); return "Improviseren · " + progName(d.prog).replace(/\s*\(.*\)$/, "") + " · " + d.root; },
  defaultTempos: s => { const b = +s.bpm || 80; return [...new Set([Math.round(b * .7 / 5) * 5, Math.round(b * .85 / 5) * 5, b])]; },
  listen: true,
  practice(item) {
    if (isGtr(item)) return guitarPractice(item);
    const d = defaults(item), { note, chord } = keysSound(instrumentOf(item));
    const chords = progressionVoicings(d);
    if (!chords.length) return { cards: [el("p", { class: "error" }, "Dit schema kan ik niet lezen.")], play: () => {}, playLabel: "🎷", hint: "" };
    const scale = scaleFor(d, chords), sIv = SCALES[scale].iv.concat(SCALES[scale].blue != null ? [SCALES[scale].blue] : []);
    const keyPc = pcOf(d.root), flats = /b/.test(chords[0].name);
    const now = el("div", { class: "imp-now" }), next = el("div", { class: "imp-next" });
    const kbBox = el("div", { class: "kb-wrap" });
    let kb = null;
    // the keyboard for chord i: scale notes faint, chord tones strong, the chord's root red
    const draw = i => {
      const c = chords[i], tones = QUAL[c.qual].iv.map(x => mod12(c.pc + x)), marks = {};
      for (let m = LO; m <= HI; m++) {
        const pc = mod12(m), inChord = tones.includes(pc), inScale = sIv.some(x => mod12(keyPc + x) === pc);
        if (inChord && d.show !== "ladder") marks[m] = { cls: pc === c.pc ? "root" : "in", label: keyName(m, flats) };
        else if (inScale && d.show !== "akkoord") marks[m] = { cls: d.show === "ladder" && pc === keyPc ? "root" : "soft", label: "" };
      }
      kb = keyboard(LO, HI, marks);
      kbBox.textContent = ""; kbBox.append(kb.svg);
      now.textContent = c.name;
      next.textContent = "→ " + chords[(i + 1) % chords.length].name;
    };
    draw(0);
    const scaleLabel = d.root + " " + SCALES[scale].name;
    const cards = [el("section", { class: "card" },
      el("p", { class: "label", style: "margin-top:0" }, progName(d.prog)),
      el("div", { class: "row imp-head", style: "align-items:baseline;gap:14px;margin:0 0 8px", "data-notr": "" }, now, next),
      kbBox,
      el("p", { class: "hint", style: "margin-top:8px" }, d.show === "akkoord" ? "Gekleurd = de noten van het akkoord dat nu klinkt (rood = grondtoon)."
        : d.show === "ladder" ? "Gekleurd = de toonladder (" + scaleLabel + "); die past over het hele schema."
        : "Licht = de toonladder (" + scaleLabel + "), sterk = de noten van het akkoord dat nu klinkt (rood = grondtoon)."),
      el("p", { class: "hint" }, "Begin eenvoudig: speel alleen de grondtoon of de akkoordtonen, mee in het ritme. Daarna kleine melodietjes met de toonladder, en eindig op een akkoordtoon als het akkoord wisselt."))];
    const play = (t, btn) => {
      startSeq(t, 1, (i, time, later) => {
        const beat = i % d.beats, ci = Math.floor(i / d.beats) % chords.length, c = chords[ci];
        if (d.click) click(time, beat === 0);
        if (beat === 0) {
          note(time, c.lh[0], .42, 60 / t * d.beats * .95);
          chord(time, c.rh, .32, 60 / t * 1.9);
          later(time, () => draw(ci));
        } else if (beat === 2) chord(time, c.rh, .26, 60 / t * 1.8);
      }, () => { btn.classList.remove("on"); draw(0); });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "🎷", hint: "🎷 = het schema in een lus op dat tempo" };
  },
  preview: item => {
    const d = defaults(item), names = el("p", { class: "hint", "data-notr": "" }, progressionVoicings(d).map(c => c.name).join(" – "));
    return isGtr(item) ? el("div", null, names, neckFor(gtrDefaults(item))(0).svg) : names;
  },
  form(s, preview, ins) {
    const gtr = ins === "guitar", d0 = gtr ? gtrDefaults(s) : defaults(s);
    const root = sel(ROOTS.map(r => [r, r]), d0.root), prog = sel(PROGS.map(p => [p[1], p[2]]), d0.prog), show = sel(gtr ? SHOWS_GTR : SHOWS, d0.show);
    const beats = sel([["4", "4 tellen per akkoord"], ["2", "2 tellen per akkoord"]], String(d0.beats));
    const clk = el("input", { type: "checkbox", checked: d0.click });
    const bpm = el("input", { type: "number", min: 30, max: 240, value: d0.bpm });
    const ladder = gtr ? sel(LADDERS, d0.ladder) : null, pos = gtr ? el("select") : null;
    const own = () => ({ root: root.value, prog: prog.value, show: show.value, beats: +beats.value, click: clk.checked, bpm: Math.max(30, Math.min(240, Math.round(+bpm.value) || 80)) });
    const cur = () => gtr ? Object.assign(own(), { ladder: ladder.value, pos: pos.value || d0.pos }) : own();
    const draw = () => {
      if (gtr) {     // the positions of the scale that goes with this progression
        const d = cur(), now = d.pos;
        pos.textContent = "";
        positionOptions(d.root, gtrScale(d, progressionVoicings(d)), OPEN).filter(o => o[0] !== "oct").forEach(([k, t]) => pos.append(el("option", { value: k, selected: k === now }, t)));
      }
      preview.textContent = ""; preview.append(improviseModule.preview(Object.assign(cur(), { instrument: ins })));
    };
    [root, prog, ladder, pos].forEach(x => { if (x) x.onchange = draw; }); draw();
    return { content: [field("Schema", prog), ...(gtr ? [el("div", { class: "grid2" }, field("Toonsoort", root), field("Toonladder", ladder)),
        el("div", { class: "grid2" }, field("Positie", pos), field("Op de hals", show))] : [field("Toonsoort", root), field("Op het klavier", show)]),
      el("div", { class: "grid2" }, field("Duur", beats), el("label", { class: "check", style: "align-self:end;margin-bottom:14px" }, clk, "Tik op de tel")),
      field("Doeltempo (bpm)", bpm, "De trap gaat 70% → 85% → 100%."), preview], read: cur };
  }
};

export { improviseModule };
