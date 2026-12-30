import { apartOf, barsOf, groupOk, groupsOf, isApart } from "../modules/bars.js";
import { addDays, el, today, todayKey, toast, ymd } from "./dom.js";
import { lang, locale } from "./i18n.js";
import { meta } from "./state.js";
import { OWNER, randomCode, store, user } from "./store.js";
import { streakInfo } from "./streak.js";

// ================= teacher ↔ student: data =================
// A teacher has students; each student is an entry students/<sid> with a random id (it is in the invite link):
//   students/<sid>                 {teacher: uid, teacherName, name, lang, student: uid|null, created, joined}
//   students/<sid>/homework/<hid>  {date: "2026-12-01", title, notes: [...], exercises: [item, ...], updated,
//                                  routine?: {steps: [{ex: <exercise number>, min} | {label, min}]}}  (screens/routine.js runs it)
//   students/<sid>/progress/days   {days: [...], opened: [...], played: {date: {ex, free}}}  the student's practice days (a
//                                  copy of their streak), the days they opened the app (the teacher's light dots, "6× geopend")
//                                  and the minutes played per day, the last 60 (core/played.js; no tags or notes)
//   students/<sid>/progress/<hid>  {sections: {"<i>": {ticks, done}}}   per exercise of that homework
//   students/<sid>/progress/seen   {"<hid>~<i>": at}            when the student last read the replies, per exercise
//   students/<sid>/messages/<mid>  {from: "student"|"teacher", text, hw, ex, exTitle, at, clip?, dur?, solved?}
//   students/<sid>/clips/<cid>     {data: base64, mime, from, at}  an audio recording (≤ 60 s); the message points to it
//   students/<sid>/files/<fid>     {name, mime, size, chunks, at} + chunks/<n> {d}   a PDF or photo with homework (teacher)
// An exercise's files: [{id, name, mime}] with id "hw~<sid>~<fid>" (in the student's entry) or "url~<address>" (a PDF on
// the web, e.g. the old drum homework's drumhof.com/huiswerk/pdf/…); attach() makes the normal viewer read both.
// The teacher's "read up to" time for a student's messages is teacherSeen on the entry.
// The teacher writes the entry and the homework, the student writes progress; each can read both (firestore.rules).
// An exercise is a Practime item: a module item ({kind: "groove", groove, …}) or a free one ({kind: "oefening", text,
// video}), plus the teacher's {goal, focus: [...], tempos: [...], riffs: [...]} and, after the lesson, the teacher's verdict
// {verdict: "ok" | "again"} (set from an exercise opened on the student's page, screens/preview.js) and {carried: <hid>} once an "again" one is taken along
// into newer homework (the teacher chooses, screens/teacher.js homeworkForm). The student never sees the verdict; an
// "ok" one just leaves their 📌 list.
// The student joins once: invite link ?leerling=<sid> → sign in → access to the app + student: their uid.
// On the student's side an exercise is shown with the normal practice screen as a "virtual" item with id
// hw~<sid>~<hid>~<i>; attach() routes saving its ticks to progress instead of the student's own songs.

const KEY = "pa-leerling";
const studentCode = (() => {
  const q = new URLSearchParams(location.search).get("leerling");
  try { if (q) localStorage.setItem(KEY, q); return q || localStorage.getItem(KEY); } catch (e) { return q; }
})();
const forgetCode = () => {
  try { localStorage.removeItem(KEY); } catch (e) {}
  if (/[?&]leerling=/.test(location.search)) history.replaceState(history.state, "", location.pathname + location.hash);
};

let mine = [];          // entries where I am the student: {id, ...entry, homework: [...newest first], progress: {hid: {...}}}
let teacherOk = false;  // may I use the teacher screen
let teacherSwitchedOff = false;   // a teacher the owner switched off (they see why on the sign-up sheet)
const hwId = (sid, hid, i) => ["hw", sid, hid, i].join("~");
const isHwId = id => typeof id === "string" && id.startsWith("hw~");
const ref = (...p) => store.F.doc(store.db, ...p);
const col = (...p) => store.F.collection(store.db, ...p);
const uid = () => user && user.uid;

