// Sends the daily practice reminders. Started every ~15 minutes (.github/workflows/push.yml, see README.md).
// Needs two repository secrets:
//   FIREBASE_SERVICE_ACCOUNT  JSON key of a service account of the Firebase project (the same one the agent uses)
//   VAPID_PRIVATE             private half of the web-push key (public half: app/push-config.js)
//
// Every phone/browser that turned the reminder on is a doc gitaar/<uid>/devices/<id> {endpoint, keys, hour, minute,
// tz, lang, url} (app/core/remind.js). From hour:minute (up to 3 hours later), once a day, it gets
// "Practised yet today?" if that day isn't ticked yet in gitaar/<uid>.days. lastSent on the doc prevents a second one.
// Subscriptions that no longer exist (404/410) are removed.
// A device just turned on (test: true, app/core/remind.js) first gets one "🔔 Notifications work", then the flag is
// cleared: proof that it arrives. The log below only prints counts, never names (it is public).
//
// Per device switches (app/core/remind.js): hour -1 = no daily reminder; msgs / hw false = no messages / homework
// (missing = on: devices saved before the switches existed); lib true = library notifications (missing = off).
//
// Teacher ↔ student (app/core/homework.js), to every device of the other side that has them on:
//   - a new message since the last run (pushState/main.lastMsgCheck): from a student → the teacher ("💬 <name>",
//     opens #/leraar/<sid>); from the teacher → the student ("💬 Je leraar heeft geantwoord", opens the exercise)
//   - new homework (an id not in pushState/main.hwSeen), or exercises added to a homework the student already had
//     (e.g. from Drumsheet) → the student, once the teacher stopped editing it for 10 minutes (they may still be
//     adding exercises). hwSeen: { sid: { hid: [exercise keys] } } (older runs kept only [hid, …]: those homeworks'
//     exercises are then recorded without a notification). A student seen for the first time is only recorded.
//     Not when you are your own teacher (you just wrote it yourself).
//
// The library (app/core/library.js), to the owner's devices (OWNER below) with lib on, so strangers' posts get looked at:
//   - items shared by others since the last run ("📚 New in the library", opens #/bibliotheek)
//   - an item with more reports than at the last run ("🚩 Reported", opens it; hidden once it has 3)
//   The first run only records what is there. pushState/main keeps libCheck and libReports { id: count }.
import { createHash } from "node:crypto";
import fs from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import webpush from "web-push";

const DEFAULT_TZ = "Europe/Brussels";
const DEFAULT_URL = "https://practime.app/";
const WINDOW_MIN = 180;

const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
const vapidPrivate = process.env.VAPID_PRIVATE;
const cfg = fs.readFileSync(new URL("../app/push-config.js", import.meta.url), "utf8");
const vapidPublic = (cfg.match(/VAPID_PUBLIC\s*=\s*"([^"]+)"/) || [])[1];
if (!sa || !vapidPrivate || !vapidPublic) {
  console.log("Push not configured (FIREBASE_SERVICE_ACCOUNT / VAPID_PRIVATE secret missing). Nothing sent.");
  process.exit(0);
}
initializeApp({ credential: cert(JSON.parse(sa)) });
const db = getFirestore();
webpush.setVapidDetails("mailto:noreply@drumhof.com", vapidPublic, vapidPrivate);

// local date (YYYY-MM-DD) and minutes since midnight in a time zone
export function local(tz, d = new Date()) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  } catch (e) { return local(DEFAULT_TZ, d); }
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, mins: +p.hour * 60 + +p.minute };
}
const prevDay = iso => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

const TXT = {
  nl: { title: "🔥 Al geoefend vandaag?",
    body: s => s > 1 ? `Je zit aan ${s} dagen op rij. Hou je reeks vast!` : s === 1 ? "Gisteren geoefend: maak er twee dagen op rij van." : "Even 10 minuutjes? Tik hier om te beginnen." },
  en: { title: "🔥 Practised yet today?",
    body: s => s > 1 ? `You're on a ${s}-day streak. Keep it going!` : s === 1 ? "You practised yesterday: make it two days in a row." : "Just 10 minutes? Tap here to start." }
};

let sent = 0, removed = 0, failed = 0;
const gone = new Set();
// urgency high: otherwise a sleeping phone holds the notification until the app is opened
async function send(d, payload) {
  const v = d.data();
  if (!v.endpoint || gone.has(d.ref.path)) return false;
  try {
    await webpush.sendNotification({ endpoint: v.endpoint, keys: v.keys }, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "high" });
    sent++;
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) { gone.add(d.ref.path); await d.ref.delete(); removed++; return false; }
    failed++;
    console.warn("push failed:", new URL(v.endpoint).host, e.statusCode, e.body || e.message);
    return false;
  }
}
const all = (await db.collectionGroup("devices").get()).docs
  .filter(d => d.ref.parent.parent && d.ref.parent.parent.parent.id === "gitaar");
