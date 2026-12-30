import { ownOn } from "../core/backing.js";
import { el, prefs, savePrefs } from "../core/dom.js";
import { QUAL } from "../guitar/chords.js";
import { fretboard } from "../guitar/neck.js";
import { click, pluck, startSeq } from "../guitar/sound.js";
import { NOTES_F, NOTES_S, ROOTS, mod12, pcOf, tuningKeyOf, tuningOf, tuningSuffix, tuningsFor } from "../guitar/theory.js";
import { pianoChord } from "../piano/sound.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: baslijn (bass: a line over a chord progression) =================
// Pick a key, a chord progression and a pattern (root notes, root-fifth, arpeggio, an approach note…). The app writes
// the line as tab (with the chord above each bar) and shows it on the neck; ▶ plays it with the chords softly under
// it (switch off per device: prefs.blChords) and a click on every beat. One bar per chord, 4/4.
// Item fields: key (ROOTS), prog (PROGS), pattern (PATTERNS), tuning (a bass tuning).
const PROGS = [
  ["pop", "I – V – vi – IV (pop)", [[0, "maj"], [7, "maj"], [9, "min"], [5, "maj"]]],
  ["rock", "I – IV – V – I", [[0, "maj"], [5, "maj"], [7, "maj"], [0, "maj"]]],
  ["vijftig", "I – vi – IV – V (jaren ’50)", [[0, "maj"], [9, "min"], [5, "maj"], [7, "maj"]]],
  ["mineur", "i – VI – III – VII (mineur)", [[0, "min"], [8, "maj"], [3, "maj"], [10, "maj"]]],
  ["blues", "12-maten blues", [[0, "7"], [0, "7"], [0, "7"], [0, "7"], [5, "7"], [5, "7"], [0, "7"], [0, "7"], [7, "7"], [5, "7"], [0, "7"], [7, "7"]]],
  ["jazz", "ii – V – I (jazz)", [[2, "m7"], [7, "7"], [0, "maj7"], [0, "maj7"]]]
];
// per bar: [steps per beat, (chord, next chord) → semitones above the chord's root ("n" = the next root, a half step below)]
const third = c => QUAL[c.q].iv[1], fifth = c => QUAL[c.q].iv[2], top = c => QUAL[c.q].iv[3] != null ? QUAL[c.q].iv[3] : 12;
const PATTERNS = [
  ["grond", "Grondtoon (kwarten)", 1, () => [0, 0, 0, 0]],
  ["rock", "Grondtoon in achtsten (rock)", 2, () => [0, 0, 0, 0, 0, 0, 0, 0]],
  ["kwint", "Grondtoon en kwint", 1, c => [0, fifth(c), 0, fifth(c)]],
  ["octaaf", "Grondtoon, kwint, octaaf", 1, c => [0, fifth(c), 12, fifth(c)]],
  ["arp", "Arpeggio (1 3 5 en terug)", 1, c => [0, third(c), fifth(c), top(c)]],
  ["naderen", "Met naderingsnoot naar het volgende akkoord", 1, c => [0, third(c), fifth(c), "n"]]
];
const defaults = s => ({ key: ROOTS.includes(s.key) ? s.key : "A", prog: PROGS.some(p => p[0] === s.prog) ? s.prog : "pop",
  pattern: PATTERNS.some(p => p[0] === s.pattern) ? s.pattern : "grond" });
const progOf = id => PROGS.find(p => p[0] === id), patternOf = id => PATTERNS.find(p => p[0] === id);
// chord names in the key ("Am", "F", "G7"): flats in flat keys and minor keys that use them
function chordsOf(d) {
  const k = pcOf(d.key), minor = d.prog === "mineur";
  const flat = /b/.test(d.key) || (minor ? ["D", "G", "C", "F"] : ["F"]).includes(d.key);
  return progOf(d.prog)[2].map(([iv, q]) => ({ pc: mod12(k + iv), q, name: (flat ? NOTES_F : NOTES_S)[mod12(k + iv)] + QUAL[q].sym }));
}