async function homeworkOf(sid) {
  const q = await store.F.getDocs(col("students", sid, "homework"));
  return q.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (b.date || b.id).localeCompare(a.date || a.id) || b.id.localeCompare(a.id));
}
async function progressOf(sid) {
  const q = await store.F.getDocs(col("students", sid, "progress"));
  const out = {};
  q.docs.forEach(d => { out[d.id] = d.data(); });
  return out;
}
async function messagesOf(sid) {
  const q = await store.F.getDocs(col("students", sid, "messages"));
  return q.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.at || 0) - (b.at || 0));
}
async function withData(d) {
  const e = Object.assign({ id: d.id }, d.data());
  [e.homework, e.progress, e.messages] = await Promise.all([homeworkOf(e.id), progressOf(e.id), messagesOf(e.id)]);
  return e;
}

// ---- messages and recordings (both sides; `from` is "student" or "teacher") ----
async function sendMessage(e, from, m) {
  const msg = Object.assign({ from, text: "", at: Date.now() }, m);
  const r = await store.F.addDoc(col("students", e.id, "messages"), msg);
  e.messages.push(Object.assign({ id: r.id }, msg));
  return msg;
}
async function sendClip(e, from, blob, mime, dur, m) {
  const data = await new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = bad; fr.readAsDataURL(blob); });
  if (data.length > 950000) throw new Error("too long");
  const c = await store.F.addDoc(col("students", e.id, "clips"), { data, mime, from, at: Date.now() });
  return sendMessage(e, from, Object.assign({ clip: c.id, dur }, m));
}
async function clipUrl(sid, cid) {
  const d = await store.F.getDoc(ref("students", sid, "clips", cid));
  if (!d.exists()) throw new Error("gone");
  const c = d.data();
  return "data:" + String(c.mime || "audio/webm").split(";")[0] + ";base64," + c.data;
}
async function markSolved(e, m) {
  await store.F.updateDoc(ref("students", e.id, "messages", m.id), { solved: true });
  m.solved = true;
}
// unread: the other side's messages after you last looked (the teacher: all of a student at once; the student:
// per exercise, when opening it)
const seenAt = (e, role, m) => role === "teacher" ? e.teacherSeen || 0 : ((e.progress || {}).seen || {})[m.hw + "~" + m.ex] || 0;
const unread = (e, role, hid, i) => (e.messages || []).filter(m => m.from !== role && m.at > seenAt(e, role, m)
  && (hid == null || (m.hw === hid && m.ex === i)));
async function markSeen(e, role, hid, i) {
  if (!unread(e, role, hid, i).length) return;
  const at = Date.now();
  if (role === "teacher") { e.teacherSeen = at; teacherCounts[e.id] = 0; await store.F.updateDoc(ref("students", e.id), { teacherSeen: at }); }
  else {
    e.progress.seen = Object.assign({}, e.progress.seen, { [hid + "~" + i]: at });
    await store.F.setDoc(ref("students", e.id, "progress", "seen"), { [hid + "~" + i]: at }, { merge: true });
  }
}

