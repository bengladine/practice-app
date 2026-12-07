import { emojiIcon } from "./icons.js";
const NO_ICON = new Set(["option", "select", "textarea", "input", "pre", "title"]);
const app = document.getElementById("app");
const DEMO = new URLSearchParams(location.search).has("demo");
// ================= helpers =================
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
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
const put = (n, ...kids) => { n.append(...kids.flat().filter(k => k != null && k !== false)); return n; };
const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = new Date(); today.setHours(0, 0, 0, 0);
const todayKey = ymd(today);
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

// share a link or message: the share sheet on phones and tablets, on a computer straight to the clipboard
// (the desktop share dialogs, e.g. on Windows, are more trouble than copying)
async function shareOrCopy({ title, text, url }, copied = "Link gekopieerd", ask = "Kopieer de link:") {
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share(Object.assign({ title }, text ? { text } : { url })); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const s = text || url;
  try { await navigator.clipboard.writeText(s); toast(copied); } catch (e) { prompt(ask, s); }
}

export { DEMO, addDays, app, el, mmss, pad, prefs, put, rid, savePrefs, secs, shareOrCopy, slug, toast, today, todayKey, ymd, ytId };
