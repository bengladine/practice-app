import { backingOn } from "../core/backing.js";
import { note } from "../core/i18n.js";
import { el } from "../core/dom.js";
import { stopMetronome } from "../core/metronome.js";
import { startMic, stopMic } from "../guitar/mic.js";
import { click, startSeq } from "../guitar/sound.js";
import { keyboard, rangeFor } from "../piano/keyboard.js";
import { piano, pianoChord } from "../piano/sound.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";
import { PATTERNS, VOICE_TYPES, noteLabel, offTarget, pattern, voiceType, warmupStarts } from "../voice/data.js";

// ================= module: inzingen (voice warm-ups) =================
// A pattern (5-note scale, triad, octave leap, …) sung on every start note from the bottom of your range up by a
// half step (and back down), with the piano: a chord as a cue, then the notes along with you. The keys light up;
// 🎤 shows which note you sing and how far off you are. Item fields: pattern, voice (type → range), dir (op / op-neer), cue, bpm.
const DIRS = [["op", "Omhoog"], ["op-neer", "Omhoog en terug omlaag"]];
const defaults = s => ({ pattern: PATTERNS.some(p => p[0] === s.pattern) ? s.pattern : "five", voice: VOICE_TYPES.some(v => v[0] === s.voice) ? s.voice : "tenor",
  dir: s.dir === "op" ? "op" : "op-neer", cue: s.cue !== false, bpm: +s.bpm || 90 });

// every beat of the whole warm-up: { kind: "cue" | "note" | "rest", start, notes, i (step) }
function timeline(d) {
  const iv = pattern(d.pattern)[2], out = [];
  warmupStarts(d).forEach((s, i) => {
    if (d.cue) { out.push({ kind: "cue", start: s, i, notes: [s, s + 4, s + 7] }); out.push({ kind: "rest", start: s, i, notes: [] }); }
    iv.forEach(x => out.push({ kind: "note", start: s, i, notes: [s + x] }));
    out.push({ kind: "rest", start: s, i, notes: [] });
  });
  return out;
}

