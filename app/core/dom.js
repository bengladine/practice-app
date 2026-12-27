import { emojiIcon } from "./icons.js";
const NO_ICON = new Set(["option", "select", "textarea", "input", "pre", "title"]);
const app = document.getElementById("app");
// ?demo: a look around. LOCAL ("Probeer zonder account" on the start screen): the same app without an account,
// everything in this browser (core/local.js). Both use the demo store.
// A student or teacher link, or ?rol=leraar (signing up as a teacher), only works with an account: opening one ends "without account" (what you made stays in
// this browser, and is offered to move into the account after signing in).
const LOCAL = (() => { try {
  if (/[?&](leerling|teacher|rol)=/.test(location.search)) localStorage.removeItem("pa-local");
  // just started without an account (startLocal in core/local.js): also said in the address, because a browser that forgets
  // localStorage at each load (Google's) would otherwise open the page again and again. Taken out of the address at once
  if (/[?&]gast\b/.test(location.search)) {
    history.replaceState(history.state, "", location.pathname + location.hash);
    localStorage.setItem("pa-local", "1");
    return true;
  }
  return localStorage.getItem("pa-local") === "1";
} catch (e) { return false; } })();
const DEMO = new URLSearchParams(location.search).has("demo") || LOCAL;
// ================= helpers =================
// A button whose action is still busy (it returned a promise: saving, sending, loading) ignores further presses, and
// after a moment shows a spinner (.busy in app.css). So "Toevoegen" pressed five times adds one student, not five.
function guarded(n, fn) {
  return function (ev) {
    if (n.__busy) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
    const r = fn.call(this, ev);
    if (!r || typeof r.then !== "function") return r;
    n.__busy = true;
    const t = setTimeout(() => { n.classList.add("busy"); n.setAttribute("aria-busy", "true"); }, 250);
    const done = () => { clearTimeout(t); n.__busy = false; n.classList.remove("busy"); n.removeAttribute("aria-busy"); };
    r.then(done, done);
    return r;
  };
}
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "onclick" && tag === "button") n.addEventListener("click", guarded(n, v));
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "value") n.value = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  const list = kids.flat();
  // "✏️ Bewerken" on a button, link, heading…: the emoji becomes a line icon (core/icons.js)
  if (typeof list[0] === "string" && !NO_ICON.has(tag) && !(attrs && attrs["data-notr"] != null && attrs["data-notr"] !== false)) {
    const swap = emojiIcon(list[0]);
    if (swap) list.splice(0, 1, ...swap);
  }
  for (const c of list) if (c != null && c !== false) n.append(c);
  return n;
}
// append that skips null/false (native append would print "null")
const put = (n, ...kids) => { n.append(...kids.flat(Infinity).filter(k => k != null && k !== false)); return n; };
const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// today (midnight) and its "YYYY-MM-DD". Live: a phone keeps the app open for days, so these move on to the new
// date when it changes (checked every minute and when the app comes back to the front). Before, they stayed on
// the day the app was opened, and practising the next morning ticked yesterday (and the reminder still came).
let today, todayKey;
function setToday() {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  if (ymd(t) === todayKey) return;
  today = t; todayKey = ymd(t);
}
setToday();
setInterval(setToday, 60000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setToday(); });
const slug = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "stuk";
const secs = t => String(t || "").split(":").reduce((a, b) => a * 60 + (+b || 0), 0);
const mmss = s => Math.floor(s / 60) + ":" + pad(s % 60);
const rid = () => Math.random().toString(36).slice(2, 8);
function toast(msg, ms) {
  const t = el("div", { class: "toast" }, msg);
  document.body.append(t); setTimeout(() => t.remove(), ms || 2200);
  return t;
}
function ytId(url) {
  const m = String(url || "").match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}
const prefs = (() => { try { return JSON.parse(localStorage.getItem("gitaar-prefs")) || {}; } catch (e) { return {}; } })();
const savePrefs = () => { try { localStorage.setItem("gitaar-prefs", JSON.stringify(prefs)); } catch (e) {} };

export { LOCAL, DEMO, addDays, app, el, mmss, pad, prefs, put, rid, savePrefs, secs, slug, toast, today, todayKey, ymd, ytId };