// The line: per note { p (MIDI), s, f, bar, chord }. Roots sit low (the lowest string's octave); each bar is played
// around its root: the root on the lowest string where it is at fret 7 or lower, the other notes as close as can be.
function lineOf(d, T) {
  const chords = chordsOf(d), [, , steps, notes] = patternOf(d.pattern), low = T.open[0];
  const rootMidi = pc => low + mod12(pc - low);
  const spots = p => T.open.map((o, s) => ({ s, f: p - o })).filter(x => x.f >= 0 && x.f <= 15);
  const out = [];
  chords.forEach((c, bar) => {
    const next = chords[(bar + 1) % chords.length], r = rootMidi(c.pc);
    const home = spots(r).find(x => x.f <= 7) || spots(r)[0];
    notes(c).forEach(iv => {
      let p = iv === "n" ? rootMidi(next.pc) - 1 : r + iv;
      if (p < low) p += 2;   // no room below the next root: come from a half step above instead
      const best = spots(p).sort((a, b) => Math.abs(a.f - home.f) - Math.abs(b.f - home.f) || a.s - b.s)[0];
      out.push({ p, s: best.s, f: best.f, bar, chord: c, d: mod12(p - pcOf(d.key)) });
    });
  });
  return { notes: out, chords, steps, perBar: steps * 4 };
}
// the line as tab, 2 bars per row (fits a phone), the chord name above each bar
function lineTab(line, T) {
  const rows = [], n = T.names.length, w = Math.max(...T.names.map(x => x.length));
  for (let b0 = 0; b0 < line.chords.length; b0 += 2) {
    const bars = line.chords.slice(b0, b0 + 2).map((c, j) => line.notes.filter(x => x.bar === b0 + j));
    const cell = (x, s) => (x.s === s ? String(x.f) : "").padEnd(2, "-") + "-";
    // each bar is "-" + 3 characters per note + "|": the chord's name starts where its bar does
    const names = " ".repeat(w + 1) + bars.map((ns, j) => { const len = 2 + 3 * ns.length; return (" " + line.chords[b0 + j].name).padEnd(len).slice(0, len); }).join("");
    const strs = T.names.map((_, s) => s).reverse().map(s => T.names[s].padEnd(w) + "|" + bars.map(ns => "-" + ns.map(x => cell(x, s)).join("") + "|").join(""));
    rows.push([names.trimEnd()].concat(strs).join("\n"));
  }
  return rows.join("\n\n");
}
// the chord softly under the line, around C3–C4
const padNotes = c => QUAL[c.q].iv.map(x => 48 + c.pc + x).map(m => m > 64 ? m - 12 : m);
const neckOf = (d, line, T, item) => {
  const seen = {}, spots = line.notes.filter(x => !seen[x.s + ":" + x.f] && (seen[x.s + ":" + x.f] = true));
  // like a scale position: only the frets the line uses, so the neck fits the screen
  return fretboard({ root: d.key, type: d.prog === "mineur" ? "mineur" : "majeur", title: "hals", tuning: item.tuning, instrument: "bass" },
    spots.map(x => ({ s: x.s, f: x.f, p: x.p, d: x.d })), "noot");
};
// "12-maten blues in A · naderingsnoot" (the kicker already says Baslijn)
const SHORT = { grond: "grondtoon", rock: "achtsten", kwint: "grondtoon en kwint", octaaf: "1 5 8", arp: "arpeggio", naderen: "naderingsnoot" };
const titleOf = s => { const d = defaults(s); return progOf(d.prog)[1].replace(/\s*\(.*\)$/, "") + " in " + d.key + (d.prog === "mineur" ? "m" : "") + " · " + SHORT[d.pattern] + tuningSuffix(Object.assign({ instrument: "bass" }, s)); };

