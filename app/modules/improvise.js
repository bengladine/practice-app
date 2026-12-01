import { el } from "../core/dom.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { PROGS, QUAL } from "../guitar/chords.js";
import { click, startSeq } from "../guitar/sound.js";
import { ROOTS, SCALES, mod12, pcOf } from "../guitar/theory.js";
import { keyName, keyboard } from "../piano/keyboard.js";
import { keysSound } from "../piano/sound.js";
import { progressionVoicings } from "../piano/voicing.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: improviseren (piano / organ) =================
// A progression plays in a loop (bass + chords, optionally a click), and you improvise over it. The keyboard shows
// what fits the chord that sounds now: its chord tones (the root red), the scale of the key, or both; the next chord
// is shown too, so you can aim for it. Item fields: root, prog (PROGS numerals), show ("akkoord" / "ladder" / "beide"),
// beats (per chord: 2 / 4), click (true / false), bpm.
const SHOWS = [["akkoord", "De akkoordtonen"], ["ladder", "De toonladder van het stuk"], ["beide", "Toonladder, akkoordtonen sterker"]];
const defaults = s => ({ root: ROOTS.includes(s.root) ? s.root : "C", prog: PROGS.some(p => p[1] === s.prog) ? s.prog : PROGS[0][1],
  show: SHOWS.some(x => x[0] === s.show) ? s.show : "beide", beats: [2, 4].includes(+s.beats) ? +s.beats : 4, click: s.click !== false, bpm: +s.bpm || 80 });
const progName = prog => (PROGS.find(p => p[1] === prog) || [, , prog])[2];
// the scale over the whole progression: blues → the blues scale; a minor first chord → natural minor; else major
function keyScale(d, chords) {
  if (/blues/i.test(progName(d.prog))) return "blues";
  return chords[0] && QUAL[chords[0].qual].minor ? "mineur" : "majeur";
}
const LO = 48, HI = 83;                                            // C3 … B5: room for the right hand to roam

const improviseModule = {
  id: "improvise", kind: "improviseren", instrument: "piano", instruments: ["piano", "organ"],
  addLabel: "🎷 Improviseren", formName: "improviseren", emptyMessage: "Kies een akkoordenschema",
  icon: "🎷", kicker: s => "Improviseren · " + INSTRUMENTS[instrumentOf(Object.assign({ kind: "improviseren" }, s))].name.toLowerCase(),
  title: s => { const d = defaults(s); return "Improviseren · " + progName(d.prog).replace(/\s*\(.*\)$/, "") + " · " + d.root; },
  defaultTempos: s => { const b = +s.bpm || 80; return [...new Set([Math.round(b * .7 / 5) * 5, Math.round(b * .85 / 5) * 5, b])]; },
  practice(item) {
    const d = defaults(item), { note, chord } = keysSound(instrumentOf(item));
    const chords = progressionVoicings(d);
    if (!chords.length) return { cards: [el("p", { class: "error" }, "Dit schema kan ik niet lezen.")], play: () => {}, playLabel: "🎷", hint: "" };
    const scale = keyScale(d, chords), sIv = SCALES[scale].iv.concat(SCALES[scale].blue != null ? [SCALES[scale].blue] : []);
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
      el("div", { class: "row", style: "align-items:baseline;gap:14px;margin:0 0 8px", "data-notr": "" }, now, next),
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
  preview: item => { const d = defaults(item); return el("p", { class: "hint", "data-notr": "" }, progressionVoicings(d).map(c => c.name).join(" – ")); },
  form(s, preview) {
    const d0 = defaults(s);
    const root = sel(ROOTS.map(r => [r, r]), d0.root), prog = sel(PROGS.map(p => [p[1], p[2]]), d0.prog), show = sel(SHOWS, d0.show);
    const beats = sel([["4", "4 tellen per akkoord"], ["2", "2 tellen per akkoord"]], String(d0.beats));
    const clk = el("input", { type: "checkbox", checked: d0.click });
    const bpm = el("input", { type: "number", min: 30, max: 240, value: d0.bpm });
    const cur = () => ({ root: root.value, prog: prog.value, show: show.value, beats: +beats.value, click: clk.checked, bpm: Math.max(30, Math.min(240, Math.round(+bpm.value) || 80)) });
    const draw = () => { preview.textContent = ""; preview.append(improviseModule.preview(cur())); };
    root.onchange = prog.onchange = draw; draw();
    return { content: [field("Schema", prog), field("Toonsoort", root), field("Op het klavier", show),
      el("div", { class: "grid2" }, field("Duur", beats), el("label", { class: "check", style: "align-self:end;margin-bottom:14px" }, clk, "Tik op de tel")),
      field("Doeltempo (bpm)", bpm, "De trap gaat 70% → 85% → 100%."), preview], read: cur };
  }
};

export { improviseModule, keyScale };
