import { note } from "../core/i18n.js";
import { el } from "../core/dom.js";
import { audio } from "../core/metronome.js";
import { startMic, stopMic } from "../guitar/mic.js";
import { ensureAudio } from "../guitar/sound.js";
import { piano } from "../piano/sound.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";
import { VOICE_TYPES, noteLabel, offTarget, voiceType } from "../voice/data.js";
import { instrumentOf } from "../core/instruments.js";
import { STRINGS, placeOf } from "../cello/data.js";
import { bowed, loadCello } from "../cello/sound.js";

// ================= module: toonraken (voice, pitch matching) =================
// The piano plays a note in your range; you sing it. The microphone hears you: a meter shows how many cents you're
// off, and when you hold it in tune for a second it counts. Free practice, or the ladder (seconds per note, a round
// of 10). Item fields: voice (range), pool ("stam": the white keys / "alle"), strict (±15 instead of ±25 cents),
// anyOctave (an octave lower or higher counts too).
const ROUND = 10, HOLD = 1000;
// Also for cello (item.instrument): an intonation trainer. A range on the fingerboard instead of a voice type, a bowed
// sound, and after each note where it's played (string and finger). Another octave doesn't count there.
const CELLO_RANGES = [["eerste", "1ste positie (C2 – D4)", 36, 62], ["laag", "C- en G-snaar (C2 – C3)", 36, 48], ["hoog", "D- en A-snaar (D3 – D4)", 50, 62], ["vier", "Tot de 4de positie (C2 – G4)", 36, 67]];
const isCello = s => instrumentOf(Object.assign({ kind: "toonraken" }, s)) === "cello";
const defaults = s => isCello(s)
  ? { instrument: "cello", range: CELLO_RANGES.some(r => r[0] === s.range) ? s.range : "eerste", pool: s.pool === "alle" ? "alle" : "stam", strict: !!s.strict, anyOctave: false }
  : { voice: VOICE_TYPES.some(v => v[0] === s.voice) ? s.voice : "tenor", pool: s.pool === "alle" ? "alle" : "stam", strict: !!s.strict, anyOctave: s.anyOctave !== false };
// [id, label, lowest, highest] of the notes asked (a voice: its range minus a step at both ends)
const rangeOf = d => d.instrument === "cello" ? CELLO_RANGES.find(r => r[0] === d.range) : (v => [v[0], v[1], v[2] + 2, v[3] - 2])(voiceType(d.voice));
const placeText = m => { const p = placeOf(m); return p ? STRINGS[p.s] + "-snaar, " + (p.finger ? p.finger + "e vinger" : "open") + (p.pos === "4" ? " (4e positie)" : "") : ""; };
const WHITE = [0, 2, 4, 5, 7, 9, 11];

