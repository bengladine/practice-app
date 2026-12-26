import { addDays, el, today, todayKey, ymd } from "../core/dom.js";
import { MILESTONES, confetti, reduced } from "../core/fx.js";
import { daysInRow } from "../core/i18n.js";
import { icon } from "../core/icons.js";
import { jingle, loadJingle } from "../core/jingle.js";
import { xmasOn } from "../core/xmas.js";
import { audio } from "../core/metronome.js";
import { meta } from "../core/state.js";
import { store } from "../core/store.js";
import { streakInfo } from "../core/streak.js";
import { ensureAudio, pluck } from "../guitar/sound.js";

// ================= "Goed geoefend!" =================
// The first practice of the day (a tempo ticked, a clean run, "Kan ik", a routine done, homework) marks today and
// queues this moment: the streak rolls up like an odometer inside a ring that draws itself, pops, confetti, a chime,
// today's dot fills in. In the middle of practising it waits until you're back on the list (no interruption).
let pending = null;
function practised() {
  if ((meta.days || []).includes(todayKey)) return;
  const before = streakInfo(meta.days);
  meta.days = (meta.days || []).concat(todayKey);
  store.saveMeta({ days: meta.days }).catch(() => {});
  if (xmasOn()) loadJingle();   // ready by the time it rings
  pending = { from: before.n, to: streakInfo(meta.days).n, back: before.lead > 0 && before.n > 0 };
  if (!location.hash || location.hash === "#/") setTimeout(showPending, 350);
}
function showPending() {
  if (!pending || document.querySelector(".cele")) return;
  const p = pending; pending = null;
  celebrate(p);
}

const SVGNS = "http://www.w3.org/2000/svg";
const sv = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
// a rolling number: one column per digit, each a strip 0–9 0–9 that slides to the new digit (through 9 → 0 if needed)
function odometer(from, to) {
  const a = String(from), b = String(to), w = b.length, pad = a.padStart(w, " ");
  const box = el("div", { class: "odo", "aria-label": String(to) });
  const cols = [...b].map((ch, i) => {
    const old = pad[i] === " " ? null : +pad[i], nw = +ch;
    const strip = el("div", { class: "odo-strip" }, Array.from({ length: 20 }, (_, k) => el("span", null, String(k % 10))));
    const col = el("div", { class: "odo-col" + (old == null ? " fresh" : "") }, strip);
    strip.style.transform = "translateY(" + -(old == null ? 0 : old) + "em)";
    box.append(col);
    return { strip, col, target: old == null || nw >= old ? nw : nw + 10, delay: (w - 1 - i) * 110 };
  });
  box.roll = () => cols.forEach(c => setTimeout(() => { c.col.classList.remove("fresh"); c.strip.style.transform = "translateY(" + -c.target + "em)"; }, c.delay));
  box.end = () => cols.forEach(c => { c.col.classList.remove("fresh"); c.strip.style.transition = "none"; c.strip.style.transform = "translateY(" + -c.target + "em)"; });
  return box;
}
const MSG = ["Goed geoefend!", "Lekker bezig.", "Weer een dag erbij.", "Zo bouw je het op."];
function message(p) {
  if (p.to === 1) return ["Je eerste dag!", "Elke reeks begint met één dag."];
  if (MILESTONES.includes(p.to)) return [p.to + " dagen geoefend!", "Een mijlpaal. Knap volgehouden."];
  if (p.back) return ["Welkom terug!", "Je rustdag telt niet tegen je reeks."];
  return [MSG[p.to % MSG.length], "Tot morgen? Een rustdag mag ook."];
}
function chime() {
  try { if (xmasOn()) jingle(); else { ensureAudio(); const t = audio.currentTime + .02; [72, 76, 79, 84].forEach((m, i) => pluck(t + i * .085, m, .22, 1.6)); } } catch (e) {}
  try { navigator.vibrate && navigator.vibrate([18, 50, 28]); } catch (e) {}
}

function celebrate(p) {
  const calm = reduced(), big = MILESTONES.includes(p.to) || p.to === 1;
  const R = 92, C = 2 * Math.PI * R;
  const ring = sv("svg", { viewBox: "0 0 220 220", class: "cele-ring" });
  ring.append(sv("circle", { cx: 110, cy: 110, r: R, class: "cele-track" }));
  const arc = sv("circle", { cx: 110, cy: 110, r: R, class: "cele-arc", "stroke-dasharray": C, "stroke-dashoffset": calm ? 0 : C, transform: "rotate(-90 110 110)" });
  ring.append(arc);
  const odo = odometer(p.from, p.to);
  const unit = el("div", { class: "cele-unit" }, p.to === 1 ? "dag geoefend" : daysInRow(p.to));
  const [title, sub] = message(p);
  const text = el("div", { class: "cele-text" }, el("h2", null, title), el("p", null, sub));
  // this week: practised, rest days (blue), today filling in
  const info = streakInfo(meta.days), monday = addDays(today, -((today.getDay() + 6) % 7));
  const week = el("div", { class: "cele-week" }, ["ma", "di", "wo", "do", "vr", "za", "zo"].map((nm, i) => {
    const k = ymd(addDays(monday, i)), on = (meta.days || []).includes(k) && k !== todayKey;
    return el("span", { class: "cele-day" + (on ? " on" : info.rest.has(k) ? " rest" : "") + (k === todayKey ? " today" : "") + (k > todayKey ? " future" : "") },
      el("i", null, on ? icon("check", 14) : info.rest.has(k) ? icon("moon", 13) : k === todayKey ? icon("check", 14) : null), el("small", null, nm));
  }));
  const go = el("button", { class: "primary cele-go", onclick: () => close() }, "Verder");
  const stage = el("div", { class: "cele-stage" }, ring, el("div", { class: "cele-num" }, odo, unit));
  const ov = el("div", { class: "cele" + (calm ? " calm" : ""), role: "dialog", "aria-label": title }, el("div", { class: "cele-inner" }, stage, text, week, go));
  const close = () => { ov.classList.add("out"); setTimeout(() => ov.remove(), calm ? 0 : 260); };
  ov.addEventListener("click", e => { if (e.target === ov && ov.classList.contains("done")) close(); });
  document.body.append(ov);
  const finish = () => {
    ov.classList.add("hit");
    chime();
    confetti(odo, true);
    if (big) setTimeout(() => confetti(odo, true), 260);
    week.querySelector(".today").classList.add("fill");
    setTimeout(() => ov.classList.add("done"), calm ? 0 : 500);
  };
  if (calm) { odo.end(); week.querySelector(".today").classList.add("fill"); ov.classList.add("hit", "done"); return; }
  requestAnimationFrame(() => {
    ov.classList.add("in");
    setTimeout(() => { arc.style.strokeDashoffset = "0"; }, 120);
    setTimeout(() => odo.roll(), 520);
    setTimeout(finish, 520 + 1050 + (String(p.to).length - 1) * 110);
  });
}

export { celebrate, practised, showPending };
