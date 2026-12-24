// ================= small animations (rewards, not shows) =================
// Everything here is skipped when the phone asks for less motion (prefers-reduced-motion).
// Screens are rebuilt on every change (router.js route()), so a moment to celebrate is "marked" before the rebuild
// and "taken" by the new element: mark("day:2026-12-02") → route() → take("day:2026-12-02") === true once.
const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };
const marks = new Set();
const mark = k => { marks.add(k); };
const take = k => marks.delete(k);

const SPRING = "linear(0, 0.33 8%, 0.9 18%, 1.13 26%, 1.12 32%, 1.02 42%, 0.98 52%, 1 70%, 1)";
// a short spring "pop" of one element
function pop(node, from = 0.6) {
  if (!node || reduced() || !node.animate) return;
  node.animate([{ transform: `scale(${from})` }, { transform: "scale(1)" }], { duration: 520, easing: SPRING });
}
// orange confetti dots from the middle of an element; big = more, further (streak milestones)
const COLORS = ["#e8622c", "#f59a6e", "#ffd23f", "#2f7d5b", "#b8461a"];
const SNOW = ["#ffffff", "#f2c260", "#c62335", "#dce7ea", "#f2c260"];   // the Christmas theme (core/xmas.js)
function confetti(node, big) {
  if (!node || reduced() || !document.body.animate) return;
  const r = node.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const colors = document.documentElement.hasAttribute("data-xmas") ? SNOW : COLORS;
  const n = big ? 42 : 16, dist = big ? 170 : 80;
  for (let i = 0; i < n; i++) {
    const d = document.createElement("i");
    d.className = "confetti";
    const size = (big ? 6 : 5) + Math.random() * 4;
    Object.assign(d.style, { left: cx + "px", top: cy + "px", width: size + "px", height: size * (Math.random() < .5 ? 1 : 1.8) + "px",
      background: colors[i % colors.length], borderRadius: Math.random() < .5 ? "50%" : "2px" });
    document.body.append(d);
    const a = Math.random() * Math.PI * 2, s = dist * (0.5 + Math.random() * 0.6);
    const dx = Math.cos(a) * s, dy = Math.sin(a) * s - (big ? 60 : 30);
    d.animate([
      { transform: "translate(-50%,-50%) scale(1) rotate(0deg)", opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(calc(-50% + ${dx * 1.1}px), calc(-50% + ${dy + (big ? 120 : 60)}px)) rotate(${Math.random() * 720}deg)`, opacity: 0 },
    ], { duration: (big ? 1400 : 900) + Math.random() * 300, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => d.remove();
  }
}
// a number that counts up (the streak): from → to over ~0.6 s
function countUp(node, from, to) {
  if (!node || reduced() || to <= from || to - from > 50) return;
  const t0 = performance.now(), dur = 650;
  const step = now => {
    const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    node.textContent = String(Math.round(from + (to - from) * e));
    if (p < 1) requestAnimationFrame(step);
  };
  node.textContent = String(from);
  requestAnimationFrame(step);
  pop(node, 0.8);
}
// true when a number went up since the last time (badges: pop only when there is something new)
const seenNums = new Map();
function went(key, n) { const before = seenNums.get(key); seenNums.set(key, n); return before != null && n > before; }
// after the new screen is on the page (route() builds it synchronously; this runs right after)
const after = f => requestAnimationFrame(() => f());

const MILESTONES = [7, 14, 30, 50, 100, 150, 200, 365, 500, 1000];
export { MILESTONES, after, confetti, countUp, mark, pop, reduced, take, went };
