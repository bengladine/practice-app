import { el, prefs, savePrefs } from "./dom.js";
import { icon } from "./icons.js";

// ================= autoscroll: ▶ and a speed slider (1–10) =================
// For a sheet (PDF / photo): in the full screen (core/sheetview.js) and on the practice screen itself (core/media.js).
// autoscroll({ step, atEnd, factor, paused, btnClass, size }):
//   step(px)  scrolls px further down; atEnd() says the end is reached (then it stops; ▶ there starts from the top
//   with restart()); factor() multiplies the speed (the zoom); paused() skips a frame (e.g. while pinching).
// Returns { box, set(on), toggle(), playing() }. The speed is remembered (prefs.scrollSpeed); the screen stays on
// while it scrolls (wake lock, where the browser has it). It stops by itself once box is no longer on the page.
const SPEED_PX = [6, 9, 13, 18, 25, 34, 46, 62, 85, 115];   // px per second, for speed 1–10

function autoscroll({ step, atEnd, restart, factor = () => 1, paused = () => false, btnClass = "small", size = 18 }) {
  let speed = Math.min(10, Math.max(1, Math.round(+prefs.scrollSpeed || 3)));
  let on = false, raf = 0, last = 0, carry = 0, wake = null;
  const playBtn = el("button", { type: "button", class: btnClass + " as-play", "aria-label": "Automatisch scrollen", title: "Automatisch scrollen", onclick: () => set(!on) });
  const slider = el("input", { type: "range", min: 1, max: 10, step: 1, value: speed, class: "as-speed", "aria-label": "Snelheid" });
  const speedTxt = el("span", { class: "as-num", "data-notr": "" }, String(speed));
  slider.addEventListener("input", () => { speed = +slider.value; speedTxt.textContent = String(speed); prefs.scrollSpeed = speed; savePrefs(); });
  const box = el("div", { class: "as" }, playBtn, el("span", { class: "as-lbl" }, "Snelheid"), slider, speedTxt);

  const awake = async yes => {
    try {
      if (yes && !wake && navigator.wakeLock && document.visibilityState === "visible") { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); }
      if (!yes && wake) { await wake.release(); wake = null; }
    } catch (e) {}
  };
  function frame(t) {
    if (!on) return;
    if (!box.isConnected) return set(false);
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    if (!paused()) {
      carry += SPEED_PX[speed - 1] * factor() * dt;
      const whole = Math.floor(carry);
      if (whole) { carry -= whole; step(whole); if (atEnd()) return set(false); }
    }
    raf = requestAnimationFrame(frame);
  }
  function set(yes) {
    on = yes;
    playBtn.textContent = ""; playBtn.append(icon(on ? "pause" : "play", size));
    playBtn.classList.toggle("on", on);
    playBtn.setAttribute("aria-pressed", String(on));
    cancelAnimationFrame(raf); last = 0; carry = 0;
    awake(on);
    if (on) { if (atEnd() && restart) restart(); raf = requestAnimationFrame(frame); }
  }
  set(false);
  return { box, set, toggle: () => set(!on), playing: () => on };
}

export { autoscroll };
