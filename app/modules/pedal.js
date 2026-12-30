import { ownOn } from "../core/backing.js";
import { note as noteText } from "../core/i18n.js";
import { el } from "../core/dom.js";
import { PROGS } from "../guitar/chords.js";
import { click, startSeq } from "../guitar/sound.js";
import { ROOTS, mod12, pcOf } from "../guitar/theory.js";
import { keyName, keyboard } from "../piano/keyboard.js";
import { organ, organChord } from "../piano/sound.js";
import { CHORD_PATTERNS, HI, LO, PATTERNS, defaults, pedalLine } from "../piano/pedal-data.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: pedaal (organ pedal exercises) =================
// Bass lines for the feet on a pedal board (C2–D4 drawn): the note that sounds lights up, with the foot to use
// (alternating toes: L / R). Patterns: steps of the scale, root–fifth per chord (hymn playing), octave leaps, a
// walking bass, or only the root on 1 while the manual plays the chords (feet and hands together). The app plays
// the chords on the manual for the chord patterns, and the pedal notes too if you want (pedalOn). Item fields:
// pattern, root, prog (chord patterns), pedalOn, bpm.
const pedalModule = {
  id: "pedal", kind: "pedaal", instrument: "organ",
  addLabel: "🦶 Pedaal", formName: "pedaal", emptyMessage: "Kies een oefening",
  icon: "🦶", kicker: () => "Pedaal · orgel",
  title: s => { const d = defaults(s); return "Pedaal · " + PATTERNS.find(p => p[0] === d.pattern)[1].replace(/, het manuaal speelt mee$/, "") + " · " + d.root; },
  defaultTempos: s => { const b = +s.bpm || 60; return [...new Set([Math.round(b * .7 / 5) * 5, Math.round(b * .85 / 5) * 5, b])]; },
  listen: true,
  practice(item) {
    const d = defaults(item), line = pedalLine(d), flats = /b/.test(d.root) || d.root === "F";
    const used = new Set(line.filter(x => x.midi != null).map(x => x.midi)), marks = {};
    used.forEach(m => { marks[m] = { cls: mod12(m) === pcOf(d.root) ? "root" : "in", label: keyName(m, flats) }; });
    const kb = keyboard(LO, HI, marks);
    const foot = el("div", { class: "imp-now" }, "–"), chordName = el("div", { class: "imp-next", "data-notr": "" }, "");
    const isChord = CHORD_PATTERNS.includes(d.pattern);
    const cards = [el("section", { class: "card" },
      el("p", { class: "label", style: "margin-top:0" }, PATTERNS.find(p => p[0] === d.pattern)[1]),
      el("div", { class: "row", style: "align-items:baseline;gap:14px;margin:0 0 8px" }, foot, chordName),
      el("div", { class: "kb-wrap" }, kb.svg),
      el("p", { class: "hint", style: "margin-top:8px" }, "L / R = linker- of rechtervoet, met de punt van je schoen. Kijk niet naar je voeten: voel de afstand. " +
        "De zwarte toetsen helpen je oriënteren: de groepjes van twee en drie."),
      isChord ? el("p", { class: "hint" }, "Het manuaal speelt de akkoorden" + (d.pedalOn ? ", het pedaal speelt mee: zet het uit (✏️) om alleen te spelen." : "; jij speelt het pedaal alleen.")) : null)];
    const play = (t, btn) => {
      startSeq(t, 1, (i, time, later) => {
        const x = line[i % line.length];
        click(time, i % 4 === 0);
        if (x.chord) organChord(time, x.chord.rh, .3, 60 / t * 3.8);
        if (x.midi != null && (d.pedalOn || !isChord) && ownOn()) organ(time, x.midi, .5, 60 / t * .9);
        later(time, () => {
          kb.light(x.midi == null ? null : x.midi);
          if (x.midi != null) foot.textContent = (x.foot === "L" ? "Links" : "Rechts") + " · " + noteText(keyName(x.midi, flats) + (Math.floor(x.midi / 12) - 1));
          chordName.textContent = x.name || "";
        });
      }, () => { btn.classList.remove("on"); kb.light(null); foot.textContent = "–"; chordName.textContent = ""; });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "🦶", hint: "🦶 = de baslijn op dat tempo (één noot per tel)", own: !isChord || !!d.pedalOn };
  },
  preview: item => { const d = defaults(item), flats = /b/.test(d.root) || d.root === "F";
    return el("p", { class: "hint", "data-notr": "" }, pedalLine(d).slice(0, 16).map(x => x.midi == null ? "·" : noteText(keyName(x.midi, flats)) + (x.foot ? "(" + x.foot + ")" : "")).join(" ") + " …"); },
  form(s, preview) {
    const d0 = defaults(s);
    const pattern = sel(PATTERNS, d0.pattern), root = sel(ROOTS.map(r => [r, r]), d0.root), prog = sel(PROGS.map(p => [p[1], p[2]]), d0.prog);
    const pedalOn = el("input", { type: "checkbox", checked: d0.pedalOn });
    const bpm = el("input", { type: "number", min: 30, max: 200, value: d0.bpm });
    const chordBox = el("div", null, field("Akkoordenschema", prog), el("label", { class: "check", style: "margin:0 0 10px" }, pedalOn, "De app speelt het pedaal mee"));
    const cur = () => {
      const x = { pattern: pattern.value, root: root.value, bpm: Math.max(30, Math.min(200, Math.round(+bpm.value) || 60)) };
      return CHORD_PATTERNS.includes(x.pattern) ? Object.assign(x, { prog: prog.value, pedalOn: pedalOn.checked }) : x;
    };
    const draw = () => { chordBox.style.display = CHORD_PATTERNS.includes(pattern.value) ? "" : "none"; preview.textContent = ""; preview.append(pedalModule.preview(cur())); };
    pattern.onchange = root.onchange = prog.onchange = draw; draw();
    return { content: [field("Oefening", pattern), field("Toonsoort", root), chordBox,
      field("Doeltempo (bpm)", bpm, "Eén noot per tel. Begin traag: de trap gaat 70% → 85% → 100%."), preview], read: cur };
  }
};

export { pedalModule };
