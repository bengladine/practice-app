import { VAPID_PUBLIC } from "../push-config.js";
import { DEMO, el, toast } from "./dom.js";
import { lang } from "./i18n.js";
import { isIOS, standalone } from "./install.js";
import { store, user } from "./store.js";
import { mine, teacherOk } from "./homework.js";

// ================= practice reminder =================
// A daily push notification ("Practised yet today?") at a time you choose, only on days without a tick.
// Each phone/browser is one doc in your own folder: gitaar/<uid>/devices/<id> {endpoint, keys, hour, minute, tz, lang, url}
// (the existing rules already allow it). push/send.mjs, a GitHub Action started every 15 minutes, sends them.
// See push/README.md.
const KEY = "pa-remind";            // this device's choice: "" = off, "msg" = only messages, "HH:MM" = messages + daily reminder
// Messages (new homework, questions, replies: push/send.mjs) go to every device on the list; hour -1 = no daily reminder.
const hasMessages = () => teacherOk || mine.length > 0;
const supported = () => !!(VAPID_PUBLIC && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
const getLocal = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
const setLocal = v => { try { localStorage.setItem(KEY, v); } catch (e) {} };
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
async function saveDevice(sub, hhmm, fresh) {
  const [hour, minute] = hhmm === "msg" ? [-1, 0] : hhmm.split(":").map(Number);
  const j = sub.toJSON();
  await store.F.setDoc(await deviceRef(sub), {
    endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, hour, minute,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Brussels", lang: lang(),
    url: location.origin + location.pathname, updated: Date.now(),
    // just turned on: push/send.mjs sends one "🔔 Meldingen werken" on its next run, and clears this
    ...(fresh ? { test: true } : {})
  }, fresh ? {} : { merge: true });
}

// Once per page load: make sure this phone is still on the list (a browser can renew or drop its subscription;
// the server removes ones that stopped working). Without this, the app would say "on" while nothing arrives.
let checked = false;
async function refresh() {
  const hhmm = getLocal();
  if (checked || !hhmm || DEMO || !user || store.legacy || !supported()) return;
  checked = true;
  // never trust the saved "on" alone: notifications turned off for the app, or the subscription can't be renewed →
  // say so and show the reminder as off (turning it on again asks again)
  const lost = msg => { setLocal(""); toast(msg, 6000); document.querySelectorAll(".remind-row").forEach(r => r.replaceWith(reminderRow())); };
  if (Notification.permission !== "granted") return lost("Meldingen staan uit voor deze app, dus je herinnering ook. Zet ze aan in de instellingen van je browser of gsm, en daarna hier opnieuw.");
  try { await saveDevice(await subscription(true), hhmm, false); }
  catch (e) { console.warn("reminder:", e); lost("Je meldingen werken niet meer op dit toestel. Zet ze hier opnieuw aan."); }
}

async function apply(hhmm, row) {
  checked = true;   // the new row needn't check again
  row.querySelectorAll("select, input").forEach(c => { c.disabled = true; });
  try {
    if (!hhmm) {
      const sub = await subscription(false);
      if (sub) { await store.F.deleteDoc(await deviceRef(sub)).catch(() => {}); await sub.unsubscribe(); }
      setLocal("");
      toast("Herinnering uitgezet");
    } else {
      if (await Notification.requestPermission() !== "granted") throw new Error("denied");
      await saveDevice(await subscription(true), hhmm, true);
      setLocal(hhmm);
      toast(hhmm === "msg" ? "🔔 Je krijgt een melding bij nieuw huiswerk en nieuwe berichten" : "🔔 Elke dag om " + hhmm + ", op dagen dat je nog niet geoefend hebt", 4000);
    }
  } catch (e) {
    console.warn("reminder:", e);
    toast(e.message === "denied" ? "Meldingen staan uit voor deze app. Zet ze aan in de instellingen van je browser of gsm."
      : "Lukte niet. Probeer later opnieuw.", 5000);
  }
  row.replaceWith(reminderRow());
}

// The row under the streak: "🔔 Herinnering: uit / elke dag om [17:00]"
function reminderRow() {
  if (DEMO || !user || store.legacy) return null;
  if (!supported()) return isIOS && !standalone()
    ? el("p", { class: "hint", style: "margin:10px 0 0" }, "🔔 Een dagelijkse herinnering op je iPhone? Zet de app eerst op je beginscherm (📲 App) en open hem van daaruit.")
    : null;
  refresh();
  const cur = getLocal(), msgs = hasMessages(), daily = /^\d/.test(cur);
  // a teacher or student also gets messages: "only messages" or "messages + reminder"
  const mode = el("select", { "aria-label": "Herinnering" },
    el("option", { value: "off" }, msgs ? "🔔 Meldingen: uit" : "🔔 Herinnering: uit"),
    msgs || cur === "msg" ? el("option", { value: "msg" }, "🔔 Alleen berichten en huiswerk") : null,
    el("option", { value: "on" }, msgs ? "🔔 Berichten, huiswerk + herinnering om" : "🔔 Herinnering: elke dag om"));
  mode.value = !cur ? "off" : daily ? "on" : "msg";
  const time = el("input", { type: "time", value: daily ? cur : "18:00", "aria-label": "Uur van je herinnering", style: "width:auto" + (daily ? "" : ";display:none") });
  const row = el("div", { class: "row remind-row", style: "margin-top:10px;align-items:center;gap:8px" }, mode, time,
    daily ? el("span", { class: "hint" }, "Alleen op dagen zonder vinkje.") : null);
  mode.addEventListener("change", () => apply(mode.value === "on" ? (time.value || "18:00") : mode.value === "msg" ? "msg" : "", row));
  time.addEventListener("change", () => { if (mode.value === "on" && time.value) apply(time.value, row); });
  return row;
}

export { reminderRow };