const byUser = new Map();
for (const d of all) {
  const uid = d.ref.parent.parent.id;
  if (!byUser.has(uid)) byUser.set(uid, []);
  byUser.get(uid).push(d);
}
const TEST = { nl: { title: "🔔 Meldingen werken", body: "Zo ziet een melding van de app eruit." },
  en: { title: "🔔 Notifications work", body: "This is what a notification from the app looks like." } };
let tests = 0;
for (const d of all) {
  if (d.data().test !== true) continue;
  const t = TEST[d.data().lang === "nl" ? "nl" : "en"];
  if (await send(d, { title: t.title, body: t.body, url: d.data().url || DEFAULT_URL, tag: "test" })) tests++;
  if (!gone.has(d.ref.path)) await d.ref.update({ test: false }).catch(() => {});
}
for (const [uid, devs] of byUser) {
  let days = null;   // read only when someone is due
  for (const d of devs) {
    const v = d.data();
    if (!(v.hour >= 0) || !v.endpoint) continue;
    const l = local(v.tz || DEFAULT_TZ);
    const target = v.hour * 60 + (v.minute || 0);
    if (v.lastSent === l.date || l.mins < target || l.mins > target + WINDOW_MIN) continue;
    if (!days) days = new Set(((await db.doc(`gitaar/${uid}`).get()).data() || {}).days || []);
    if (!days.has(l.date)) {
      let streak = 0;
      for (let x = prevDay(l.date); days.has(x); x = prevDay(x)) streak++;
      const t = TXT[v.lang === "nl" ? "nl" : "en"];
      await send(d, { title: t.title, body: t.body(streak), url: v.url || DEFAULT_URL, tag: "practice" });
      if (gone.has(d.ref.path)) continue;
    }
    await d.ref.update({ lastSent: l.date }).catch(() => {});
  }
}
// ---- teacher ↔ student ----
const MSG = {
  nl: { reply: "💬 Je leraar heeft geantwoord", rec: "🎙️ Opname", hw: "📒 Nieuw huiswerk", hwMore: "📒 Nieuwe oefeningen in je huiswerk" },
  en: { reply: "💬 Your teacher replied", rec: "🎙️ Recording", hw: "📒 New homework", hwMore: "📒 New exercises in your homework" }
};
const HW_SETTLE = 10 * 60000, HW_MAX_AGE = 3 * 24 * 3600000;
const now = Date.now();
const stateRef = db.doc("pushState/main");
const state = (await stateRef.get()).data() || {};
const since = state.lastMsgCheck || now - 20 * 60000;
let newest = since, messages = 0, homework = 0;
const hwSeen = state.hwSeen || {};
const devsOf = (uid, kind) => (byUser.get(uid) || []).filter(d => !gone.has(d.ref.path) && wants(d.data(), kind));
// the switches of one device (see the top): msgs and hw on unless switched off, lib only when switched on
const wants = (v, kind) => kind === "lib" ? v.lib === true : v[kind] !== false;
// what makes an exercise "the same" between runs: not its verdict or other marks the teacher adds later
// (hashed short: pushState/main keeps one per exercise of every homework)
const exKey = x => createHash("sha1").update([x.kind || "", x.title || "", x.groove || x.item || x.id || x.url || ""].join("|")).digest("base64url").slice(0, 10);
const appUrl = d => String(d.data().url || DEFAULT_URL).split("#")[0];
const txt = d => MSG[d.data().lang === "nl" ? "nl" : "en"];
for (const st of (await db.collection("students").get()).docs) {
  const e = st.data(), sid = st.id;
  const ms = await db.collection(`students/${sid}/messages`).where("at", ">", since).get();
  for (const m of ms.docs) {
    const v = m.data();
    if (v.at > newest) newest = v.at;
    messages++;
    const what = d => (v.exTitle ? v.exTitle + ": " : "") + (v.text || (v.clip ? txt(d).rec : ""));
    if (v.from === "student" && e.teacher) {
      for (const d of devsOf(e.teacher, "msgs")) await send(d, { title: "💬 " + (e.name || ""), body: what(d), url: appUrl(d) + "#/leraar/" + sid, tag: "msg-" + sid });
    } else if (v.from === "teacher" && e.student) {
      for (const d of devsOf(e.student, "msgs")) await send(d, { title: txt(d).reply, body: what(d),
        url: appUrl(d) + "#/huiswerk/" + sid + "/" + encodeURIComponent(v.hw) + "/" + v.ex, tag: "reply-" + sid });
    }
  }
  if (!e.student) continue;   // nobody joined yet: their homework is seen when they join
  const prev = hwSeen[sid], seen = {}, fresh = [];
  // older state: only the ids, no exercises (those homeworks count as fully seen once)
  const known = prev ? (Array.isArray(prev) ? Object.fromEntries(prev.map(h => [h, null])) : prev) : null;
  for (const h of (await db.collection(`students/${sid}/homework`).get()).docs) {
    const upd = h.get("updated") || 0, exs = h.get("exercises") || [], keys = exs.map(exKey);
    const had = known && h.id in known ? known[h.id] : undefined;   // undefined = new homework, null = exercises unknown
    if (known && had !== null) {
      const old = new Set(had || []), added = exs.filter((x, i) => !old.has(keys[i]));
      if (added.length) {
        // still being edited: keep what was seen before, a later run picks it up
        if (now - upd < HW_SETTLE) { if (had) seen[h.id] = had; continue; }
        if (now - upd < HW_MAX_AGE) fresh.push({ hw: h.data(), added, isNew: had === undefined });
      }
    }
    seen[h.id] = keys;
  }
  hwSeen[sid] = seen;
  if (fresh.length && e.teacher !== e.student) {
    const exs = fresh.flatMap(f => f.added.map(x => x.title).filter(Boolean));
    const body = [fresh.map(f => f.hw.title || f.hw.date).filter(Boolean).join(", "), exs.join(", ")].filter(Boolean).join(": ").slice(0, 180);
    const onlyAdded = fresh.every(f => !f.isNew);
    for (const d of devsOf(e.student, "hw")) await send(d, { title: onlyAdded ? txt(d).hwMore : txt(d).hw, body, url: appUrl(d) + "#/", tag: "homework-" + sid });
    homework++;
  }
}

