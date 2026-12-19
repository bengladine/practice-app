import { store, user } from "./store.js";
import { meta } from "./state.js";
import { googleClientId } from "../firebase-config.js";

// ================= the agenda: lessons (teacher) =================
// Your lessons live in the app, in your own folder (gitaar/<uid>/agenda/<id>, covered by the existing rules):
//   {sid, title, start (ms), minutes, created, updated, gid, dirty, deleted}
// sid = the student (or null for another appointment), gid = the Google Calendar event once it's there.
// Google Calendar is optional: turn on syncing (meta.agendaGoogle = {email, since}) and every lesson you add, move or
// delete goes to the primary calendar of the Google account you chose, which can be another account than the one
// you sign in to Practime with (e.g. a school account). Google gives the page a key for about an hour (no server);
// while there's no key, changes wait (dirty / deleted / no gid yet) and go the next time it's there: the app asks
// for a new key itself when you save something, or you tap "Synchroniseren".
// Reading back: lessons in your Google Calendar that the app didn't make show up too (marked "Google"), and a lesson
// the app made that you moved or deleted in Google is moved or deleted in the app.
// Connecting: with googleClientId (firebase-config.js) Google's own sign-in window (any Google account); without it,
// the Practime sign-in again with the calendar scope (only works when you signed in to Practime with Google).
// Both need the Google Calendar API switched on in the Google Cloud project practice-app-503d7.
const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const CAL = "https://www.googleapis.com/calendar/v3/calendars/primary";
const API = CAL + "/events";
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Brussels";
let token = null;   // { token, exp, email }
try { token = JSON.parse(sessionStorage.getItem("pa-cal-token") || "null"); } catch (e) {}
let lessonsList = null;   // the app's own lessons (deleted ones waiting for Google included)
let gEvents = null, from = null, to = null, error = "";
const connected = () => !!token && token.exp > Date.now();
const syncOn = () => !!(meta && meta.agendaGoogle);
const syncEmail = () => (meta && meta.agendaGoogle && meta.agendaGoogle.email) || "";

// ---- Firestore ----
const F = () => store.F;
const col = () => F().collection(store.db, ...(store.base || ["gitaar", user.uid]), "agenda");
const ref = id => F().doc(col(), id);
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
async function loadOwn() {
  if (lessonsList) return;
  const q = await F().getDocs(col());
  lessonsList = q.docs.map(d => Object.assign({ id: d.id }, d.data()));
}
async function put(l) {
  const { id, ...data } = l;
  await F().setDoc(ref(id), clean(data));
}
async function drop(l) {
  await F().deleteDoc(ref(l.id));
  lessonsList = lessonsList.filter(x => x.id !== l.id);
}

// ---- Google: a key ----
let gisReady = null;
function loadGis() {
  if (!googleClientId) return Promise.resolve(false);
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve(true);
  return gisReady || (gisReady = new Promise(res => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = () => res(true); s.onerror = () => { gisReady = null; res(false); };
    document.head.append(s);
  }));
}
// call it when the screen opens: the sign-in window must open right on the tap, or the browser blocks it
const prepare = () => { loadGis(); };
function gisToken(pick) {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: googleClientId, scope: SCOPE,
      hint: pick ? undefined : syncEmail() || undefined,
      prompt: pick ? "select_account" : "",
      callback: r => r.error ? reject(new Error(r.error_description || r.error)) : resolve(r),
      error_callback: e => reject(new Error(e && e.type === "popup_closed" ? "closed" : (e && (e.message || e.type)) || "popup"))
    });
    client.requestAccessToken();
  });
}
async function firebaseToken() {
  const { A, auth } = store;
  const u = auth.currentUser;
  if (!u.providerData.some(p => p.providerId === "google.com")) throw new Error("no-google");
  const p = new A.GoogleAuthProvider();
  p.addScope(SCOPE);
  p.setCustomParameters({ login_hint: u.email || "" });
  const res = await A.reauthenticateWithPopup(u, p);
  const cred = A.GoogleAuthProvider.credentialFromResult(res);
  if (!cred || !cred.accessToken) throw new Error("geen toegang gekregen");
  return { access_token: cred.accessToken, expires_in: 3300 };
}
// pick = choose the account (turning syncing on); otherwise a new key for the account you chose before
async function getToken(pick) {
  const r = googleClientId && await loadGis() ? await gisToken(pick) : await firebaseToken();
  token = { token: r.access_token, exp: Date.now() + Math.min(3300, +r.expires_in || 3300) * 1000 - 60000 };
  // which account it is: the primary calendar's id is its e-mail address
  try { token.email = (await call(CAL)).id || ""; } catch (e) { token.email = ""; }
  try { sessionStorage.setItem("pa-cal-token", JSON.stringify(token)); } catch (e) {}
  gEvents = null; error = "";
}
async function call(url, opts = {}) {
  const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: "Bearer " + token.token, "Content-Type": "application/json" }, opts.headers) }));
  if (r.status === 401) { token = null; try { sessionStorage.removeItem("pa-cal-token"); } catch (e) {} throw new Error("expired"); }
  if (!r.ok) { let m = String(r.status); try { const j = await r.json(); m = (j.error && j.error.message) || m; } catch (e) {} const err = new Error(m); err.status = r.status; throw err; }
  return r.status === 204 ? null : r.json();
}