// ---- student side ----
async function loadMine() {
  if (!uid()) return (mine = []);
  try {
    const q = await store.F.getDocs(store.F.query(col("students"), store.F.where("student", "==", uid())));
    mine = await Promise.all(q.docs.map(withData));
  } catch (e) { if (e.code !== "permission-denied") console.warn("huiswerk:", e); mine = []; }
  return mine;
}
// The teacher's text as they typed it: lines starting with "- ", "* " or "• " become a bulleted list, other lines stay
// plain text, an empty line starts a new paragraph. Used for a homework's notes (an array of lines) and an exercise's
// "Let op" lines. Older homework (every line a bullet) shows as plain lines now: the teacher chooses.
const BULLET = /^\s*[-*•]\s+/;
function noteBlock(lines, cls) {
  const box = el("div", { class: "hw-notes" + (cls ? " " + cls : ""), "data-notr": "" });
  let list = null, para = null;
  for (const raw of [].concat(lines || [])) {
    const line = String(raw).replace(/\s+$/, "");
    if (BULLET.test(line)) { para = null; if (!list) box.append(list = el("ul")); list.append(el("li", null, line.replace(BULLET, ""))); continue; }
    list = null;
    if (!line.trim()) { para = null; continue; }
    if (para) para.append(el("br"), line); else box.append(para = el("p", null, line));
  }
  return box;
}
// a textarea's text → lines for storage: as typed, without blank lines at the start or end or several in a row
function noteLines(v) {
  const out = [];
  for (const x of String(v || "").replace(/\r/g, "").split("\n").map(l => l.replace(/\s+$/, "")))
    if (x || (out.length && out[out.length - 1])) out.push(x);
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}
// the exercise as an item the practice screen understands; the teacher's tempos unless the student changed them
function exerciseItem(entry, hw, i) {
  const ex = hw.exercises[i], prog = ((entry.progress[hw.id] || {}).sections || {})[i] || {};
  const notes = [ex.text || "", ex.goal ? "🎯 " + ex.goal : "", ...(ex.focus || []).map(f => String(f).replace(BULLET, "• "))].filter(Boolean).join("\n");
  // a free exercise without tempos (a fill, a song) gets no tempo ladder, only ✓ Kan ik
  const noTempos = ex.kind === "oefening" && !(ex.tempos && ex.tempos.length);
  // instrument: a free exercise has none of its own, so the one set on the student (drum homework shows under Drums)
  return Object.assign({ instrument: entry.instrument }, ex, { id: hwId(entry.id, hw.id, i), notes, hw: true, noTempos, artist: ex.type,   // artist: shown as "Oefening · Fill"
    sections: { main: Object.assign({ tempos: ex.tempos && ex.tempos.length ? ex.tempos : undefined }, prog) } });
}
function findExercise(sid, hid, i) {
  const entry = mine.find(e => e.id === sid), hw = entry && entry.homework.find(h => h.id === hid);
  return hw && hw.exercises[i] ? { entry, hw, item: exerciseItem(entry, hw, +i) } : null;
}
async function saveProgress(id, key, sec) {
  const [, sid, hid, i] = id.split("~");
  const entry = mine.find(e => e.id === sid);
  if (!entry) return;
  const p = entry.progress[hid] = entry.progress[hid] || { sections: {} };
  const prev = (p.sections || {})[i] || {};
  p.sections = Object.assign({}, p.sections, { [i]: sec });
  // the screen was drawn before this change arrived here (core/state.js setSec): draw it again for pin / Kan ik
  if (!!prev.pin !== !!sec.pin || !!prev.done !== !!sec.done) import("../router.js").then(m => m.route());
  const clean = Object.fromEntries(Object.entries(sec).filter(([, v]) => v !== undefined));
  await store.F.setDoc(ref("students", sid, "progress", hid), { sections: { [i]: clean }, updated: Date.now() }, { merge: true });
  // working on homework counts as practising today (ticking a tempo or "Kan ik", not just pinning it)
  const practised = JSON.stringify(prev.ticks || []) !== JSON.stringify(sec.ticks || []) || (sec.beatsOk || []).length > (prev.beatsOk || []).length || !!prev.done !== !!sec.done;
  if (practised && !(meta.days || []).includes(todayKey)) {
    meta.days = (meta.days || []).concat(todayKey);
    store.saveMeta({ days: meta.days }).catch(() => {});   // → copyDays → pilotWeeks
  } else if (practised && (!(prev.ticks || []).length && !prev.done) !== (!(sec.ticks || []).length && !sec.done)) pilotWeeks(entry, meta.days);
}
// your streak, copied to every teacher you have (they can't read your own folder)
async function copyDays(days) {
  await Promise.all(mine.map(e => store.F.setDoc(ref("students", e.id, "progress", "days"), { days, updated: Date.now() }, { merge: true })
    .catch(err => console.warn("dagen:", err))));
  mine.forEach(e => pilotWeeks(e, days));
}
// the minutes played (on exercises, and "Gewoon spelen"), copied the same way: minutes only
async function copyPlayed(played) {
  const cut = ymd(addDays(today, -60)), out = {};
  for (const [d, v] of Object.entries(played || {})) if (d >= cut) out[d] = { ex: +v.ex || 0, free: +v.free || 0 };
  await Promise.all(mine.map(e => store.F.setDoc(ref("students", e.id, "progress", "days"), { played: out, updated: Date.now() }, { merge: true })
    .catch(err => console.warn("gespeeld:", err))));
}
// The owner's pilot numbers (screens/pilot.js): per student link only the weeks (their Monday) since joining in which
// you opened the app and in which you practised. No names, songs or ticks; deleted with the student entry.
const monday = key => { const d = new Date(key + "T12:00:00"); return ymd(addDays(d, -((d.getDay() + 6) % 7))); };
// Also the practice days themselves (dates only, the last 60 since joining) and, for the newest homework (given at the
// last lesson), how many of its exercises you ticked so far: hw {date, of, ticked}. Still no names or content.
function pilotWeeks(e, days) {
  if (!e.teacher) return;
  const cut = e.joined ? ymd(new Date(e.joined)) : "";
  const weeks = list => [...new Set((list || []).filter(d => d >= cut).map(monday))].sort().slice(-60);
  const p = (e.progress && e.progress.days) || {};
  const rec = { teacher: e.teacher, joined: e.joined || 0, opened: weeks(p.opened), practised: weeks(days),
    days: [...new Set((days || []).filter(d => d >= cut))].sort().slice(-60) };
  const hw = (e.homework || [])[0];
  if (hw) {
    const secs = ((e.progress || {})[hw.id] || {}).sections || {};
    const of = (hw.exercises || []).length;
    const ticked = Array.from({ length: of }, (_, i) => secs[i] || {}).filter(x => x.done || (x.ticks || []).length).length;
    rec.hw = { date: String(hw.date || hw.id).slice(0, 10), of, ticked };
  }
  // rules not published yet (days and hw are new): keep sending the weeks as before
  const { days: _d, hw: _h, ...weeksOnly } = rec;
  store.F.setDoc(ref("pilotWeeks", e.id), rec)
    .catch(() => store.F.setDoc(ref("pilotWeeks", e.id), weeksOnly))
    .catch(err => console.warn("pilot:", err));
}
// joining with the invite link: get access to the app (like an invite) and connect this account to the entry
async function join(u) {
  const d = await store.F.getDoc(ref("students", studentCode));
  if (!d.exists()) throw new Error("gone");
  const e = d.data();
  if (e.student && e.student !== u.uid) { toast("Deze leerlingenlink is al gebruikt door een ander account. Vraag je leraar om een nieuwe.", 6000); return forgetCode(); }
  if (!e.student) {
    await store.F.updateDoc(ref("students", studentCode), { student: u.uid, joined: Date.now() });
    // a student moved from the drum homework brings their practice days: add them to their own streak
    try {
      const old = ((await store.F.getDoc(ref("students", studentCode, "progress", "days"))).data() || {}).days || [];
      if (old.length) {   // read your own days first: the app hasn't loaded them yet at this point
        const own = ((await store.F.getDoc(ref(...store.base))).data() || {}).days || [];
        await store.saveMeta({ days: [...new Set([...own, ...old])].sort() });
      }
    } catch (err) { console.warn("dagen:", err); }
  }
  forgetCode();
  setTimeout(() => toast("Welkom! Je bent verbonden met " + (e.teacherName || "je leraar") + ". Je huiswerk staat bovenaan.", 5000), 600);
}

