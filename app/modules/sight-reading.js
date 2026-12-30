import { ownOn } from "../core/backing.js";
import { el, mmss } from "../core/dom.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { secState, setSec } from "../core/state.js";
import { playSheet, sheet, sheetSwitches } from "../piano/abc.js";
import { KEYS, LEVELS, sightPiece } from "../piano/sheet-data.js";
import { keysSound } from "../piano/sound.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: bladlezen (piano / organ: sight-reading) =================
// A short piece at your level (8 bars, generated: same seed = same piece), on the staff. Start the half hour: learn it
// on your own; then play it and listen to the app's version (▶ on the ladder, with a count-in and the bar lit).
// 🎲 makes a new piece. Item fields: level, keysig (not "key": that is a song field shown as a chip), bpm. Progress: sections.main.seed / .studyStart.
const STUDY = 30 * 60 * 1000;
const SAMPLE = 7;   // the piece shown (and heard) in the form
const defaults = s => ({ level: LEVELS.some(l => l[0] === s.level) ? s.level : "1", keysig: KEYS.some(k => k[0] === s.keysig) ? s.keysig : "C", bpm: +s.bpm || 70 });

const sightReadingModule = {
  id: "sightReading", kind: "bladlezen", instrument: "piano", instruments: ["piano", "organ"],
  addLabel: "📄 Van blad lezen", formName: "van blad lezen", emptyMessage: "Kies een niveau",
  icon: "📄", kicker: s => "Van blad lezen · " + INSTRUMENTS[instrumentOf(Object.assign({ kind: "bladlezen" }, s))].name.toLowerCase(),
  title: s => { const d = defaults(s); return "Van blad lezen · " + LEVELS.find(l => l[0] === d.level)[1].replace(/:.*$/, "") + " · " + KEYS.find(k => k[0] === d.keysig)[1]; },
  defaultTempos: s => { const b = +s.bpm || 70; return [...new Set([Math.round(b * .7 / 5) * 5, Math.round(b * .85 / 5) * 5, b])]; },
  // the piece the form shows (its seed), not a random one
  listen: it => Object.assign({}, it, { sections: { main: { seed: SAMPLE } } }),
  practice(item, sec) {
    const d = defaults(item), { note } = keysSound(instrumentOf(item)), st = secState(item, sec.key);
    let seed = st.seed || 1 + Math.floor(Math.random() * 1e6), start = st.studyStart || 0, piece, box = el("div"), tick = null;
    const save = () => setSec(item, sec.key, { seed, studyStart: start }, true);
    if (!st.seed) save();
    const draw = () => { piece = sightPiece({ level: d.level, key: d.keysig, seed }); box.textContent = ""; box.append(sheet(piece.abc)); };
    const clock = el("p", { class: "imp-now", style: "margin:0" });
    const studyBtn = el("button", { class: "primary" });
    // fromTick: called by the timer; once you left the screen it stops itself
    const drawClock = fromTick => {
      const left = start ? STUDY - (Date.now() - start) : STUDY;
      if (fromTick === true && !clock.isConnected) { clearInterval(tick); return; }
      clock.textContent = left > 0 ? "⏱ " + mmss(Math.ceil(left / 1000)) : "⏱ 0:00";
      studyBtn.textContent = !start ? "⏱ Start het halfuur" : left > 0 ? "■ Stop de klok" : "Klaar? Speel het nu";
      if (start && left <= 0) clearInterval(tick);
    };
    studyBtn.onclick = () => {
      if (start && STUDY - (Date.now() - start) > 0) { start = 0; clearInterval(tick); }
      else if (!start) { start = Date.now(); clearInterval(tick); tick = setInterval(() => drawClock(true), 1000); }
      save(); drawClock();
    };
    if (start) tick = setInterval(() => drawClock(true), 1000);
    draw(); drawClock();
    const fresh = () => { seed = 1 + Math.floor(Math.random() * 1e6); start = 0; clearInterval(tick); save(); draw(); drawClock(); };
    const sw = sheetSwitches("sightLoop", false);
    const cards = [el("section", { class: "card" },
      el("p", { class: "label", style: "margin-top:0" }, LEVELS.find(l => l[0] === d.level)[1] + " · " + KEYS.find(k => k[0] === d.keysig)[1]),
      box,
      el("div", { class: "row", style: "align-items:center;gap:10px;margin-top:10px" }, clock, studyBtn, el("button", { class: "small", onclick: fresh }, "🎲 Nieuw stuk")),
      sw.row,
      el("p", { class: "hint" }, "Bekijk eerst het hele stuk: de toonsoort, de maatsoort, waar het hoog of laag gaat. Studeer het in, alleen, binnen het halfuur. " +
        "Speel het dan in één keer door, ook als er iets misgaat, en luister daarna naar de versie van de app (▶ hieronder)."))];
    const play = (t, btn) => {
      playSheet({ notes: piece.events, bpm: t, note: (...a) => ownOn() && note(...a), chord: () => {}, tick: sw.tick(), loop: sw.loop(), onBar: n => box.firstChild && box.firstChild.bar && box.firstChild.bar(n),
        onStop: () => { btn.classList.remove("on"); box.firstChild && box.firstChild.bar && box.firstChild.bar(null); } });
      btn.classList.add("on");
    };
    return { cards, play, playLabel: "▶", hint: "▶ = de app speelt het stuk, na één maat aftellen", clickOn: sw.tick(), own: true, ownStart: true };
  },
  preview: item => { const d = defaults(item); return el("p", { class: "hint" }, LEVELS.find(l => l[0] === d.level)[1] + " · " + KEYS.find(k => k[0] === d.keysig)[1]); },
  form(s, preview) {
    const d0 = defaults(s);
    const level = sel(LEVELS, d0.level), key = sel(KEYS.map(k => [k[0], k[1]]), d0.keysig), bpm = el("input", { type: "number", min: 30, max: 200, value: d0.bpm });
    const cur = () => ({ level: level.value, keysig: key.value, bpm: Math.max(30, Math.min(200, Math.round(+bpm.value) || 70)) });
    const draw = () => { preview.textContent = ""; const p = sightPiece({ level: level.value, key: key.value, seed: SAMPLE }); preview.append(sheet(p.abc)); };
    level.onchange = key.onchange = draw; draw();
    return { content: [field("Niveau", level), field("Toonsoort", key), field("Tempo om naar te luisteren (bpm)", bpm), preview], read: cur };
  }
};

export { sightReadingModule };