// ---- turning syncing on and off ----
// on: choose the Google account, then everything from today on goes there
async function syncStart() {
  await getToken(true);
  const g = { email: token.email || (user && user.email) || "", since: Date.now() };
  meta.agendaGoogle = g;
  await store.saveMeta({ agendaGoogle: g });
  return flush();
}
// off: what is in Google stays there; the app stops writing to it. Next time it starts afresh (no links to old events).
async function syncStop() {
  meta.agendaGoogle = null;
  await store.saveMeta({ agendaGoogle: null });
  token = null; gEvents = null;
  try { sessionStorage.removeItem("pa-cal-token"); } catch (e) {}
  for (const l of lessonsList || []) {
    if (l.deleted) { await drop(l); continue; }
    if (l.gid || l.dirty) { delete l.gid; delete l.dirty; await F().updateDoc(ref(l.id), { gid: F().deleteField(), dirty: F().deleteField() }); }
  }
}
// a new key when it's needed (on a tap: save, delete, "Synchroniseren"); false when you closed the window or it failed
async function ensureKey() {
  if (!syncOn()) return false;
  if (connected()) return true;
  try { await getToken(false); return true; } catch (e) { return false; }
}

// ---- pushing to Google ----
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const waiting = l => l.deleted ? !!l.gid : l.gid ? !!l.dirty : l.start >= startOfToday();
const pending = () => syncOn() ? (lessonsList || []).filter(waiting).length : 0;
const pad = n => String(n).padStart(2, "0");
const local = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":00";
const body = l => ({ summary: l.title, start: { dateTime: local(new Date(l.start)), timeZone: TZ },
  end: { dateTime: local(new Date(l.start + l.minutes * 60000)), timeZone: TZ }, extendedProperties: { private: { practime: l.id } } });
async function pushOne(l) {
  if (l.deleted) {
    await call(API + "/" + encodeURIComponent(l.gid), { method: "DELETE" }).catch(err => { if (err.status !== 404 && err.status !== 410) throw err; });
    return drop(l);
  }
  let ev = null;
  if (l.gid) ev = await call(API + "/" + encodeURIComponent(l.gid), { method: "PATCH", body: JSON.stringify(body(l)) })
    .catch(err => { if (err.status === 404 || err.status === 410) return null; throw err; });
  if (!ev) ev = await call(API, { method: "POST", body: JSON.stringify(body(l)) });
  l.gid = ev.id; delete l.dirty;
  await F().updateDoc(ref(l.id), { gid: ev.id, dirty: F().deleteField() });
  if (gEvents) gEvents = gEvents.filter(e => e.id !== ev.id);
}
// everything that waits; returns how many are still waiting (0 = all in Google)
async function flush() {
  if (!syncOn() || !connected()) return pending();
  for (const l of (lessonsList || []).filter(waiting)) {
    try { await pushOne(l); }
    catch (err) { if (err.message === "expired") break; error = "Naar Google Agenda sturen lukte niet: " + err.message; break; }
  }
  return pending();
}
// after a change: to Google right away when there's a key. The screens ask for a key (ensureKey) on the tap itself,
// before saving: asked later, the browser would block Google's window.
const afterChange = () => syncOn() ? flush() : Promise.resolve(0);