// Hooks into the Firebase store, once (main.js): joining, loading the homework with the rest, saving ticks of an
// exercise to progress, copying your streak days.
function attach(st) {
  if (!st.F || st.hwAttached) return;
  st.hwAttached = true;
  const open = st.open.bind(st), load = st.load.bind(st), patch = st.patchSection.bind(st), saveMeta = st.saveMeta.bind(st);
  st.open = async (u, joined) => {
    let how = await open(u, joined);
    if (how === "denied" && studentCode && !joined) {
      try {
        await st.F.setDoc(st.F.doc(st.db, "gitaarAccess", (u.email || "").toLowerCase()), { added: Date.now(), student: studentCode });
        how = await open(u, true);
      } catch (e) { st.badInvite = true; console.warn("leerlingenlink:", e); }
    }
    if (how === "ok" && studentCode) { try { await join(u); } catch (e) { console.warn("leerlingenlink:", e); toast("Deze leerlingenlink werkt niet meer. Vraag je leraar om een nieuwe.", 6000); forgetCode(); } }
    return how;
  };
  st.load = async () => {
    const [r] = await Promise.all([load(), loadMine(), checkTeacher().then(countTeacherUnread)]);
    // Practice days from before you joined a teacher (e.g. moved from the drum homework) belong to your own streak:
    // add any that are missing, every time the app loads (joining does it too, this repairs it if that failed)
    const own = new Set((r.meta && r.meta.days) || []), before = own.size;
    mine.forEach(e => {
      const cut = e.joined ? ymd(new Date(e.joined)) : null;
      (((e.progress || {}).days || {}).days || []).forEach(d => { if (!cut || d < cut) own.add(d); });
    });
    if (own.size > before) {
      r.meta = Object.assign({}, r.meta, { days: [...own].sort() });
      saveMeta({ days: r.meta.days }).catch(err => console.warn("dagen:", err));
    }
    // "opened the app today", once a day, for your teacher(s) (only the date; the last 120 days are kept)
    mine.forEach(e => {
      const d = (e.progress.days = e.progress.days || {}), opened = d.opened || [];
      if (opened.includes(todayKey)) return;
      d.opened = opened.concat(todayKey).slice(-120);
      store.F.setDoc(ref("students", e.id, "progress", "days"), { opened: d.opened }, { merge: true }).catch(err => console.warn("geopend:", err));
      pilotWeeks(e, (r.meta && r.meta.days) || []);
    });
    return r;
  };
  st.patchSection = (id, key, sec) => isHwId(id) ? saveProgress(id, key, sec) : patch(id, key, sec);
  const getFile = st.getFile.bind(st);
  st.getFile = fid => String(fid).startsWith("hw~") ? hwFile(fid) : String(fid).startsWith("url~") ? urlFile(fid.slice(4)) : getFile(fid);
  st.saveMeta = async (m, o) => { await saveMeta(m, o); if (m.days && mine.length) copyDays(m.days); if (m.played && mine.length) copyPlayed(m.played); };
}