const basslineModule = {
  id: "bassline", kind: "baslijn", instrument: "bass",
  addLabel: "🎶 Baslijn over akkoorden", formName: "baslijn", emptyMessage: "Kies een akkoordenschema",
  icon: "🎶", kicker: () => "Baslijn",
  title: titleOf,
  defaultTempos: () => [60, 80, 100],
  listen: true,
  practice(item) {
    const d = defaults(item), T = tuningOf(Object.assign({}, item, { instrument: "bass" })), line = lineOf(d, T);
    const box = el("div", { class: "fb-wrap" });
    let fb = neckOf(d, line, T, item); box.append(fb.svg);
    const pad = el("input", { type: "checkbox", checked: prefs.blChords !== false, onchange: () => { prefs.blChords = pad.checked; savePrefs(); } });
    const cards = [
      el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, "Tab"),
        el("pre", { class: "tab", "data-notr": "" }, lineTab(line, T)),
        el("p", { class: "hint" }, "Eén maat per akkoord, 4 tellen. " + (d.pattern === "naderen" ? "De laatste noot van elke maat ligt een halve toon onder de volgende grondtoon: zo ‘loop’ je naar het volgende akkoord. " : "") +
          "Speel eerst traag en hou de tel vast; de grondtoon valt altijd op tel 1.")),
      el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, "Hals"), box,
        el("p", { class: "hint", "data-notr": "" }, line.chords.map(c => c.name).join(" – ")),
        el("label", { class: "check", style: "margin:8px 0 0" }, pad, "De akkoorden zacht laten meespelen"))
    ];
    const play = (t, btn) => {
      startSeq(t, line.steps, (i, time, later) => {
        const x = line.notes[i % line.notes.length], inBar = i % line.perBar;
        if (ownOn()) pluck(time, x.p, .7, 60 / t / line.steps * .95, "bass");
        if (i % line.steps === 0) click(time, inBar === 0);
        if (inBar === 0 && pad.checked) pianoChord(time, padNotes(x.chord), .12, 60 / t * 4 * .95);
        later(time, () => fb && fb.hit(x));
      }, () => { btn.classList.remove("on"); fb && fb.hit(null); });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "▶", hint: "▶ = speelt de baslijn met een tik op elke tel", own: true };
  },
  preview: item => { const d = defaults(item), T = tuningOf(Object.assign({}, item, { instrument: "bass" })); return el("pre", { class: "tab", "data-notr": "" }, lineTab(lineOf(d, T), T)); },
  form(s, preview) {
    const d0 = defaults(s);
    const key = sel(ROOTS.map(r => [r, r]), d0.key);
    const prog = sel(PROGS.map(p => [p[0], p[1]]), d0.prog);
    const pattern = sel(PATTERNS.map(p => [p[0], p[1]]), d0.pattern);
    const tun = sel(tuningsFor("bass").map(([k, v]) => [k, v.name]), tuningKeyOf(Object.assign({}, s, { instrument: "bass" })));
    const cur = () => ({ key: key.value, prog: prog.value, pattern: pattern.value, tuning: tun.value });
    const draw = () => {
      const c = cur(), T = tuningOf(Object.assign({ instrument: "bass" }, c));
      preview.textContent = ""; preview.append(el("pre", { class: "tab", "data-notr": "" }, lineTab(lineOf(c, T), T)));
    };
    key.onchange = prog.onchange = pattern.onchange = tun.onchange = draw; draw();
    return { content: [el("div", { class: "grid2" }, field("Toonsoort", key), field("Akkoorden", prog)), field("Patroon", pattern), field("Stemming", tun), preview,
      el("p", { class: "hint" }, "Begin met de grondtoon in kwarten. Zit dat goed, kies dan kwint, octaaf of arpeggio; de naderingsnoot is de stap naar walking bass.")], read: cur };
  }
};

export { basslineModule, chordsOf, lineOf, lineTab };
