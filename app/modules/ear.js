import { el } from "../core/dom.js";
import { audio } from "../core/metronome.js";
import { QUAL } from "../guitar/chords.js";
import { ensureAudio, pluck } from "../guitar/sound.js";
import { organ, piano } from "../piano/sound.js";
import { instrumentOf } from "../core/instruments.js";
import { bowed, loadCello } from "../cello/sound.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";
import { CHORD_LEVELS, DIRS, INTERVALS, INT_LEVELS, WHATS, answersOf, defaults } from "./ear-data.js";

// ================= module: gehoor (guitar, ear training) =================
// Hear an interval or a chord (guitar sound for guitar, organ for organ, piano for piano and voice), tap what it is.
// One module for four instruments (item.instrument); the old kinds gehoor-piano / gehoor-zang are aliases. Free practice: ▶ Start, then a new one after
// every answer. The ladder is about speed (like the note finder): a round of 10 with t seconds per question.
// Item fields: what ("int" / "akk"), level ("1"–"4": each adds to the one before), dir (intervals: op / neer / samen / mix).
const ROUND = 10;
const pick = a => a[Math.floor(Math.random() * a.length)];
const intName = n => INTERVALS.find(i => i[0] === n)[1];
const answerName = (d, a) => d.what === "akk" ? QUAL[a].name : intName(a);

