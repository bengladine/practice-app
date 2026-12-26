import { note as noteText } from "../core/i18n.js";
import { el } from "../core/dom.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { audio } from "../core/metronome.js";
import { ensureAudio } from "../guitar/sound.js";
import { sheet } from "../piano/abc.js";
import { keyName, keyboard } from "../piano/keyboard.js";
import { NOTE_SETS, readingNote } from "../piano/sheet-data.js";
import { keysSound } from "../piano/sound.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: notenlezen (piano / organ: a note on the staff → the key) =================
// A note on a staff (treble, bass or both clefs, with sharps and flats if you want); tap the key on the keyboard.
// Free practice, or the time ladder (seconds per note, a round of 10), like the note finder for guitar.
// Item fields: set (NOTE_SETS).
const ROUND = 10;
const defaults = s => ({ set: NOTE_SETS.some(x => x[0] === s.set) ? s.set : "treble" });

const noteReadingModule = {
  id: "noteReading", kind: "notenlezen", instrument: "piano", instruments: ["piano", "organ"],
  addLabel: "🎼 Noten lezen", formName: "noten lezen", emptyMessage: "Kies welke noten",
  icon: "🎼", kicker: s => "Noten lezen · " + INSTRUMENTS[instrumentOf(Object.assign({ kind: "notenlezen" }, s))].name.toLowerCase(), unit: "s",
  title: s => "Noten lezen · " + NOTE_SETS.find(x => x[0] === defaults(s).set)[1],
  defaultTempos: () => [8, 5, 3],
  practice(item) {
    const d = defaults(item), { note } = keysSound(instrumentOf(item));
    let q = null, right = 0, asked = 0, round = null, timer = null, nextT = null;
    const staff = el("div", { class: "nr-staff" });
    const sub = el("div", { class: "notesub" }, "Tik op ▶ Start. Zoek de noot op het klavier.");
    const score = el("p", { class: "hint", style: "margin:4px 0" });
    const startBtn = el("button", { class: "primary", onclick: () => ask() }, "▶ Start");
    const kb = keyboard(36, 84, {}, false, m => answer(m));
    const drawScore = () => { score.textContent = asked ? right + " / " + asked + " goed" + (round ? " · ronde " + Math.min(asked + 1, ROUND) + " / " + ROUND : "") : ""; };
    const clear = () => { clearInterval(timer); clearTimeout(nextT); timer = nextT = null; };
    const ask = () => {
      clear();
      if (!staff.isConnected) { round = null; return; }
      if (round && asked >= ROUND) return finish();
      const prev = q;
      do q = readingNote(d.set); while (prev && q.midi === prev.midi);
      staff.textContent = ""; staff.append(sheet(q.abc, { small: true, width: 120 }));
      sub.textContent = round ? "Binnen " + round.t + " seconden…" : "Welke toets?";
      kb.mark(null); startBtn.style.display = "none"; drawScore();
      if (round) { let left = round.t; timer = setInterval(() => { left--; if (left <= 0) answer(null); else sub.textContent = left + "…"; }, 1000); }
    };
    const answer = m => {
      if (!q || q.done) { if (m != null) { ensureAudio(); note(audio.currentTime + .02, m, .4, .8); } return; }
      q.done = true; clear(); asked++;
      ensureAudio(); note(audio.currentTime + .02, q.midi, .4, .9);
      const ok = m === q.midi;
      if (ok) right++;
      kb.mark(m != null && !ok ? [m] : null, "bad"); setTimeout(() => kb.light(q.midi), 0);
      sub.textContent = (ok ? "✓ " : m == null ? "Te laat · " : "✗ ") + noteText(keyName(q.midi, q.acc < 0) + (Math.floor(q.midi / 12) - 1));
      drawScore();
      nextT = setTimeout(() => { kb.light(null); ask(); }, ok ? 900 : 2000);
    };
    const finish = () => {
      clear();
      const r = round; round = null;
      sub.textContent = right >= ROUND - 1 ? "Top! " + right + "/" + asked + ". Vink ‘Lukt op " + r.t + "’ aan." : right + "/" + asked + ". Nog eens? Elke noot binnen " + r.t + " seconden.";
      startBtn.style.display = ""; startBtn.textContent = "▶ Verder oefenen"; q = null;
      r.btn.classList.remove("on"); drawScore();
    };
    const cards = [el("section", { class: "card" }, staff, sub, score, el("div", { class: "kb-wrap", style: "margin:8px 0" }, kb.svg),
      el("div", { class: "row" }, startBtn),
      el("p", { class: "hint" }, "De C onder het klavier is de middelste C (C4). Tip: leer eerst de ‘ankernoten’: de middelste C, de G van de vioolsleutel en de F van de bassleutel."))];
    const play = (t, btn) => {
      clear();
      if (round && round.btn === btn) { round = null; btn.classList.remove("on"); return; }
      if (round) round.btn.classList.remove("on");
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      round = { t, btn }; right = asked = 0; q = null; ask();
    };
    return { cards, after: [], play, playLabel: "⏱", unit: "s", hint: "⏱ = een ronde van " + ROUND + ", zoveel seconden per noot" };
  },
  preview: item => el("p", { class: "hint" }, NOTE_SETS.find(x => x[0] === defaults(item).set)[1]),
  form(s, preview) {
    const set = sel(NOTE_SETS.map(x => [x[0], x[1]]), defaults(s).set);
    const cur = () => ({ set: set.value });
    const draw = () => { preview.textContent = ""; preview.append(noteReadingModule.preview(cur())); };
    set.onchange = draw; draw();
    return { content: [field("Welke noten", set), preview], read: cur };
  }
};

export { noteReadingModule };
