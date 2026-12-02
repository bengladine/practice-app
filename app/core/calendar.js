import { store, user } from "./store.js";

// ================= Google Calendar: lessons (teacher) =================
// Like the old Drumhof teacher page: "Agenda verbinden" asks Google (the same sign-in, with the calendar scope) for a
// key to your primary calendar for ~1 hour; the page then reads and writes events directly (no server). Needs the
// Google Calendar API switched on in the Google Cloud project of the Firebase project (practice-app-503d7).
// A lesson = an event whose title has a student's name and "drum", 🥁, "les" or "lesson" ("Casper drum", "Bram 🥁").
const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Brussels";
let token = null;   // { token, exp }
try { token = JSON.parse(sessionStorage.getItem("pa-cal-token") || "null"); } catch (e) {}
let events = null, from = null, to = null, error = "";
const connected = () => !!token && token.exp > Date.now();
const wasConnected = () => { try { return !!localStorage.getItem("pa-cal"); } catch (e) { return false; } };

async function connect() {
  const { A, auth } = store;
  const p = new A.GoogleAuthProvider();
  p.addScope(SCOPE);
  if (user && user.email) p.setCustomParameters({ login_hint: user.email });
  const res = await A.reauthenticateWithPopup(auth.currentUser, p);
  const cred = A.GoogleAuthProvider.credentialFromResult(res);
  if (!cred || !cred.accessToken) throw new Error("geen toegang gekregen");
  token = { token: cred.accessToken, exp: Date.now() + 55 * 60000 };
  try { sessionStorage.setItem("pa-cal-token", JSON.stringify(token)); localStorage.setItem("pa-cal", "1"); } catch (e) {}
  events = null; error = "";
}
async function call(url, opts = {}) {
  const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: "Bearer " + token.token, "Content-Type": "application/json" }, opts.headers) }));
  if (r.status === 401) { token = null; try { sessionStorage.removeItem("pa-cal-token"); } catch (e) {} throw new Error("expired"); }
  if (!r.ok) { let m = String(r.status); try { const j = await r.json(); m = (j.error && j.error.message) || m; } catch (e) {} throw new Error(m); }
  return r.status === 204 ? null : r.json();
}
const mondayOf = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const norm = x => (x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
// which student an event is for (longest name first, so "Marie-Lou" wins over "Marie")
function matchStudent(title, students) {
  const n = norm(title);
  if (!/drum|🥁|\bles\b|lesson/.test(n)) return null;
  const words = n.split(/[^a-z0-9]+/).filter(Boolean);
  const cands = students.slice().sort((a, b) => (b.name || "").length - (a.name || "").length);
  for (const s of cands) {
    const nm = norm(s.name).split(/[^a-z0-9]+/).filter(Boolean);
    if (nm.length && nm.every(w => words.includes(w))) return s.id;
  }
  return null;
}
// 8 weeks back (for "since the last lesson") to 10 weeks ahead, further when you browse weeks
async function load(students, weekOffset = 0) {
  if (!connected()) return;
  const wk = mondayOf(new Date()), f = addD(wk, Math.min(-56, weekOffset * 7)), t = addD(wk, Math.max(70, weekOffset * 7 + 7));
  if (events && from <= f && to >= t) { events.forEach(e => { e.sid = matchStudent(e.title, students); }); return; }
  try {
    let items = [], page = "";
    do {
      const q = new URLSearchParams({ timeMin: f.toISOString(), timeMax: t.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250" });
      if (page) q.set("pageToken", page);
      const j = await call(API + "?" + q);
      items = items.concat(j.items || []); page = j.nextPageToken || "";
    } while (page);
    events = items.filter(e => e.start && e.start.dateTime && e.status !== "cancelled").map(e => ({
      id: e.id, title: e.summary || "", start: new Date(e.start.dateTime), end: new Date(e.end.dateTime), link: e.htmlLink, sid: matchStudent(e.summary, students) }));
    from = f; to = t; error = "";
  } catch (e) { error = e.message === "expired" ? "" : "Agenda lezen lukte niet: " + e.message; }
}
const lessons = () => (events || []).filter(e => e.sid || /drum|🥁/i.test(e.title));
const nextLesson = sid => (events || []).find(e => e.sid === sid && e.end.getTime() > Date.now()) || null;
const lastLesson = sid => { const past = (events || []).filter(e => e.sid === sid && e.start.getTime() < Date.now()); return past[past.length - 1] || null; };
async function remove(e) {
  await call(API + "/" + encodeURIComponent(e.id), { method: "DELETE" }).catch(err => { if (!/410|deleted/i.test(err.message)) throw err; });
  events = events.filter(x => x.id !== e.id);
}
// a lesson in your calendar, once or weekly × repeat
async function plan(title, start, minutes, repeat) {
  const end = new Date(start.getTime() + minutes * 60000), pad = n => String(n).padStart(2, "0");
  const local = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":00";
  const body = { summary: title, start: { dateTime: local(start), timeZone: TZ }, end: { dateTime: local(end), timeZone: TZ } };
  if (repeat > 1) body.recurrence = ["RRULE:FREQ=WEEKLY;COUNT=" + repeat];
  await call(API, { method: "POST", body: JSON.stringify(body) });
  events = null;
}
const calError = () => error;

export { addD, calError, connect, connected, lastLesson, lessons, load, mondayOf, nextLesson, plan, remove, wasConnected };
