import { el } from "../core/dom.js";
import { audio } from "../core/metronome.js";
import { startMic, stopMic } from "../guitar/mic.js";
import { ensureAudio } from "../guitar/sound.js";
import { piano } from "../piano/sound.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";
import { VOICE_TYPES, noteLabel, offTarget, voiceType } from "../voice/data.js";

// ================= module: toonraken (voice, pitch matching) =================
// The piano plays a note in your range; you sing it. The microphone hears you: a meter shows how many cents you're
// off, and when you hold it in tune for a second it counts. Free practice, or the ladder (seconds per note, a round
// of 10). Item fields: voice (range), pool ("stam": the white keys / "alle"), strict (±15 instead of ±25 cents),
// anyOctave (an octave lower or higher counts too).
const ROUND = 10, HOLD = 1000;
const defaults = s => ({ voice: VOICE_TYPES.some(v => v[0] === s.voice) ? s.voice : "tenor", pool: s.pool === "alle" ? "alle" : "stam",
  strict: !!s.strict, anyOctave: s.anyOctave !== false });
const WHITE = [0, 2, 4, 5, 7, 9, 11];

const pitchMatchModule = {
  id: "pitchMatch", kind: "toonraken", instrument: "voice",
  addLabel: "🎯 Toon raken", formName: "toon raken", emptyMessage: "Kies je stemsoort",
  icon: "🎯", kicker: () => "Toon raken · zang", unit: "s",
  title: s => { const d = defaults(s); return "Toon raken · " + voiceType(d.voice)[1].toLowerCase() + (d.pool === "alle" ? " · alle noten" : "") + (d.strict ? " · streng" : ""); },
  defaultTempos: () => [8, 5, 3],
  practice(item) {
    const d = defaults(item), [, , lo, hi] = voiceType(d.voice), tol = d.strict ? 15 : 25;
    const pool = []; for (let m = lo + 2; m <= hi - 2; m++) if (d.pool === "alle" || WHITE.includes(m % 12)) pool.push(m);
    let target = null, inSince = 0, done = false, right = 0, asked = 0, round = null, timer = null, nextT = null, micOn = false;
    const big = el("div", { class: "notebig", "data-notr": "" }, "🎯");
    const sub = el("div", { class: "notesub" }, "Tik op ▶ Start. Je hoort een noot: zing hem na en hou hem vast.");
    const needle = el("i", { class: "pm-needle" });
    const meter = el("div", { class: "pm-meter" }, el("span", { class: "pm-ok", style: "width:" + tol + "%;left:" + (50 - tol / 2) + "%" }), needle);
    const sung = el("p", { class: "hint", style: "margin:4px 0;min-height:1.4em", "data-notr": "" });
    const score = el("p", { class: "hint", style: "margin:4px 0" });
    const startBtn = el("button", { class: "primary", onclick: () => go() }, "▶ Start");
    const again = el("button", { class: "small", onclick: () => target && hear() }, "🔊 Nog eens");
    const hear = () => { ensureAudio(); piano(audio.currentTime + .05, target, .45, 1.6); };
    const drawScore = () => { score.textContent = asked ? right + " / " + asked + " geraakt" + (round ? " · ronde " + Math.min(asked + 1, ROUND) + " / " + ROUND : "") : ""; };
    const clear = () => { clearInterval(timer); clearTimeout(nextT); timer = nextT = null; };
    const onPitch = f => {
      if (!target || done || !big.isConnected) return;
      const o = offTarget(f, target, d.anyOctave), c = Math.max(-50, Math.min(50, o.cents));
      needle.style.left = (50 + c) + "%";
      sung.textContent = noteLabel(o.sung) + " · " + (o.cents > 0 ? "+" : "") + o.cents + " cent" + (d.anyOctave && o.octave ? " (een octaaf " + (o.octave < 0 ? "lager" : "hoger") + ": telt mee)" : "");
      if (Math.abs(o.cents) <= tol) { if (!inSince) inSince = performance.now(); else if (performance.now() - inSince >= HOLD) hit(true); }
      else inSince = 0;
    };
    const ensureMic = async () => {
      if (micOn) return true;
      micOn = await startMic(null, null, onPitch);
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
      big.textContent = noteLabel(target); sub.textContent = "Zing deze noot en hou hem vast.";
      needle.style.left = "50%"; sung.textContent = "";
      startBtn.style.display = "none"; again.style.display = "";
      drawScore(); hear();
      if (round) { let left = round.t; timer = setInterval(() => { left--; if (left <= 0) hit(false); }, 1000); }
    };
    const hit = ok => {
      if (done) return;
      done = true; clear(); asked++;
      if (ok) right++;
      big.textContent = (ok ? "✓ " : "✗ ") + noteLabel(target);
      sub.textContent = ok ? "Geraakt!" : "Te laat. Luister nog eens en probeer de volgende.";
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
      el("p", { class: "hint" }, "Groen = zuiver (±" + tol + " cent). Hou de noot 1 seconde in het groen. Zing op ‘a’ of ‘oe’, niet te luid; een koptelefoon helpt, dan hoort de microfoon de piano niet."))];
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
  preview: item => { const d = defaults(item), [, name, lo, hi] = voiceType(d.voice);
    return el("p", { class: "hint", "data-notr": "" }, name + ": " + noteLabel(lo + 2) + " – " + noteLabel(hi - 2)); },
  form(s, preview) {
    const d0 = defaults(s);
    const voice = sel(VOICE_TYPES.map(v => [v[0], v[1] + " (" + noteLabel(v[2]) + "–" + noteLabel(v[3]) + ")"]), d0.voice);
    const pool = sel([["stam", "Alleen de witte toetsen (C D E F G A B)"], ["alle", "Alle noten"]], d0.pool);
    const strict = el("input", { type: "checkbox", checked: d0.strict }), anyOctave = el("input", { type: "checkbox", checked: d0.anyOctave });
    const cur = () => ({ voice: voice.value, pool: pool.value, strict: strict.checked, anyOctave: anyOctave.checked });
    const draw = () => { preview.textContent = ""; preview.append(pitchMatchModule.preview(cur())); };
    voice.onchange = draw; draw();
    return { content: [field("Stemsoort", voice), field("Noten", pool),
      el("label", { class: "check" }, strict, "Streng: ±15 cent in plaats van ±25"),
      el("label", { class: "check", style: "margin:6px 0 10px" }, anyOctave, "Een octaaf lager of hoger telt ook"), preview], read: cur };
  }
};

export { pitchMatchModule };