// ---- teacher side ----
async function checkTeacher() {
  teacherOk = false;
  if (!user) return;
  if ((user.email || "").toLowerCase() === OWNER) return (teacherOk = true);
  // a teacher (teachers/<uid>: by link or signed up), unless the owner switched them off (teacherOff/<uid>)
  try {
    const [t, off] = await Promise.all([store.F.getDoc(ref("teachers", user.uid)), store.F.getDoc(ref("teacherOff", user.uid)).catch(() => null)]);
    teacherOk = t.exists() && !(off && off.exists());
    teacherSwitchedOff = t.exists() && !!(off && off.exists());
  } catch (e) { teacherOk = false; }
}
// just signed up as a teacher (screens/teacher-signup.js)
function setTeacherOk(v) { teacherOk = !!v; }
async function loadTeaching() {
  if (!store.F) return [];        // without an account (local/demo store) there are no students to load
  const q = await store.F.getDocs(store.F.query(col("students"), store.F.where("teacher", "==", uid())));
  const list = await Promise.all(q.docs.map(withData));
  list.forEach(e => { teacherCounts[e.id] = unread(e, "teacher").length; });
  return list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}
// The red number on 👩‍🏫: unread messages of all your students. Counted cheaply (only messages newer than what you
// read, per student), when the app loads and when you come back to it; kept up to date by the teacher screen.
const teacherCounts = {};
async function countTeacherUnread() {
  if (!teacherOk) return;
  try {
    const q = await store.F.getDocs(store.F.query(col("students"), store.F.where("teacher", "==", uid())));
    await Promise.all(q.docs.map(async d => {
      const seen = d.data().teacherSeen || 0;
      const m = await store.F.getDocs(store.F.query(col("students", d.id, "messages"), store.F.where("at", ">", seen)));
      teacherCounts[d.id] = m.docs.filter(x => x.data().from === "student").length;
    }));
  } catch (e) { console.warn("berichten tellen:", e); }
}
// ---- files with homework (PDF / photo), read by core/media.js through st.getFile ----
const CHUNK = 900000;
async function hwFile(fid) {
  const [, sid, id] = fid.split("~");
  const m = await store.F.getDoc(ref("students", sid, "files", id));
  if (!m.exists()) return null;
  const cs = await store.F.getDocs(col("students", sid, "files", id, "chunks"));
  return Object.assign({ data: cs.docs.sort((a, b) => +a.id - +b.id).map(c => c.data().d).join("") }, m.data());
}
async function urlFile(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("niet gevonden (" + r.status + ")");
  const blob = await r.blob();
  const data = await new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = bad; fr.readAsDataURL(blob); });
  return { data, mime: /\.pdf($|\?)/i.test(url) ? "application/pdf" : blob.type || "application/octet-stream", name: url.split("/").pop() };
}
// the teacher adds a file to a student's homework: chunks first, the file doc last (only complete files count)
async function putHwFile(sid, name, mime, b64) {
  const id = randomCode(), n = Math.ceil(b64.length / CHUNK);
  for (let i = 0; i < n; i++) await store.F.setDoc(ref("students", sid, "files", id, "chunks", String(i)), { d: b64.slice(i * CHUNK, (i + 1) * CHUNK) });
  await store.F.setDoc(ref("students", sid, "files", id), { name, mime, size: Math.round(b64.length * .75), chunks: n, at: Date.now() });
  return { id: "hw~" + sid + "~" + id, name, mime };
}
const teacherUnread = () => Object.values(teacherCounts).reduce((a, b) => a + b, 0);
const studentUnread = () => mine.reduce((n, e) => n + unread(e, "student").length, 0);
// Coming back to the app (after a while) or a notification while it is open (sw.js): fetch homework and messages
// again and redraw, so new ones show without reloading. "pa-refresh" lets the teacher screen reload its students.
let lastCheck = Date.now();
async function refreshAll(force) {
  if (!store || !store.F || !user || (!force && Date.now() - lastCheck < 30000)) return;
  lastCheck = Date.now();
  await Promise.all([loadMine(), countTeacherUnread()]);
  window.dispatchEvent(new Event("pa-refresh"));
  const { route } = await import("../router.js");
  if (!location.hash || location.hash === "#/" || (/^#\/(leraar|huiswerk|berichten)/.test(location.hash) && !/drumsheet/.test(location.hash))) route();
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshAll(false); });
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.type === "pa-push") refreshAll(true); });
async function addStudent(name, lng, instrument) {
  const sid = randomCode();
  const e = { teacher: uid(), teacherName: (user.displayName || "").split(" ")[0] || "je leraar", name, lang: lng, instrument, student: null, created: Date.now() };
  await store.F.setDoc(ref("students", sid), e);
  return sid;
}
async function updateStudent(sid, patch) { await store.F.updateDoc(ref("students", sid), patch); }
async function deleteStudent(e) {
  const clips = await store.F.getDocs(col("students", e.id, "clips"));
  const files = await store.F.getDocs(col("students", e.id, "files"));
  for (const f of files.docs) {
    const cs = await store.F.getDocs(col("students", e.id, "files", f.id, "chunks"));
    await Promise.all(cs.docs.map(c => store.F.deleteDoc(c.ref)));
    await store.F.deleteDoc(f.ref);
  }
  await Promise.all([...e.homework.map(h => store.F.deleteDoc(ref("students", e.id, "homework", h.id))),
    ...Object.keys(e.progress).map(p => store.F.deleteDoc(ref("students", e.id, "progress", p))),
    ...e.messages.map(m => store.F.deleteDoc(ref("students", e.id, "messages", m.id))),
    ...clips.docs.map(c => store.F.deleteDoc(c.ref))]);
  await store.F.deleteDoc(ref("pilotWeeks", e.id)).catch(() => {});   // before the entry: the rules look it up
  await store.F.deleteDoc(ref("students", e.id));
}
async function saveHomework(sid, hid, hw) { await store.F.setDoc(ref("students", sid, "homework", hid), Object.assign({}, hw, { updated: Date.now() })); }
async function deleteHomework(sid, hid) {
  await store.F.deleteDoc(ref("students", sid, "homework", hid));
  await store.F.deleteDoc(ref("students", sid, "progress", hid)).catch(() => {});
}
// Take one exercise out of a homework, from the student's own list. Only when you are your own teacher (entry.teacher
// is you): you may write the homework (as teacher) and the progress (as student). The ticks of the exercises after it
// move up with them; messages about later exercises keep their old number (the rules only let "solved" change).
// The last exercise: the whole homework goes.
async function removeExercise(entry, hw, i) {
  const exercises = hw.exercises.filter((_, j) => j !== i);
  if (!exercises.length) await deleteHomework(entry.id, hw.id);
  else {
    const { id, ...data } = hw;
    // the routine's steps follow: this exercise's step goes, the ones after it move up
    if (data.routine) data.routine = { steps: data.routine.steps.filter(s => s.ex !== i).map(s => s.ex > i ? Object.assign({}, s, { ex: s.ex - 1 }) : s) };
    await saveHomework(entry.id, hw.id, Object.assign(data, { exercises }));
    const old = (entry.progress[hw.id] || {}).sections || {}, sections = {};
    Object.entries(old).forEach(([k, v]) => { if (+k < i) sections[k] = v; else if (+k > i) sections[+k - 1] = v; });
    await store.F.setDoc(ref("students", entry.id, "progress", hw.id), { sections, updated: Date.now() }).catch(() => {});
  }
  await refreshAll(true);
}
const inviteLink = sid => new URL("./?leerling=" + sid, location.href).href;