// ---- reading ----
const mondayOf = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const norm = x => (x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
// which student a Google event is for (longest name first, so "Marie-Lou" wins over "Marie"); a lesson = the title
// has a student's name and "drum", 🥁, "les" or "lesson" ("Casper drum", "Bram 🥁")
function matchStudent(title, students) {
  const n = norm(title);
  if (!/drum|🥁|\bles\b|lesson|🎵/.test(n)) return null;
  const words = n.split(/[^a-z0-9]+/).filter(Boolean);
  const cands = students.slice().sort((a, b) => (b.name || "").length - (a.name || "").length);
  for (const s of cands) {
    const nm = norm(s.name).split(/[^a-z0-9]+/).filter(Boolean);
    if (nm.length && nm.every(w => words.includes(w))) return s.id;
  }
  return null;
}
// the app's lessons always; with a Google key also Google's, 8 weeks back to 10 weeks ahead (further when you browse)
async function load(students, weekOffset = 0) {
  try { await loadOwn(); } catch (e) { lessonsList = lessonsList || []; error = "Agenda laden lukte niet: " + (e.code || e.message); }
  if (!syncOn() || !connected()) return;
  await flush();
  const wk = mondayOf(new Date()), f = addD(wk, Math.min(-56, weekOffset * 7)), t = addD(wk, Math.max(70, weekOffset * 7 + 7));
  if (gEvents && from <= f && to >= t) { gEvents.forEach(e => { e.sid = matchStudent(e.title, students); }); return; }
  try {
    let items = [], page = "";
    do {
      const q = new URLSearchParams({ timeMin: f.toISOString(), timeMax: t.toISOString(), singleEvents: "true", showDeleted: "true", maxResults: "250" });
      if (page) q.set("pageToken", page);
      const j = await call(API + "?" + q);
      items = items.concat(j.items || []); page = j.nextPageToken || "";
    } while (page);
    await takeBack(items);
    const mine = new Set((lessonsList || []).map(l => l.gid).filter(Boolean));
    gEvents = items.filter(e => e.start && e.start.dateTime && e.status !== "cancelled" && !mine.has(e.id)
        && !(e.extendedProperties && e.extendedProperties.private && e.extendedProperties.private.practime)).map(e => ({
      id: e.id, google: true, title: e.summary || "", start: new Date(e.start.dateTime), end: new Date(e.end.dateTime), link: e.htmlLink, sid: matchStudent(e.summary, students) }));
    from = f; to = t; error = "";
  } catch (e) { error = e.message === "expired" ? "" : "Google Agenda lezen lukte niet: " + e.message; }
}
// a lesson of the app that you moved or deleted in Google Calendar: the same in the app (unless the app's change waits)
async function takeBack(items) {
  const byG = new Map(items.map(e => [e.id, e]));
  for (const l of (lessonsList || []).slice()) {
    const e = l.gid && byG.get(l.gid);
    if (!e || l.dirty || l.deleted) continue;
    if (e.status === "cancelled") { await drop(l); continue; }
    if (!e.start || !e.start.dateTime) continue;
    const s = Date.parse(e.start.dateTime), m = Math.round((Date.parse(e.end.dateTime) - s) / 60000);
    if (s !== l.start || m !== l.minutes || (e.summary || "") !== l.title) {
      Object.assign(l, { start: s, minutes: m, title: e.summary || l.title, updated: Date.now() });
      await F().updateDoc(ref(l.id), { start: s, minutes: m, title: l.title, updated: l.updated });
    }
  }
}
// what the screens show: {id, title, start, end, sid, own (the app's lesson) or google, link}
const view = l => ({ id: l.id, own: l, title: l.title, sid: l.sid || null, start: new Date(l.start), end: new Date(l.start + l.minutes * 60000),
  waiting: syncOn() && waiting(l) });
function all() {
  const own = (lessonsList || []).filter(l => !l.deleted).map(view);
  return own.concat(gEvents || []).sort((a, b) => a.start - b.start);
}
// the week view: your own appointments and lessons; from Google only what looks like a lesson
const lessons = () => all().filter(e => e.own || e.sid || /drum|🥁/i.test(e.title));
const nextLesson = sid => all().find(e => e.sid === sid && e.end.getTime() > Date.now()) || null;
const lastLesson = sid => { const past = all().filter(e => e.sid === sid && e.start.getTime() < Date.now()); return past[past.length - 1] || null; };
const forStudent = sid => all().filter(e => e.sid === sid);

// ---- changing ----
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// a lesson (or with sid null another appointment), once or weekly × repeat; returns how many wait for Google
async function plan(title, start, minutes, repeat, sid) {
  await loadOwn();
  const made = [];
  for (let i = 0; i < Math.max(1, repeat || 1); i++) {
    const l = { id: newId(), sid: sid || null, title, start: addD(start, 7 * i).getTime(), minutes, created: Date.now(), updated: Date.now() };
    await put(l); lessonsList.push(l); made.push(l);
  }
  return afterChange();
}
async function update(l, changes) {
  Object.assign(l, changes, { updated: Date.now() });
  if (l.gid) l.dirty = true;
  await put(l);
  return afterChange();
}
// e: what the screens show (view() or a Google event)
async function remove(e) {
  if (e.google) {   // a lesson that's only in Google
    if (!connected()) throw new Error("expired");
    await call(API + "/" + encodeURIComponent(e.id), { method: "DELETE" }).catch(err => { if (err.status !== 404 && err.status !== 410) throw err; });
    gEvents = gEvents.filter(x => x.id !== e.id);
    return 0;
  }
  const l = e.own;
  if (!l.gid || !syncOn()) { await drop(l); return pending(); }
  l.deleted = true; l.updated = Date.now();
  await put(l);
  return afterChange();
}
async function syncNow() {
  if (!await ensureKey()) throw new Error("closed");
  gEvents = null;
  return flush();
}
const calError = () => error;
const hasClientId = () => !!googleClientId;

export { addD, all, calError, connected, ensureKey, forStudent, hasClientId, lastLesson, lessons, load, mondayOf, nextLesson, pending, plan,
  prepare, remove, syncEmail, syncNow, syncOn, syncStart, syncStop, update };
