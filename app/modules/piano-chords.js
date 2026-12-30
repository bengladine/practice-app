import { ownOn } from "../core/backing.js";
import { note as noteText } from "../core/i18n.js";
import { el } from "../core/dom.js";
import { PROGS, QUAL, chordSym } from "../guitar/chords.js";
import { click, startSeq } from "../guitar/sound.js";
import { ROOTS, noteName, pcOf } from "../guitar/theory.js";
import { keyName, keyboard, rangeFor } from "../piano/keyboard.js";
import { keysSound } from "../piano/sound.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { INV_NAMES, chordMidis, progressionVoicings } from "../piano/voicing.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: pianoakkoorden (piano chords) =================
// Three modes. "omkeringen": one chord in all its inversions, each on its own keyboard; ▶ plays each inversion
// broken (up) and then as a block, one bar each. "progressie": a progression (PROGS) in a key, the right hand with
// smooth voice leading (the inversion that moves least), the left hand the root; ▶ plays it with the keys lit.
// "lead": play it yourself from a lead sheet: only the chord symbols, the app gives the beat (and the bass if you
// want), you find the voicings; 👁 shows a good voicing (the same as "progressie") to compare.
// Item fields: mode, root, qual (omkeringen), prog + style ("tel": block on every beat / "hou": held) (progressie),
// prog + bass (lead), beats, bpm.
const MODES = [["omk", "Omkeringen van één akkoord"], ["prog", "Akkoordenschema met goede stemvoering"], ["lead", "Zelf spelen: alleen de akkoordsymbolen"]];
const STYLES = [["tel", "Akkoord op elke tel"], ["hou", "Aanhouden"]];
const PIANO_QUALS = ["maj", "min", "7", "maj7", "m7", "dim", "aug", "sus2", "sus4", "m7b5"];
const defaults = s => ({ mode: ["prog", "lead"].includes(s.mode) ? s.mode : "omk", bass: s.bass !== false, root: ROOTS.includes(s.root) ? s.root : "C",
  qual: PIANO_QUALS.includes(s.qual) ? s.qual : "maj", prog: PROGS.some(p => p[1] === s.prog) ? s.prog : PROGS[0][1],
  style: s.style === "hou" ? "hou" : "tel", beats: [2, 4].includes(+s.beats) ? +s.beats : 4, bpm: +s.bpm || 70 });
const progLabel = prog => (PROGS.find(p => p[1] === prog) || [, prog, prog])[2];

