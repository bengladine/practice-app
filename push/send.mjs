// Sends the daily practice reminders. Started every ~15 minutes (.github/workflows/push.yml, see README.md).
// Needs two repository secrets:
//   FIREBASE_SERVICE_ACCOUNT  JSON key of a service account of the Firebase project (the same one the agent uses)
//   VAPID_PRIVATE             private half of the web-push key (public half: app/push-config.js)
//
// Every phone/browser that turned the reminder on is a doc gitaar/<uid>/devices/<id> {endpoint, keys, hour, minute,
// tz, lang, url} (app/core/remind.js). From hour:minute (up to 3 hours later), once a day, it gets
// "Practised yet today?" if that day isn't ticked yet in gitaar/<uid>.days. lastSent on the doc prevents a second one.
// Subscriptions that no longer exist (404/410) are removed.
import fs from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import webpush from "web-push";

const DEFAULT_TZ = "Europe/Brussels";
const DEFAULT_URL = "https://bengladine.github.io/practice-app/app/";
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
const all = (await db.collectionGroup("devices").get()).docs
  .filter(d => d.ref.parent.parent && d.ref.parent.parent.parent.id === "gitaar");
const byUser = new Map();
for (const d of all) {
  const uid = d.ref.parent.parent.id;
  if (!byUser.has(uid)) byUser.set(uid, []);
  byUser.get(uid).push(d);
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
      try {
        // urgency high: otherwise a sleeping phone holds the notification until the app is opened
        await webpush.sendNotification({ endpoint: v.endpoint, keys: v.keys },
          JSON.stringify({ title: t.title, body: t.body(streak), url: v.url || DEFAULT_URL, tag: "practice" }),
          { TTL: 6 * 3600, urgency: "high" });
        sent++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { await d.ref.delete(); removed++; continue; }
        failed++;
        console.warn("push failed:", new URL(v.endpoint).host, e.statusCode, e.body || e.message);
      }
    }
    await d.ref.update({ lastSent: l.date }).catch(() => {});
  }
}
console.log(`Done: ${all.length} devices, ${sent} sent, ${failed} failed, ${removed} dead subscriptions removed.`);