// ---- shared helpers ----
// the default title of a homework, in the student's language ("Huiswerk 3 dec.")
const hwWord = lng => ({ en: "Homework ", fr: "Devoirs ", es: "Deberes ", de: "Hausaufgabe ", pt: "Lição de casa ", it: "Compiti ", pl: "Zadanie ", ru: "Задание ", ar: "واجب ",
  tr: "Ödev ", id: "PR ", uk: "Завдання ", ja: "宿題 ", ko: "숙제 ", zh: "作业 ", sv: "Läxa ", da: "Lektie ", no: "Lekse ", fi: "Läksy ", cs: "Domácí úkol ", ro: "Temă ", hu: "Házi feladat, ", el: "Για το σπίτι, " }[lng] || "Huiswerk ");
const dateLabel = (iso, lng) => { try { return new Date(iso + "T12:00:00").toLocaleDateString(locale(lng), { day: "numeric", month: "short" }); } catch (e) { return iso; } };
// the same streak as the student sees (rest days included: core/streak.js)
const streakOf = days => streakInfo(days).n;
// the last n days as dots (green = practised), oldest left
const dayDots = (days, n = 14) => {
  const set = new Set(days || []);
  return el("span", { class: "hw-days", title: "Laatste " + n + " dagen" }, Array.from({ length: n }, (_, k) => {
    const key = ymd(addDays(today, k - n + 1));
    return el("i", { class: set.has(key) ? "f" : "", title: key });
  }));
};
// the teacher's verdict on an exercise in the lesson: "ok" (can do it) or "again" (not yet); the same again = none
async function setVerdict(entry, hw, i, v) {
  const exercises = hw.exercises.map((x, j) => {
    if (j !== i) return x;
    const { verdict, ...rest } = x;
    return verdict === v ? rest : Object.assign(rest, { verdict: v });
  });
  const { id, ...data } = hw;
  await saveHomework(entry.id, hw.id, Object.assign(data, { exercises }));
  hw.exercises = exercises;
}
// "not yet" exercises not taken along into homework that still exists: [{hw, i, ex}], newest homework first
const notYet = entry => entry.homework.flatMap(h => h.exercises.map((ex, i) => ({ hw: h, i, ex })))
  .filter(({ ex }) => ex.verdict === "again" && !(ex.carried && entry.homework.some(h => h.id === ex.carried)));
