import { VAPID_PUBLIC } from "../push-config.js";
import { DEMO, el, put, toast } from "./dom.js";
import { lang } from "./i18n.js";
import { isIOS, standalone } from "./install.js";
import { OWNER, store, user } from "./store.js";
import { mine, teacherOk } from "./homework.js";

// ================= notifications =================
// Push notifications on this phone/browser, per kind: a daily practice reminder ("Practised yet today?") at a time you
// choose, only on days without a tick; messages (teacher ↔ student); new homework (students); new and reported items
// in the library (owner only). Each phone/browser is one doc in your own folder:
// gitaar/<uid>/devices/<id> {endpoint, keys, hour, minute, msgs, hw, lib, tz, lang, url} (the existing rules allow it).
// push/send.mjs, a GitHub Action started every 15 minutes, sends them. See push/README.md.
// hour -1 = no daily reminder. msgs / hw missing = on, lib missing = off (devices saved before these switches existed
// keep what they got, minus the library, which is now off unless you turn it on).
const KEY = "pa-remind";   // this device's choice: "" = off, else JSON {daily: "HH:MM" | "", msgs, hw, lib}
                           // (older values: "msg" = only messages and homework, "HH:MM" = those + the daily reminder)
const DEFAULTS = { daily: "18:00", msgs: true, hw: true, lib: false };   // what turning notifications on gives you
const hasMessages = () => teacherOk || mine.length > 0;
const hasHomework = () => mine.length > 0;
const isOwner = () => !!user && (user.email || "").toLowerCase() === OWNER;
const supported = () => !!(VAPID_PUBLIC && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
// the old one-string values read as the switches they meant
function parse(v) {
  if (!v) return null;
  if (v === "msg") return { daily: "", msgs: true, hw: true, lib: false };
  if (/^\d/.test(v)) return { daily: v, msgs: true, hw: true, lib: false };
  try { const o = JSON.parse(v); return o && typeof o === "object" ? Object.assign({ daily: "", msgs: true, hw: true, lib: false }, o) : null; } catch (e) { return null; }
}
const getLocal = () => { try { return parse(localStorage.getItem(KEY) || ""); } catch (e) { return null; } };
const setLocal = o => { try { localStorage.setItem(KEY, o ? JSON.stringify(o) : ""); } catch (e) {} };
// the switches this account sees; everything it can't see counts as off for "is anything still on?"
const visible = o => ({ daily: o.daily, msgs: hasMessages() && o.msgs, hw: hasHomework() && o.hw, lib: isOwner() && o.lib });
const anyOn = o => { const v = visible(o); return !!(v.daily || v.msgs || v.hw || v.lib); };
const keyBytes = b64 => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - b64.length % 4) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
// stable doc id per subscription (turning it on again overwrites the same doc)
async function deviceId(sub) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint));
  return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}
async function subscription(create) {
  const reg = await navigator.serviceWorker.ready;     // sw.js, registered in install.js
  const sub = await reg.pushManager.getSubscription();
  if (sub || !create) return sub;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) });
}
const deviceRef = async sub => store.F.doc(store.db, ...store.base, "devices", await deviceId(sub));
// fresh = a new choice: replaces the doc (so a changed time can remind again today);
// otherwise merge, keeping lastSent (written by send.mjs)
async function saveDevice(sub, o, fresh, test) {
  const [hour, minute] = o.daily ? o.daily.split(":").map(Number) : [-1, 0];
  const j = sub.toJSON();
  await store.F.setDoc(await deviceRef(sub), {
    endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, hour, minute,
    msgs: !!o.msgs, hw: !!o.hw, lib: !!o.lib,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Brussels", lang: lang(),
    url: location.origin + location.pathname, updated: Date.now(),
    // just turned on: push/send.mjs sends one "🔔 Meldingen werken" on its next run, and clears this
    ...(test ? { test: true } : {})
  }, fresh ? {} : { merge: true });
}

// Once per page load: make sure this phone is still on the list (a browser can renew or drop its subscription;
// the server removes ones that stopped working). Without this, the app would say "on" while nothing arrives.
// It also writes the switches out in full, so a device saved before they existed gets msgs/hw on and lib off.
let checked = false;
async function refresh() {
  const o = getLocal();
  if (checked || !o || DEMO || !user || store.legacy || !supported()) return;
  checked = true;
  // never trust the saved "on" alone: notifications turned off for the app, or the subscription can't be renewed →
  // say so and show them as off (turning them on again asks again)
  const lost = msg => { setLocal(null); toast(msg, 6000); document.querySelectorAll(".remind-row").forEach(r => r.replaceWith(reminderSettings())); };
  if (Notification.permission !== "granted") return lost("Meldingen staan uit voor deze app. Zet ze aan in de instellingen van je browser of gsm, en daarna hier opnieuw.");
  try { await saveDevice(await subscription(true), o, false, false); setLocal(o); }
  catch (e) { console.warn("reminder:", e); lost("Je meldingen werken niet meer op dit toestel. Zet ze hier opnieuw aan."); }
}