const pianoChordsModule = {
  id: "pianoChords", kind: "pianoakkoorden", instrument: "piano", instruments: ["piano", "organ"],
  addLabel: "🎹 Akkoorden", formName: "akkoorden (piano)", emptyMessage: "Kies een akkoord of een schema",
  icon: "🎹", kicker: s => "Akkoorden · " + INSTRUMENTS[instrumentOf(Object.assign({ kind: "pianoakkoorden" }, s))].name.toLowerCase(),
  title: s => { const d = defaults(s); return d.mode === "omk" ? chordSym(d.root, d.qual) + " · omkeringen" : d.root + ": " + d.prog.replace(/ /g, " – ") + (d.mode === "lead" ? " · zelf spelen" : " · stemvoering"); },
  defaultTempos: s => { const b = +s.bpm || 70; return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])]; },
  listen: true,
  practice(item) {
    const { note: piano, chord: pianoChord } = keysSound(instrumentOf(item));
    const d = defaults(item);
    let blocks;                                  // [{ name, sub, rh, lh, kb }]
    if (d.mode === "omk") {
      const n = QUAL[d.qual].iv.length, pc = pcOf(d.root);
      blocks = Array.from({ length: n }, (_, inv) => ({ name: chordSym(d.root, d.qual), sub: INV_NAMES[inv], rh: chordMidis(pc, d.qual, inv, 57), lh: [] }));
    } else blocks = progressionVoicings(d).map(c => ({ name: c.name, sub: c.roman + " · " + INV_NAMES[c.inv], rh: c.rh, lh: c.lh }));
    if (!blocks.length) return { cards: [el("p", { class: "error" }, "Dit schema kan ik niet lezen.")], play: () => {}, playLabel: "🎹", hint: "" };
    const nameOf = m => d.mode === "omk" ? noteName(d.root, d.qual, m) : keyName(m, /b/.test(blocks[0].name));
    const list = el("div", { class: "pc-list" });
    // one range for all keyboards, so the chords are easy to compare: the progression from C2 (left hand) up
    const [lo, hi] = d.mode !== "omk" ? [36, rangeFor([79])[1]] : rangeFor(blocks.flatMap(b => b.rh));
    blocks.forEach(b => {
      const marks = {};
      b.rh.forEach(m => { marks[m] = { cls: (m % 12) === (pcOf(b.name.match(/^[A-G][#b]?/)[0]) % 12) ? "root" : "in", label: nameOf(m) }; });
      b.lh.forEach(m => { marks[m] = { cls: "l", label: nameOf(m) }; });
      b.kb = keyboard(lo, hi, marks);
      b.box = el("div", { class: "pc-item" }, el("p", { class: "pc-name" }, el("b", { "data-notr": "" }, b.name), " ", el("span", { class: "hint" }, b.sub)),
        el("div", { class: "kb-wrap" }, b.kb.svg));
      list.append(b.box);
    });
    const how = d.mode === "omk"
      ? "Elke omkering: eerst gebroken (van laag naar hoog), dan samen. Let op welke noot onderaan ligt."
      : "Rechterhand: elk akkoord in de omkering die het minst beweegt (rood = grondtoon). Linkerhand (blauw): de grondtoon. " + progLabel(d.prog) + ".";
    let cards, chips = null;
    if (d.mode === "lead") {
      // the lead sheet: the chord symbols, the one that sounds now marked; the voicings hidden until you ask
      chips = blocks.map(b => el("span", { class: "lead-chord", "data-notr": "" }, b.name));
      list.style.display = "none";
      const reveal = el("button", { class: "small", onclick: () => { const on = list.style.display === "none"; list.style.display = on ? "" : "none"; reveal.textContent = on ? "🙈 Verberg de voicings" : "👁 Toon een goede voicing"; } }, "👁 Toon een goede voicing");
      cards = [el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, progLabel(d.prog) + " · " + d.root),
        el("div", { class: "lead-sheet" }, chips),
        el("p", { class: "hint" }, "Speel de akkoorden zelf, " + d.beats + " tellen elk. Zoek grepen die dicht bij elkaar liggen: zo weinig mogelijk bewegen. " +
          (d.bass ? "De app speelt de tel en de bas." : "De app speelt de tel.") + " Daarna vergelijken:"),
        reveal, list)];
    } else cards = [el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, d.mode === "omk" ? "Omkeringen" : "Stemvoering"),
      el("p", { class: "hint", style: "margin:0 0 8px" }, how), list)];
    const play = (t, btn) => {
      let lit = null;
      const light = b => { if (lit && lit !== b) { lit.kb.light(null); lit.box.classList.remove("on"); } lit = b; b.box.classList.add("on"); };
      startSeq(t, 2, (i, time, later) => {
        const beat = Math.floor(i / 2), half = i % 2;
        if (half === 0) click(time, beat % 4 === 0);
        if (d.mode === "omk") {
          // 2 bars per inversion: bar 1 broken in eighths (up, then down), bar 2 the block on 1
          const b = blocks[Math.floor(beat / 8) % blocks.length], k = i % 16;
          if (k < 8) { const up = b.rh.concat(b.rh.slice(1, -1).reverse()), m = up[k % up.length]; if (ownOn()) piano(time, m, .4, 60 / t * .5); later(time, () => { light(b); b.kb.light(m); }); }
          else if (k === 8) { if (ownOn()) pianoChord(time, b.rh, .45, 60 / t * 4); later(time, () => { light(b); b.kb.light(b.rh); }); }
        } else if (d.mode === "lead") {
          const bi = Math.floor(beat / d.beats) % blocks.length, b = blocks[bi], first = beat % d.beats === 0;
          if (half === 0 && first) {
            if (d.bass) piano(time, b.lh[0], .45, 60 / t * d.beats * .95);
            later(time, () => { chips.forEach((c, j) => c.classList.toggle("on", j === bi)); light(b); });
          }
        } else {
          const b = blocks[Math.floor(beat / d.beats) % blocks.length], first = beat % d.beats === 0;
          if (half === 0 && (first || d.style === "tel")) {
            if (ownOn()) pianoChord(time, b.rh, first ? .45 : .32, 60 / t * (d.style === "hou" ? d.beats : .9));
            if (first && ownOn()) piano(time, b.lh[0], .45, 60 / t * d.beats);
            if (first) later(time, () => { light(b); b.kb.light(b.lh.concat(b.rh)); b.box.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
          }
        }
      }, () => { btn.classList.remove("on"); if (chips) chips.forEach(c => c.classList.remove("on")); if (lit) { lit.kb.light(null); lit.box.classList.remove("on"); } });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "🎹", hint: d.mode === "omk" ? "🎹 = elke omkering gebroken en samen" : d.mode === "lead" ? "🎹 = de tel" + (d.bass ? " en de bas" : "") + ": jij speelt de akkoorden" : "🎹 = het schema met stemvoering", own: d.mode !== "lead" };
  },
  preview: item => {
    const d = defaults(item);
    if (d.mode === "omk") return el("p", { class: "hint", "data-notr": "" }, QUAL[d.qual].iv.map((_, i) => chordMidis(pcOf(d.root), d.qual, i, 57).map(m => noteText(noteName(d.root, d.qual, m))).join(" ")).join("  |  "));
    return el("p", { class: "hint", "data-notr": "" }, progressionVoicings(d).map(c => c.name).join(" – "));
  },
  form(s, preview) {
    const d0 = defaults(s);
    const mode = sel(MODES, d0.mode), root = sel(ROOTS.map(r => [r, r]), d0.root);
    const qual = sel(PIANO_QUALS.map(q => [q, QUAL[q].name]), d0.qual);
    const prog = sel(PROGS.map(p => [p[1], p[2]]), d0.prog), style = sel(STYLES, d0.style);
    const beats = sel([["4", "4 tellen per akkoord"], ["2", "2 tellen per akkoord"]], String(d0.beats));
    const bpm = el("input", { type: "number", min: 30, max: 300, value: d0.bpm });
    const bass = el("input", { type: "checkbox", checked: d0.bass });
    const styleBox = field("Spelen", style), bassBox = el("label", { class: "check", style: "align-self:end;margin-bottom:14px" }, bass, "De app speelt de bas");
    const omkBox = el("div", null, field("Akkoord", qual)), progBox = el("div", null, field("Schema", prog), el("div", { class: "grid2" }, styleBox, bassBox, field("Duur", beats)));
    const cur = () => {
      const x = { mode: mode.value, root: root.value, bpm: Math.max(30, Math.min(300, Math.round(+bpm.value) || 70)) };
      return x.mode === "omk" ? Object.assign(x, { qual: qual.value }) : x.mode === "lead" ? Object.assign(x, { prog: prog.value, bass: bass.checked, beats: +beats.value })
        : Object.assign(x, { prog: prog.value, style: style.value, beats: +beats.value });
    };
    const draw = () => {
      omkBox.style.display = mode.value === "omk" ? "" : "none"; progBox.style.display = mode.value !== "omk" ? "" : "none";
      styleBox.style.display = mode.value === "prog" ? "" : "none"; bassBox.style.display = mode.value === "lead" ? "" : "none";
      preview.textContent = ""; preview.append(pianoChordsModule.preview(cur()));
    };
    mode.onchange = root.onchange = qual.onchange = prog.onchange = draw;
    draw();
    return { content: [field("Wat", mode), field("Grondtoon / toonsoort", root), omkBox, progBox,
      field("Doeltempo (bpm)", bpm, "De tempo-trap wordt 60% → 80% → 100% van dit tempo."), preview], read: cur };
  }
};

export { pianoChordsModule };
