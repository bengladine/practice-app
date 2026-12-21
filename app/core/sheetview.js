import { el, prefs, savePrefs } from "./dom.js";
import { icon } from "./icons.js";

// ================= the sheet full screen (PDF pages / photos) =================
// "⛶ Volledig scherm" on the sheet card (core/media.js): the pages fill the screen, on top of the app, with
// - zoom: − / + (or pinch with two fingers, or Ctrl + wheel / trackpad pinch on a computer); 100% = the page as wide as
//   the screen. Pages are drawn again sharp at the new size; while pinching the old picture is stretched.
// - autoscroll: ▶ scrolls down slowly, the slider sets the speed (1–10). It stops at the end; scrolling yourself
//   meanwhile is fine (it goes on from where you are).
// A tap on the pages hides / shows the bars. ✕ or Esc closes it. Zoom and speed are remembered (prefs.sheetZoom, .scrollSpeed).
// The screen stays on while it is open (wake lock, where the browser has it).
// items: [{ page, label }] for a PDF page (pdf.js page) or [{ img: url, label }] for a photo, in order.
const ZMIN = 0.4, ZMAX = 5;
const SPEED_PX = [6, 9, 13, 18, 25, 34, 46, 62, 85, 115];   // px per second at 100%, for speed 1–10
const clampZ = z => Math.min(ZMAX, Math.max(ZMIN, z));