// o = the new switches, or null = everything off (the subscription goes). The last switch turned off does the same:
// nothing is left on, so there is nothing to keep this phone on the list for.
async function apply(o, row, msg) {
  checked = true;   // the new row needn't check again
  row.querySelectorAll("select, input").forEach(c => { c.disabled = true; });
  const was = getLocal();
  try {
    if (!o || !anyOn(o)) {
      const sub = await subscription(false);
      if (sub) { await store.F.deleteDoc(await deviceRef(sub)).catch(() => {}); await sub.unsubscribe(); }
      setLocal(null);
      toast("Meldingen uitgezet");
    } else {
      if (await Notification.requestPermission() !== "granted") throw new Error("denied");
      // a new time replaces the doc (so it can remind again today); a switch only merges
      await saveDevice(await subscription(true), o, !was || was.daily !== o.daily, !was);
      setLocal(o);
      if (msg) toast(msg, 4000);
    }
  } catch (e) {
    console.warn("reminder:", e);
    toast(e.message === "denied" ? "Meldingen staan uit voor deze app. Zet ze aan in de instellingen van je browser of gsm."
      : "Lukte niet. Probeer later opnieuw.", 5000);
  }
  row.replaceWith(reminderSettings());
}

// ⚙︎ Instellingen › Meldingen. One switch for notifications on this device; once on, a switch per kind (practice
// reminder with its time, messages, new homework, the library), each only for who can get it. Saved at once.
const unavailable = () => DEMO || !user || store.legacy || !supported();
function reminderSummary() {
  if (unavailable()) return "Niet beschikbaar";
  const o = getLocal();
  if (!o) return "Uit";
  const v = visible(o);
  return v.daily ? "Aan, " + v.daily : "Aan";
}
function switchRow(label, on, onchange, disabled) {
  const box = el("input", { type: "checkbox", role: "switch", class: "mtr-sw", checked: on || null, disabled: disabled || null });
  box.addEventListener("change", () => onchange(box.checked));
  return el("label", { class: "set-row switch-row" + (disabled ? " off" : "") }, el("span", { class: "grow" }, label), box);
}
function reminderSettings() {
  const box = el("div", { class: "set-list remind-row" });
  if (unavailable()) {
    box.append(el("p", { class: "hint set-note" }, DEMO || !user ? "Meldingen werken met een account. Log in om ze aan te zetten."
      : isIOS && !standalone() ? "🔔 Meldingen op je iPhone? Zet de app eerst op je beginscherm (📲 App) en open hem van daaruit."
      : "Meldingen werken niet in deze browser."));
    return box;
  }
  refresh();
  const o = getLocal();
  const master = switchRow("Meldingen op dit toestel", !!o, on => apply(on ? Object.assign({}, DEFAULTS) : null, box,
    on ? "🔔 Meldingen aan. Kies hieronder welke je wilt." : ""));
  if (!o) {
    put(box, master, el("p", { class: "hint set-note" }, "Je kiest daarna zelf welke meldingen je krijgt."));
    return box;
  }
  const set = (k, v, msg) => apply(Object.assign({}, o, { [k]: v }), box, msg);
  const time = el("input", { type: "time", value: o.daily || DEFAULTS.daily, "aria-label": "Uur van je herinnering" });
  time.addEventListener("change", () => { if (time.value) set("daily", time.value, "🔔 Elke dag om " + time.value + ", op dagen dat je nog niet geoefend hebt"); });
  put(box, master,
    switchRow("Herinnering om te oefenen", !!o.daily, on => set("daily", on ? (time.value || DEFAULTS.daily) : "")),
    o.daily ? el("label", { class: "set-row" }, el("span", { class: "grow" }, "Om"), time) : null,
    o.daily ? el("p", { class: "hint set-note" }, "Alleen op dagen zonder vinkje.") : null,
    hasMessages() ? switchRow("Berichten", !!o.msgs, on => set("msgs", on)) : null,
    hasHomework() ? switchRow("Nieuw huiswerk", !!o.hw, on => set("hw", on)) : null,
    isOwner() ? switchRow("Nieuw in de bibliotheek", !!o.lib, on => set("lib", on)) : null,
    isOwner() ? el("p", { class: "hint set-note" }, "Nieuwe en gemelde items in de bibliotheek.") : null);
  return box;
}

export { reminderSettings, reminderSummary };