async function markCarried(entry, list, hid) {
  const by = new Map();
  list.forEach(({ hw, i }) => { if (!by.has(hw)) by.set(hw, []); by.get(hw).push(i); });
  for (const [hw, idx] of by) {
    const exercises = hw.exercises.map((x, j) => idx.includes(j) ? Object.assign({}, x, { carried: hid }) : x);
    const { id, ...data } = hw;
    await saveHomework(entry.id, hw.id, Object.assign(data, { exercises }));
  }
}
// a homework's routine in words: "Opwarmen 5 → Mario fill 10 · 15 min" (teacher screens)
function routineLine(hw) {
  const steps = (hw.routine && hw.routine.steps) || [];
  if (!steps.length) return null;
  return { text: steps.map(s => (s.ex != null ? (hw.exercises[s.ex] || {}).title : s.label) + " " + s.min + "′").join(" → "),
    min: steps.reduce((a, s) => a + (+s.min || 0), 0), n: steps.length };
}
// how far a student got with one exercise: "2/3" tempos, ✓ when marked as done
function exerciseProgress(entry, hw, i) {
  const ex = hw.exercises[i], p = ((entry.progress[hw.id] || {}).sections || {})[i] || {};
  const tempos = ex.kind === "oefening" && !(ex.tempos && ex.tempos.length) ? [] : (p.tempos && p.tempos.length ? p.tempos : ex.tempos) || [];
  const ticks = (p.ticks || []).filter(t => tempos.includes(t));
  return { done: !!p.done, ticks: ticks.length, of: tempos.length, verdict: ex.verdict || null,
    // a groove whose bars are practised one by one: how many work
    beats: ex.groove && isApart(ex, p) ? (g => ({ ok: g.filter(x => groupOk(x, p.beatsOk)).length, of: g.length }))(groupsOf(barsOf(ex.groove), apartOf(ex, p))) : null };
}

export { putHwFile };
export { clipUrl, markSeen, markSolved, seenAt, sendClip, sendMessage, studentUnread, teacherUnread, unread };
export { removeExercise, markCarried, notYet, routineLine, setVerdict };
export { hwWord, noteBlock, noteLines };
export { studentCode };
export { addStudent, attach, dateLabel, dayDots, deleteHomework, deleteStudent, exerciseItem, exerciseProgress, findExercise, inviteLink,
  hwFile, isHwId, loadTeaching, mine, saveHomework, setTeacherOk, streakOf, teacherOk, teacherSwitchedOff, updateStudent };