// ---- the library → the owner ----
const OWNER = "drumhof.gent@gmail.com";
const LIB = {
  nl: { fresh: n => n === 1 ? "📚 Nieuw in de bibliotheek" : `📚 ${n} nieuw in de bibliotheek`, report: "🚩 Gemeld in de bibliotheek", hidden: " (nu verborgen)" },
  en: { fresh: n => n === 1 ? "📚 New in the library" : `📚 ${n} new in the library`, report: "🚩 Reported in the library", hidden: " (now hidden)" }
};
const libTxt = d => LIB[d.data().lang === "nl" ? "nl" : "en"];
let libNew = 0, libReported = 0;
const libReports = {};
let ownerUid = null;
try { ownerUid = (await getAuth().getUserByEmail(OWNER)).uid; } catch (e) { console.warn("library: owner account not found"); }
const libSince = state.libCheck || null, libUntil = Date.now();   // shares up to libUntil are this run's
for (const d of (await db.collection("library").where("reports", ">", 0).get()).docs) libReports[d.id] = d.get("reports");
if (ownerUid && libSince) {
  const fresh = (await db.collection("library").where("created", ">", libSince).get()).docs
    .filter(d => d.get("uid") !== ownerUid && d.get("created") <= libUntil);
  libNew = fresh.length;
  if (fresh.length) {
    const body = fresh.map(d => d.get("title")).filter(Boolean).join(", ").slice(0, 180);
    for (const d of devsOf(ownerUid, "lib")) await send(d, { title: libTxt(d).fresh(fresh.length), body, url: appUrl(d) + "#/bibliotheek", tag: "library-new" });
  }
  const before = state.libReports || {};
  for (const [id, n] of Object.entries(libReports)) {
    if (n <= (before[id] || 0)) continue;
    libReported++;
    const it = (await db.doc(`library/${id}`).get()).data() || {};
    for (const d of devsOf(ownerUid, "lib")) await send(d, { title: libTxt(d).report, body: (it.title || id) + (it.hidden ? libTxt(d).hidden : ""),
      url: appUrl(d) + "#/bibliotheek/" + encodeURIComponent(id), tag: "library-report-" + id });
  }
}

await stateRef.set({ lastMsgCheck: newest, lastRun: new Date(now).toISOString(), hwSeen, libCheck: libUntil, libReports });

// what the devices have switched on (counts only: the log is public)
const on = k => all.filter(d => !gone.has(d.ref.path) && (k === "daily" ? d.data().hour >= 0 : wants(d.data(), k))).length;
console.log(`Devices on: ${on("daily")} daily reminder, ${on("msgs")} messages, ${on("hw")} homework, ${on("lib")} library.`);
console.log(`Done: ${all.length} devices, ${messages} new messages, ${homework} homework notices, ${tests} test notifications, ${libNew} new in the library, ${libReported} reported, ${sent} sent, ${failed} failed, ${removed} dead subscriptions removed.`);