function openSheetViewer(items, title) {
  if (!items.length) return;
  let zoom = clampZ(+prefs.sheetZoom || 1);
  let speed = Math.min(10, Math.max(1, Math.round(+prefs.scrollSpeed || 3)));
  let playing = false, raf = 0, last = 0, carry = 0, wake = null;

  const pages = el("div", { class: "sv-pages" });
  const scroller = el("div", { class: "sv-scroll" }, pages);
  const pct = el("span", { class: "sv-pct" });
  const btn = (name, label, fn) => { const b = el("button", { class: "sv-btn", "aria-label": label, title: label, onclick: fn }); b.append(icon(name, 22)); return b; };
  const playBtn = btn("play", "Automatisch scrollen", () => setPlaying(!playing));
  const slider = el("input", { type: "range", min: 1, max: 10, step: 1, value: speed, class: "sv-speed", "aria-label": "Snelheid" });
  const speedTxt = el("span", { class: "sv-pct" }, String(speed));
  slider.addEventListener("input", () => { speed = +slider.value; speedTxt.textContent = String(speed); prefs.scrollSpeed = speed; savePrefs(); });
  const top = el("div", { class: "sv-bar sv-top" },
    btn("x", "Sluiten", () => close()),
    el("span", { class: "sv-title", "data-notr": "" }, title || ""),
    btn("minus", "Kleiner", () => zoomTo(zoom / 1.25)),
    pct,
    btn("plus", "Groter", () => zoomTo(zoom * 1.25)),
    btn("expand", "Schermbreed", () => zoomTo(1)));
  const bottom = el("div", { class: "sv-bar sv-bottom" }, playBtn, el("span", { class: "sv-lbl" }, "Snelheid"), slider, speedTxt);
  const box = el("div", { class: "sv", role: "dialog", "aria-modal": "true" }, scroller, top, bottom);

  // ---- the pages: a box per page with its size set from zoom; drawn when near the screen ----
  const slots = items.map(it => {
    const s = { it, ratio: 1.414, drawn: 0, busy: false };
    if (it.page) { const v = it.page.getViewport({ scale: 1 }); s.ratio = v.height / v.width; s.node = el("canvas"); }
    else { s.node = el("img", { src: it.img, alt: it.label || "" }); s.node.addEventListener("load", () => { s.ratio = s.node.naturalHeight / s.node.naturalWidth || s.ratio; layout(); }); }
    s.node.className = "sv-page";
    if (items.length > 1 && it.label) pages.append(el("p", { class: "sv-pg" }, it.label));
    pages.append(s.node);
    return s;
  });
  const fitW = () => Math.max(200, scroller.clientWidth - 16);
  function layout() {
    const w = Math.round(fitW() * zoom);
    slots.forEach(s => { s.node.style.width = w + "px"; s.node.style.height = Math.round(w * s.ratio) + "px"; });
    pct.textContent = Math.round(zoom * 100) + "%";
    drawVisible();
  }
  async function draw(s) {
    if (!s.it.page || s.busy) return;
    const w = parseFloat(s.node.style.width);
    if (s.drawn === w) return;
    s.busy = true;
    try {
      const base = s.it.page.getViewport({ scale: 1 });
      // sharp on the screen, but at most ~12 megapixels per page (phones refuse bigger canvases)
      let scale = w / base.width * Math.min(window.devicePixelRatio || 1, 2);
      const px = base.width * base.height * scale * scale;
      if (px > 12e6) scale *= Math.sqrt(12e6 / px);
      const vp = s.it.page.getViewport({ scale });
      const off = document.createElement("canvas");
      off.width = vp.width; off.height = vp.height;
      await s.it.page.render({ canvasContext: off.getContext("2d"), viewport: vp }).promise;
      s.node.width = off.width; s.node.height = off.height;
      s.node.getContext("2d").drawImage(off, 0, 0);
      off.width = off.height = 0;
      s.drawn = w;
    } catch (e) { /* closed or gone meanwhile */ }
    s.busy = false;
    if (box.isConnected && parseFloat(s.node.style.width) !== s.drawn) drawVisible();
  }
  let drawT = 0;
  function drawVisible() {
    clearTimeout(drawT);
    drawT = setTimeout(() => {
      const h = scroller.clientHeight;
      slots.forEach(s => { const r = s.node.getBoundingClientRect(); if (r.bottom > -h && r.top < 2 * h) draw(s); });
    }, 60);
  }
  scroller.addEventListener("scroll", drawVisible, { passive: true });

  // ---- zoom, keeping the point (cx, cy) of the screen where it is ----
  function zoomTo(z, cx, cy) {
    z = clampZ(z);
    if (Math.abs(z - zoom) < 0.001) return;
    const r = z / zoom;
    if (cx == null) { cx = scroller.clientWidth / 2; cy = scroller.clientHeight / 2; }
    const x = scroller.scrollLeft + cx, y = scroller.scrollTop + cy;
    zoom = z; prefs.sheetZoom = Math.round(z * 1000) / 1000; savePrefs();
    layout();
    scroller.scrollLeft = x * r - cx; scroller.scrollTop = y * r - cy;
  }
  // two fingers: the pages are stretched while pinching, drawn at the new size when you let go
  let pinch = null;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  scroller.addEventListener("touchstart", e => {
    if (e.touches.length !== 2) return;
    const b = scroller.getBoundingClientRect();
    const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - b.left, cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - b.top;
    pinch = { d: dist(e.touches), cx, cy, s: 1 };
    pages.style.transformOrigin = (scroller.scrollLeft + cx) + "px " + (scroller.scrollTop + cy) + "px";
  }, { passive: true });
  scroller.addEventListener("touchmove", e => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    pinch.s = clampZ(zoom * dist(e.touches) / pinch.d) / zoom;
    pages.style.transform = "scale(" + pinch.s + ")";
  }, { passive: false });
  const endPinch = e => {
    if (!pinch || e.touches.length >= 2) return;
    const p = pinch; pinch = null;
    pages.style.transform = ""; pages.style.transformOrigin = "";
    zoomTo(zoom * p.s, p.cx, p.cy);
  };
  scroller.addEventListener("touchend", endPinch);
  scroller.addEventListener("touchcancel", endPinch);
  // Ctrl + wheel, and a trackpad pinch (the browser sends it as Ctrl + wheel)
  scroller.addEventListener("wheel", e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const b = scroller.getBoundingClientRect();
    zoomTo(zoom * Math.exp(-e.deltaY * 0.01), e.clientX - b.left, e.clientY - b.top);
  }, { passive: false });

  // ---- a tap (not a scroll or a pinch) hides / shows the bars ----
  let down = null;
  scroller.addEventListener("pointerdown", e => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; });
  scroller.addEventListener("pointerup", e => {
    if (!down || pinch) return;
    const tap = Math.abs(e.clientX - down.x) < 8 && Math.abs(e.clientY - down.y) < 8 && Date.now() - down.t < 350;
    down = null;
    if (tap) box.classList.toggle("bare");
  });

  // ---- autoscroll ----
  function step(t) {
    if (!playing) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    if (!pinch) {
      carry += SPEED_PX[speed - 1] * Math.sqrt(zoom) * dt;
      const whole = Math.floor(carry);
      if (whole) {
        carry -= whole;
        const before = scroller.scrollTop;
        scroller.scrollTop = before + whole;
        if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) return setPlaying(false);
      }
    }
    raf = requestAnimationFrame(step);
  }
  function setPlaying(on) {
    playing = on;
    playBtn.textContent = ""; playBtn.append(icon(on ? "pause" : "play", 22));
    playBtn.classList.toggle("on", on);
    cancelAnimationFrame(raf); last = 0; carry = 0;
    if (on) {
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) scroller.scrollTop = 0;   // at the end: start again from the top
      raf = requestAnimationFrame(step);
    }
  }

  // ---- open / close ----
  const keys = e => {
    if (!box.isConnected) return document.removeEventListener("keydown", keys);
    if (e.key === "Escape") close();
    else if (e.key === " " && e.target.tagName !== "INPUT") { e.preventDefault(); setPlaying(!playing); }
    else if (e.key === "+" || e.key === "=") zoomTo(zoom * 1.25);
    else if (e.key === "-") zoomTo(zoom / 1.25);
  };
  const resized = () => { if (box.isConnected) layout(); else window.removeEventListener("resize", resized); };
  const keepAwake = async () => { try { if (!wake && navigator.wakeLock && document.visibilityState === "visible") { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) {} };
  const visible = () => { if (!box.isConnected) return document.removeEventListener("visibilitychange", visible); keepAwake(); };
  const fsGone = () => { if (!document.fullscreenElement) close(); };
  const left = () => close();   // ← Terug / the back gesture: the screen behind changes, so the viewer goes
  function close() {
    if (!box.isConnected) return;
    setPlaying(false); clearTimeout(drawT);
    document.removeEventListener("keydown", keys); window.removeEventListener("resize", resized);
    document.removeEventListener("visibilitychange", visible); document.removeEventListener("fullscreenchange", fsGone);
    window.removeEventListener("hashchange", left);
    if (wake) { wake.release().catch(() => {}); wake = null; }
    if (document.fullscreenElement === box) document.exitFullscreen().catch(() => {});
    box.remove();
    document.body.classList.remove("no-scroll");
    slots.forEach(s => { if (s.it.page) s.node.width = s.node.height = 0; });   // free the memory of the big pages
  }
  setPlaying(false);
  document.body.append(box);
  document.body.classList.add("no-scroll");
  document.addEventListener("keydown", keys);
  window.addEventListener("resize", resized);
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("hashchange", left);
  keepAwake();
  // the real full screen where the browser allows it (not on an iPhone: there the viewer simply covers the app)
  if (box.requestFullscreen) box.requestFullscreen({ navigationUI: "hide" }).then(() => document.addEventListener("fullscreenchange", fsGone)).catch(() => {});
  layout();
  return close;
}

export { openSheetViewer };