const warmupModule = {
  id: "warmup", kind: "inzingen", instrument: "voice",
  addLabel: "🌬 Inzingen", formName: "inzingen", emptyMessage: "Kies een oefening",
  icon: "🌬", kicker: () => "Inzingen · zang",
  title: s => { const d = defaults(s); return pattern(d.pattern)[1].replace(/ [\d-]+( en terug)?$/, "") + " · " + voiceType(d.voice)[1].toLowerCase(); },
  defaultTempos: s => { const b = +s.bpm || 90; return [...new Set([Math.round(b * .7 / 5) * 5, Math.round(b * .85 / 5) * 5, b])]; },
  listen: true,
  practice(item) {
    const d = defaults(item), [, vname, lo, hi] = voiceType(d.voice), p = pattern(d.pattern), starts = warmupStarts(d);
    const [klo, khi] = rangeFor([lo, hi]), marks = {};
    for (let m = lo; m <= hi; m++) marks[m] = { cls: "in", label: m % 12 === 0 ? note(noteLabel(m)) : "" };
    const kb = keyboard(klo, khi, marks);
    const now = el("p", { style: "margin:0 0 6px;font-size:1.3rem;font-weight:700", "data-notr": "" }, "–");
    const sung = el("p", { class: "hint", style: "margin:0 0 8px;min-height:1.4em" });
    let target = null, micOn = false;
    const micBtn = el("button", { class: "small", onclick: async () => {
      if (micOn) { stopMic(); micOn = false; micBtn.textContent = "🎤 Meeluisteren"; sung.textContent = ""; return; }
      micOn = await startMic(null, null, f => {
        if (!now.isConnected) { stopMic(); micOn = false; return; }        // left the practice screen
        if (!target) return;
        const o = offTarget(f, target, true);
        sung.textContent = "Je zingt " + note(noteLabel(o.sung)) + " · " + (Math.abs(o.cents) <= 25 ? "zuiver ✓" : o.cents > 0 ? o.cents + " cent te hoog" : -o.cents + " cent te laag");
      });
      micBtn.textContent = micOn ? "🎤 Luistert mee" : "🎤 Microfoon niet beschikbaar";
    } }, "🎤 Meeluisteren");
    const cards = [el("section", { class: "card" },
      el("p", { class: "label", style: "margin-top:0" }, p[1]),
      el("p", { class: "hint", style: "margin:0 0 8px" }, "Zing op " + p[3] + ". " + vname + ": van " + note(noteLabel(starts[0])) + " omhoog tot " + note(noteLabel(Math.max(...starts))) +
        (d.dir === "op" ? "" : " en terug") + " (" + starts.length + " keer)." + (d.cue ? " Voor elke herhaling speelt de piano het akkoord." : "")),
      now, sung, el("div", { class: "kb-wrap" }, kb.svg),
      el("div", { class: "row", style: "margin-top:8px" }, micBtn),
      el("p", { class: "hint" }, "Rustig in- en uitademen tussen de herhalingen. Wordt het te hoog of te laag? Stop: forceer niets."))];
    const play = (t, btn) => {
      const tl = timeline(d);
      startSeq(t, 1, (i, time, later) => {
        if (i >= tl.length) { later(time, () => stopMetronome()); return; }
        const ev = tl[i];
        if (ev.kind === "cue") pianoChord(time, ev.notes, .35, 60 / t * 1.6);
        if (ev.kind === "note") piano(time, ev.notes[0], .32, 60 / t * .95);
        if (backingOn()) click(time, i % 4 === 0);
        else if (ev.kind === "rest" && i + 1 < tl.length && tl[i + 1].kind !== "rest") click(time, false);
        later(time, () => {
          kb.light(ev.notes.length ? ev.notes : null);
          if (ev.kind === "note") target = ev.notes[0];
          now.textContent = note(noteLabel(ev.start)) + " · " + (ev.i + 1) + " / " + starts.length;
        });
      }, () => { btn.classList.remove("on"); kb.light(null); target = null; now.textContent = "–"; });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "🌬", hint: "🌬 = de hele reeks op dat tempo (tel = één noot)", clickOn: false };
  },
  preview: item => { const d = defaults(item), st = warmupStarts(d);
    return el("p", { class: "hint", "data-notr": "" }, pattern(d.pattern)[2].map(x => note(noteLabel(st[0] + x))).join(" ") + "  →  … " + note(noteLabel(Math.max(...st)))); },
  form(s, preview) {
    const d0 = defaults(s);
    const pat = sel(PATTERNS.map(p => [p[0], p[1]]), d0.pattern), voice = sel(VOICE_TYPES.map(v => [v[0], v[1] + " (" + note(noteLabel(v[2])) + "–" + note(noteLabel(v[3])) + ")"]), d0.voice);
    const dir = sel(DIRS, d0.dir), cue = el("input", { type: "checkbox", checked: d0.cue });
    const bpm = el("input", { type: "number", min: 40, max: 200, value: d0.bpm });
    const cur = () => ({ pattern: pat.value, voice: voice.value, dir: dir.value, cue: cue.checked, bpm: Math.max(40, Math.min(200, Math.round(+bpm.value) || 90)) });
    const draw = () => { preview.textContent = ""; preview.append(warmupModule.preview(cur())); };
    pat.onchange = voice.onchange = dir.onchange = draw;
    draw();
    return { content: [field("Oefening", pat), field("Stemsoort", voice, "Bepaalt waar de reeks begint en stopt. Twijfel je? Kies de lagere."),
      field("Richting", dir), el("label", { class: "check", style: "margin:6px 0 10px" }, cue, "Akkoord voor elke herhaling"),
      field("Doeltempo (bpm)", bpm, "Eén noot per tel. De trap gaat 70% → 85% → 100%."), preview], read: cur };
  }
};

export { timeline, warmupModule };
