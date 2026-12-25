import { el, todayKey } from "./dom.js";
import { metro } from "./metronome.js";
import { syncExercise } from "./played.js";

// ================= playing counts as practising =================
// A day counts as a practice day (the streak, and what the teacher sees) when you tick something (core/state.js
// setSec), or when you play exercises for PLAY_MIN minutes that day. Playing = an exercise's practice screen is open
// and on screen, you started it (a ▶ / 🥁 tempo button, ▶ in the notation or groove player), and either the
// metronome runs or you touched the screen in the last IDLE seconds. The Drumsheet player is another site: the app
// can't hear it play, so a tap into it counts as a touch.
// The seconds are kept per day on this device only (localStorage "pa-play-YYYY-MM-DD"); only the day itself is saved
// (meta.days, as before), and the whole minutes as meta.played[day].ex (core/played.js), every 5 minutes and when
// you leave the screen, for the week's totals and your teacher.
const PLAY_MIN = 3, PLAY_SEC = PLAY_MIN * 60, IDLE = 120;
const K = () => "pa-play-" + todayKey;
const playedToday = () => { try { return +localStorage.getItem(K()) || 0; } catch (e) { return 0; } };
const save = s => { try { localStorage.setItem(K(), String(s)); } catch (e) {} };

let screen = null;   // { node, started, last, line }
let tick = null;

// one practice screen: call with its root node and a line to show the time in; returns started() for play buttons
// onMinute: called once, after a minute played on this screen (this exercise was practised today)
function trackPlaying(node, line, onMinute) {
  screen = { node, started: false, last: 0, line, secs: 0, onMinute };
  draw();
  if (!tick) tick = setInterval(step, 1000);
  return () => { if (screen && screen.node === node) { screen.started = true; screen.last = Date.now(); draw(); } };
}
function touched() { if (screen) screen.last = Date.now(); }
function step() {
  if (!screen) return;
  if (!screen.node.isConnected) { syncExercise(Math.floor(playedToday() / 60)); screen = null; clearInterval(tick); tick = null; return; }
  if (!screen.started || document.visibilityState !== "visible") return;
  if (!metro && Date.now() - screen.last > IDLE * 1000) return;
  const before = playedToday(), now = before + 1;
  save(now);
  if (++screen.secs === 60 && screen.onMinute) screen.onMinute();
  if (before < PLAY_SEC && now >= PLAY_SEC) import("../screens/celebrate.js").then(m => m.practised());
  if (now % 5 === 0 || now === PLAY_SEC) draw();
  if (now % 300 === 0 || now === PLAY_SEC) syncExercise(Math.floor(now / 60));
}
const mmss = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
function draw() {
  if (!screen || !screen.line) return;
  const s = playedToday(), l = screen.line;
  l.textContent = "";
  if (s >= PLAY_SEC) { l.hidden = false; l.classList.add("ok"); l.append("✓ Vandaag telt als oefendag"); return; }
  l.classList.remove("ok");
  // nothing played yet: no line (how it counts is under ⋯ → "Hoe telt oefenen?")
  l.hidden = !s && !screen.started;
  l.append(s ? "⏱ " + mmss(s) + " gespeeld vandaag · na " + PLAY_MIN + " minuten telt het als oefendag"
    : "⏱ Speel " + PLAY_MIN + " minuten (of vink iets af): dan telt vandaag als oefendag");
}
// a touch anywhere (also a tap into the groove player, which takes the focus away from this page)
addEventListener("pointerdown", touched, true);
addEventListener("keydown", touched, true);
addEventListener("blur", () => { if (screen && document.activeElement && document.activeElement.tagName === "IFRAME") { screen.started = true; touched(); draw(); } });

// the line itself
const playLine = () => el("p", { class: "hint play-line", "aria-live": "polite" });

export { PLAY_MIN, PLAY_SEC, playLine, playedToday, trackPlaying };