const SOUND = { guitar: [(t, m, v, d) => pluck(t, m, v, d, "guitar"), 45], bass: [(t, m, v, d) => pluck(t, m, v, d, "bass"), 36], ukulele: [(t, m, v, d) => pluck(t, m, v, d, "ukulele"), 57], cello: [bowed, 45], piano: [piano, 52], organ: [organ, 52], voice: [piano, 50] };
const earModule = {
  id: "ear", kind: "gehoor", instrument: "guitar", instruments: ["guitar", "bass", "ukulele", "piano", "organ", "voice", "cello"],
  aliases: { "gehoor-piano": "piano", "gehoor-zang": "voice" },
  addLabel: "👂 Gehoor", formName: "gehoor", emptyMessage: "Kies wat je wil herkennen",
  icon: "👂", kicker: () => "Gehoortraining", unit: "s",
  title: s => {
    const d = defaults(s);
    return d.what === "akk" ? "Akkoorden herkennen · " + CHORD_LEVELS.find(l => l[0] === d.level)[1]
      : "Intervallen herkennen · " + INT_LEVELS.find(l => l[0] === d.level)[1] + " · " + DIRS.find(x => x[0] === d.dir)[1].toLowerCase();
  },
  defaultTempos: () => [8, 5, 3],
  practice(item) {
    const [note, low] = SOUND[instrumentOf(item)] || SOUND.guitar;
    if (note === bowed) loadCello();
    const d = defaults(item), answers = answersOf(d);
    let q = null, right = 0, asked = 0, streak = 0, round = null, timer = null, nextT = null;
    const big = el("div", { class: "notebig" }, "👂");
    const sub = el("div", { class: "notesub" }, "Tik op ▶ Start, luister, en kies wat je hoort.");
    const score = el("p", { class: "hint", style: "margin:6px 0" });
    const grid = el("div", { class: "chips", style: "flex-wrap:wrap;gap:6px;margin:8px 0" });
    const again = el("button", { class: "small", onclick: () => q && hear(q) }, "🔊 Nog eens");
    const startBtn = el("button", { class: "primary", onclick: () => ask() }, "▶ Start");
    // play a question: an interval (two notes, or together) or a chord (arpeggio, then strummed)
    const hear = x => {
      ensureAudio();
      const t = audio.currentTime + .05;
      if (d.what === "akk") {
        const iv = QUAL[x.a].iv;
        iv.forEach((n, i) => note(t + i * .35, x.root + n, .4, 1.2));
        iv.forEach((n, i) => note(t + iv.length * .35 + .3 + i * .03, x.root + n, .32, 2));
      } else if (x.dir === "samen") { note(t, x.root, .4, 1.8); note(t, x.root + x.a, .4, 1.8); }
      else if (x.dir === "neer") { note(t, x.root + x.a, .45, 1); note(t + .7, x.root, .45, 1.4); }
      else { note(t, x.root, .45, 1); note(t + .7, x.root + x.a, .45, 1.4); }
    };
    const drawScore = () => { score.textContent = asked ? right + " / " + asked + " goed" + (streak > 1 ? " · " + streak + " op rij" : "") + (round ? " · ronde " + Math.min(asked + 1, ROUND) + " / " + ROUND : "") : ""; };
    const clearTimers = () => { clearInterval(timer); clearTimeout(nextT); timer = nextT = null; };
    const ask = () => {
      clearTimers();
      if (!big.isConnected) { round = null; return; }        // left the practice screen
      if (round && asked >= ROUND) return finish();
      const a = pick(answers.filter(x => !q || answers.length < 2 || x !== q.a || Math.random() < .3));
      const dir = d.dir === "mix" ? pick(["op", "neer", "samen"]) : d.dir;
      q = { a, dir, root: low + Math.floor(Math.random() * 15), done: false };
      big.textContent = "?"; sub.textContent = d.what === "akk" ? "Welk akkoord?" : "Welk interval?" + (d.dir === "mix" ? " (" + DIRS.find(x => x[0] === dir)[1].toLowerCase() + ")" : "");
      startBtn.style.display = "none"; again.style.display = "";
      drawButtons(); drawScore(); hear(q);
      if (round) {
        let left = round.t;
        big.textContent = left;
        timer = setInterval(() => { left--; if (left > 0) big.textContent = left; else answer(null); }, 1000);
      }
    };
    const answer = a => {
      if (!q || q.done) return;
      q.done = true; clearTimers();
      asked++;
      const ok = a === q.a;
      if (ok) { right++; streak++; } else streak = 0;
      big.textContent = ok ? "✓" : "✗";
      sub.textContent = (ok ? "" : (a === null ? "Te laat · " : "Nee · ")) + "het was: " + answerName(d, q.a);
      [...grid.children].forEach(b => { b.disabled = true; b.classList.toggle("on", b.dataset.a === String(q.a)); });
      drawScore();
      nextT = setTimeout(ask, ok ? 900 : 2200);
    };
    const drawButtons = () => {
      grid.textContent = "";
      answers.forEach(a => grid.append(el("button", { type: "button", "data-a": String(a), onclick: () => answer(a) }, answerName(d, a))));
    };
    const finish = () => {
      clearTimers();
      const r = round; round = null;
      big.textContent = right + "/" + asked;
      sub.textContent = right >= ROUND - 1 ? "Top! Vink ‘Lukt op " + r.t + "’ aan." : "Nog eens? Elke vraag binnen " + r.t + " seconden.";
      grid.textContent = ""; again.style.display = "none"; startBtn.style.display = ""; startBtn.textContent = "▶ Verder oefenen";
      r.btn.classList.remove("on"); drawScore();
    };
    drawButtons(); [...grid.children].forEach(b => { b.disabled = true; });
    again.style.display = "none";
    const cards = [el("section", { class: "card" }, big, sub, score, grid, el("div", { class: "row" }, startBtn, again),
      el("p", { class: "hint" }, d.what === "akk" ? "Je hoort het akkoord eerst noot per noot, dan aangeslagen." : "Tip: koppel elk interval aan het begin van een liedje dat je kent."))];
    // the ladder: a round of 10, t seconds per question
    const play = (t, btn) => {
      clearTimers();
      if (round && round.btn === btn) { round = null; btn.classList.remove("on"); return; }
      if (round) round.btn.classList.remove("on");
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      round = { t, btn }; right = asked = streak = 0; q = null;
      ask();
    };
    return { cards, after: [], play, playLabel: "⏱", unit: "s", hint: "⏱ = een ronde van " + ROUND + ", zoveel seconden per vraag" };
  },
  preview: item => el("p", { class: "hint" }, answersOf(defaults(item)).map(a => answerName(defaults(item), a)).join(" · ")),
  form(s, preview) {
    const d0 = defaults(s);
    const what = sel(WHATS, d0.what), level = sel([], d0.level), dir = sel(DIRS, d0.dir);
    const dirBox = el("div", null, field("Richting", dir));
    const cur = () => ({ what: what.value, level: level.value, dir: dir.value });
    const fillLevels = () => {
      const list = what.value === "akk" ? CHORD_LEVELS : INT_LEVELS, keep = level.value || d0.level;
      level.textContent = "";
      list.forEach(l => level.append(el("option", { value: l[0], selected: l[0] === keep }, l[1])));
    };
    const draw = () => {
      dirBox.style.display = what.value === "int" ? "" : "none";
      preview.textContent = ""; preview.append(earModule.preview(cur()));
    };
    what.onchange = () => { fillLevels(); draw(); };
    level.onchange = dir.onchange = draw;
    fillLevels(); draw();
    const content = [field("Wat", what), field("Niveau", level, "Elk niveau voegt toe aan het vorige."), dirBox, preview];
    const read = () => { const d = cur(); if (d.what === "akk") delete d.dir; return d; };
    return { content, read };
  }
};


export { earModule };
