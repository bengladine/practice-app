import { el } from "./dom.js";

// ================= scroll wheel: pick a number by scrolling, not typing =================
// The metronome screen (screens/metronome.js) and the click's ⚙︎ options on a practice screen (core/metronome.js).
// wheel(values, get, set, aria, fmt) → the wheel; put it in a .wh-wrap (app.css) and call .sync() once it is on screen.
const ROW = 36;
function wheel(values, get, set, aria, fmt) {
  const txt = v => fmt ? fmt(v) : String(v);
  const items = values.map(v => el("div", { class: "wh-i", "data-notr": /^[\d%]+$/.test(txt(v)) ? "" : null }, txt(v)));
  const box = el("div", { class: "wh", tabindex: 0, role: "spinbutton", "aria-label": aria }, el("div", { class: "wh-pad" }), items, el("div", { class: "wh-pad" }));
  let idx = -1, timer = 0;
  const clampI = i => Math.max(0, Math.min(values.length - 1, i));
  const mark = i => {
    if (i === idx) return;
    if (items[idx]) items[idx].classList.remove("on");
    idx = i; items[i].classList.add("on");
    box.setAttribute("aria-valuenow", values[i]); box.setAttribute("aria-valuetext", items[i].textContent);
  };
  const near = () => clampI(Math.round(box.scrollTop / ROW));
  const commit = () => { const i = near(); mark(i); if (values[i] !== get()) set(values[i]); };
  const go = i => box.scrollTo({ top: clampI(i) * ROW, behavior: "smooth" });
  box.addEventListener("scroll", () => { mark(near()); clearTimeout(timer); timer = setTimeout(commit, 140); }, { passive: true });
  box.addEventListener("keydown", e => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault(); e.stopPropagation(); go(near() + (e.key === "ArrowDown" ? 1 : -1));
  });
  items.forEach((it, i) => it.addEventListener("click", () => go(i)));
  // to the current value (after it changed elsewhere, or once the wheel is on screen)
  box.sync = () => {
    const v = get();
    let i = values.indexOf(v);
    if (i < 0) i = values.reduce((b, x, j) => Math.abs(x - v) < Math.abs(values[b] - v) ? j : b, 0);
    if (box.offsetParent) box.scrollTop = i * ROW;
    mark(i);
  };
  return box;
}

export { wheel };