const pitchMatchModule = {
  id: "pitchMatch", kind: "toonraken", instrument: "voice", instruments: ["voice", "cello"], byInstrument: true,
  addLabel: "🎯 Toon raken", labels: { cello: "🎯 Zuiver spelen" }, formName: "toon raken", emptyMessage: "Kies je stemsoort",
  icon: "🎯", kicker: s => isCello(s || {}) ? "Zuiver spelen · cello" : "Toon raken · zang", unit: "s",
  title: s => { const d = defaults(s); return (d.instrument === "cello" ? "Zuiver spelen · " + rangeOf(d)[1].replace(/ \(.*\)$/, "").toLowerCase() : "Toon raken · " + voiceType(d.voice)[1].toLowerCase()) + (d.pool === "alle" ? " · alle noten" : "") + (d.strict ? " · streng" : ""); },
  defaultTempos: () => [8, 5, 3],
  practice(item) {
    const d = defaults(item), [, , lo, hi] = rangeOf(d), tol = d.strict ? 15 : 25, cello = d.instrument === "cello";
    if (cello) loadCello();
    const pool = []; for (let m = lo; m <= hi; m++) if (d.pool === "alle" || WHITE.includes(m % 12)) pool.push(m);
    let target = null, inSince = 0, done = false, right = 0, asked = 0, round = null, timer = null, nextT = null, micOn = false;
    const big = el("div", { class: "notebig", "data-notr": "" }, "🎯");
    const sub = el("div", { class: "notesub" }, cello ? "Tik op ▶ Start. Je ziet en hoort een noot: speel hem zuiver en hou hem vast." : "Tik op ▶ Start. Je hoort een noot: zing hem na en hou hem vast.");
    const needle = el("i", { class: "pm-needle" });
    const meter = el("div", { class: "pm-meter" }, el("span", { class: "pm-ok", style: "width:" + tol + "%;left:" + (50 - tol / 2) + "%" }), needle);
    const sung = el("p", { class: "hint", style: "margin:4px 0;min-height:1.4em", "data-notr": "" });
    const score = el("p", { class: "hint", style: "margin:4px 0" });
    const startBtn = el("button", { class: "primary", onclick: () => go() }, "▶ Start");
    const again = el("button", { class: "small", onclick: () => target && hear() }, "🔊 Nog eens");
    const hear = () => { ensureAudio(); (cello ? bowed : piano)(audio.currentTime + .05, target, .45, 1.6); };
    const drawScore = () => { score.textContent = asked ? right + " / " + asked + " geraakt" + (round ? " · ronde " + Math.min(asked + 1, ROUND) + " / " + ROUND : "") : ""; };
    const clear = () => { clearInterval(timer); clearTimeout(nextT); timer = nextT = null; };
    const onPitch = f => {
      if (!target || done || !big.isConnected) return;
      const o = offTarget(f, target, d.anyOctave), c = Math.max(-50, Math.min(50, o.cents));
      needle.style.left = (50 + c) + "%";
      sung.textContent = note(noteLabel(o.sung)) + " · " + (o.cents > 0 ? "+" : "") + o.cents + " cent" + (d.anyOctave && o.octave ? " (een octaaf " + (o.octave < 0 ? "lager" : "hoger") + ": telt mee)" : "");
      if (Math.abs(o.cents) <= tol) { if (!inSince) inSince = performance.now(); else if (performance.now() - inSince >= HOLD) hit(true); }
      else inSince = 0;
    };
    const ensureMic = async () => {
      if (micOn) return true;
      micOn = await startMic(null, null, onPitch, cello ? { lo: 55 } : {});
      if (!micOn) sub.textContent = "De microfoon werkt niet: geef de app toegang tot de microfoon en probeer opnieuw.";
      return micOn;
    };
    const ask = () => {
      clear();
      if (!big.isConnected) { stopMic(); micOn = false; return; }                 // left the practice screen
      if (round && asked >= ROUND) return finish();
      const prev = target;
      do target = pool[Math.floor(Math.random() * pool.length)]; while (pool.length > 1 && target === prev);
      done = false; inSince = 0;
      big.textContent = note(noteLabel(target)); sub.textContent = cello ? "Speel deze noot en hou hem vast." : "Zing deze noot en hou hem vast.";
      needle.style.left = "50%"; sung.textContent = "";
      startBtn.style.display = "none"; again.style.display = "";
      drawScore(); hear();
      if (round) { let left = round.t; timer = setInterval(() => { left--; if (left <= 0) hit(false); }, 1000); }
    };
    const hit = ok => {
      if (done) return;
      done = true; clear(); asked++;
      if (ok) right++;
      big.textContent = (ok ? "✓ " : "✗ ") + note(noteLabel(target));
      sub.textContent = (ok ? "Geraakt!" : "Te laat. Luister nog eens en probeer de volgende.") + (cello ? " · " + placeText(target) : "");
      drawScore();
      nextT = setTimeout(ask, ok ? 900 : 2000);
    };
    const go = async () => { if (await ensureMic()) ask(); };
    const finish = () => {
      clear();
      const r = round; round = null;
      big.textContent = right + "/" + asked;
      sub.textContent = right >= ROUND - 1 ? "Top! Vink ‘Lukt op " + r.t + "’ aan." : "Nog eens? Elke noot binnen " + r.t + " seconden.";
      startBtn.style.display = ""; startBtn.textContent = "▶ Verder oefenen"; again.style.display = "none"; target = null;
      r.btn.classList.remove("on"); drawScore();
    };
    again.style.display = "none";
    const cards = [el("section", { class: "card" }, big, sub, meter, sung, score, el("div", { class: "row" }, startBtn, again),
      el("p", { class: "hint" }, cello ? "Groen = zuiver (±" + tol + " cent). Hou de noot 1 seconde in het groen. Leg je gsm een eindje van de cello, niet op de kam. Te hoog of te laag? Schuif je vinger een klein beetje; controleer met de open snaren."
        : "Groen = zuiver (±" + tol + " cent). Hou de noot 1 seconde in het groen. Zing op ‘a’ of ‘oe’, niet te luid; een koptelefoon helpt, dan hoort de microfoon de piano niet."))];
    const play = async (t, btn) => {
      clear();
      if (round && round.btn === btn) { round = null; btn.classList.remove("on"); return; }
      if (round) round.btn.classList.remove("on");
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      round = { t, btn }; right = asked = 0; target = null;
      if (await ensureMic()) ask(); else { round = null; btn.classList.remove("on"); }
    };
    return { cards, after: [], play, playLabel: "⏱", unit: "s", hint: "⏱ = een ronde van " + ROUND + ", zoveel seconden per noot" };
  },
  preview: item => { const d = defaults(item), [, name, lo, hi] = rangeOf(d);
    return el("p", { class: "hint", "data-notr": "" }, name.replace(/ \(.*\)$/, "") + ": " + note(noteLabel(lo)) + " – " + note(noteLabel(hi))); },
  form(s, preview, ins) {
    const d0 = defaults(Object.assign({}, s, { instrument: ins }));
    const cello = ins === "cello";
    const voice = cello ? sel(CELLO_RANGES.map(r => [r[0], r[1]]), d0.range) : sel(VOICE_TYPES.map(v => [v[0], v[1] + " (" + note(noteLabel(v[2])) + "–" + note(noteLabel(v[3])) + ")"]), d0.voice);
    const pool = sel([["stam", cello ? "Alleen stamtonen (C D E F G A B)" : "Alleen de witte toetsen (C D E F G A B)"], ["alle", "Alle noten"]], d0.pool);
    const strict = el("input", { type: "checkbox", checked: d0.strict }), anyOctave = el("input", { type: "checkbox", checked: d0.anyOctave });
    const cur = () => cello ? { instrument: "cello", range: voice.value, pool: pool.value, strict: strict.checked, anyOctave: false }
      : { voice: voice.value, pool: pool.value, strict: strict.checked, anyOctave: anyOctave.checked };
    const draw = () => { preview.textContent = ""; preview.append(pitchMatchModule.preview(cur())); };
    voice.onchange = draw; draw();
    return { content: [field(cello ? "Bereik" : "Stemsoort", voice), field("Noten", pool),
      el("label", { class: "check" }, strict, "Streng: ±15 cent in plaats van ±25"),
      cello ? null : el("label", { class: "check", style: "margin:6px 0 10px" }, anyOctave, "Een octaaf lager of hoger telt ook"), preview].filter(Boolean), read: cur };
  }
};

export { pitchMatchModule };
