// Move drum homework students (drumhof.com/huiswerk, Firebase project drumhof-a1836) to Practime (practice-app-503d7),
// one or a few at a time. Run by .github/workflows/migrate-students.yml, see README.md.
//   STUDENTS  the old codes, comma-separated (the ?s=… of their old link), e.g. "ben"; or "all": every student in
//             the drum homework (a dry run with "all" lists them all with their code)
//   MODE      dry-run (default: only reports) | copy
// Only READS the drum homework: nothing there is changed, so the old page keeps working for everyone.
// In Practime each student becomes an entry under the teacher (drumhof.gent@gmail.com) with a random id, like one
// made in the app (core/homework.js), marked migratedFrom: <code>. Safe to run again: an existing entry is reused and
// docs that already exist are kept. The student's link is NOT printed (the log is public): send it from
// Leerlingen → Link in the app.
//
// Old → new:
//   students/<code>/homework/<hid> {date, title, notes, exercises: [{type, title, goal, tempos, groove: [{label, url}],
//     focus, pdf, video}]} (or an older one-exercise doc)  →  students/<sid>/homework/<hid> with Practime items:
//     one groove link → a groove item (plays in Drumsheet); several → one item per part; none → a free exercise.
//     pdf "pdf/x.pdf" → files [{id: "url~https://drumhof.com/huiswerk/pdf/x.pdf"}]; video: the first link.
//   progress/<code> {days, tempos: {"<hid>/<i>": [60, 80, "done"]}}  →  progress/days + progress/<hid> sections
//   progress/<code>/messages/<id> {from, text, ex: "<hid>/<i>", exTitle, at (ISO), clip, dur, solved}  →  messages/<id>
//   progress/<code>/clips/<id>  →  clips/<id> (same id)
//   private/<code> {price, duration, opening} + private/<code>/lessen/<id>  →  teacher/info + ledger/<id> (teacher only)
// Old messages count as read on both sides (no wall of red badges).
import crypto from "node:crypto";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { input, safeErrors } from "./private-log.mjs";

safeErrors();
const MODE = input("mode") === "copy" ? "copy" : "dry-run", write = MODE === "copy";
const CODES = input("students").split(/[\s,]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
const TEACHER_EMAIL = "drumhof.gent@gmail.com", OLD_SITE = "https://drumhof.com/huiswerk/";
const need = k => { const v = process.env[k]; if (!v) { console.log(`Missing secret ${k}: nothing done.`); process.exit(1); } return JSON.parse(v); };
if (!CODES.length) { console.log("No students given (input 'students', e.g. ben)."); process.exit(1); }
const oldDb = getFirestore(initializeApp({ credential: cert(need("OLD_SERVICE_ACCOUNT")) }, "old"));
const newApp = initializeApp({ credential: cert(need("NEW_SERVICE_ACCOUNT")) }, "new");
const newDb = getFirestore(newApp), newAuth = getAuth(newApp);

const randomCode = () => Array.from(crypto.randomBytes(12), b => b.toString(36).padStart(2, "0")).join("").slice(0, 20);
const ms = v => v == null ? 0 : typeof v === "number" ? v : v.toMillis ? v.toMillis() : Date.parse(v) || 0;
const list = v => Array.isArray(v) ? v : v == null || v === "" ? [] : [v];
// the groove part of a Drumsheet / Groove Scribe link (as app/modules/groove.js grooveQuery)
function grooveQuery(link) {
  let q = String(link || "").trim();
  const i = q.indexOf("?");
  if (i >= 0) q = q.slice(i + 1);
  q = q.replace(/#.*$/, "").replace(/\\&/g, "&");
  return /(^|&)(H|S|K|T\d|Measures|TimeSig)=/.test(q) ? q : null;
}
const pdfFile = p => {
  if (!p) return null;
  const url = /^https?:\/\//.test(p) ? p : OLD_SITE + String(p).replace(/^\.?\//, "");
  return { id: "url~" + url, name: decodeURIComponent(url.split("/").pop()), mime: "application/pdf" };
};

// one old homework doc → { doc, map: old exercise index → new indexes, notes about what was guessed }
function convert(hid, a, warn) {
  const where = (hid.match(/^\d{4}-\d{2}-\d{2}/) || ["homework without a date"])[0];
  const olds = Array.isArray(a.exercises) ? a.exercises : [a];
  const exercises = [], map = [];
  olds.forEach((ex, i) => {
    const title = ex.title || ex.goal || "Oefening " + (i + 1);
    const base = {};
    if (ex.goal && ex.goal !== title) base.goal = ex.goal;
    const focus = list(ex.focus).map(String).filter(Boolean); if (focus.length) base.focus = focus;
    const tempos = list(ex.tempos).map(Number).filter(n => n > 0); if (tempos.length) base.tempos = tempos;
    const video = list(ex.video)[0]; if (video) base.video = video;
    if (list(ex.video).length > 1) warn.push(`${where} #${i + 1}: ${list(ex.video).length} videos, only the first one came along`);
    if (ex.type) base.type = ex.type;
    const files = [pdfFile(ex.pdf), i === 0 ? pdfFile(a.pdf) : null].filter(Boolean); if (files.length) base.files = files;
    const grooves = list(ex.groove).map(g => typeof g === "string" ? { url: g } : g).map(g => Object.assign({}, g, { q: grooveQuery(g.url) }));
    if (grooves.some(g => !g.q)) warn.push(`${where} #${i + 1}: a link that isn't a groove was left out`);
    const ok = grooves.filter(g => g.q);
    map[i] = [];
    if (!ok.length) { map[i].push(exercises.length); exercises.push(Object.assign({ kind: "oefening", title }, base)); return; }
    ok.forEach((g, k) => {
      map[i].push(exercises.length);
      exercises.push(Object.assign({ kind: "groove", groove: g.q, title: ok.length > 1 ? `${title} (${g.label || "deel " + (k + 1)})` : title }, base));
    });
  });
  const date = /^\d{4}-\d{2}-\d{2}/.test(hid) ? hid.slice(0, 10) : null;
  if (!date) warn.push("homework without a date in the id; sorted by its id");
  const doc = { date: date || hid, title: a.title || "Huiswerk " + (a.date || hid), notes: list(a.notes).map(String), exercises,
    updated: ms(a.updated) || 1, migratedFrom: true };
  return { doc, map, oldIds: olds.map((ex, i) => Array.isArray(a.exercises) ? hid + "/" + (ex.id || i) : (a.id || hid)) };
}

async function setIfNew(ref, data, stats, key) {
  if ((await ref.get()).exists) { stats[key + "Kept"] = (stats[key + "Kept"] || 0) + 1; return; }
  stats[key] = (stats[key] || 0) + 1;
  if (write) await ref.set(data);
}

console.log(`Mode: ${MODE}\n`);
let teacher;
try { teacher = await newAuth.getUserByEmail(TEACHER_EMAIL); }
catch (e) { console.log(`The teacher account isn't in Practime yet: sign in there once first.`); process.exit(1); }
const teacherName = (teacher.displayName || "").split(" ")[0] || "Ben";

// "all": every student doc in the drum homework, in alphabetical order of code
if (CODES.length === 1 && CODES[0] === "all") {
  CODES.length = 0;
  CODES.push(...(await oldDb.collection("students").get()).docs.map(d => d.id).sort());
  console.log(`All students in the drum homework: ${CODES.length}, numbered in alphabetical order of code\n`);
}

for (const [nr, code] of CODES.entries()) {
  const label = `student ${nr + 1}`;   // the place in the input (or alphabetical for "all"): the log is public
  const warn = [], stats = {};
  const st = await oldDb.doc(`students/${code}`).get();
  if (!st.exists) { console.log(`- ${label}: not found in the drum homework, skipped\n`); continue; }
  const name = st.get("name") || code, lang = st.get("lang") === "en" ? "en" : "nl";
  const found = await newDb.collection("students").where("migratedFrom", "==", code).get();
  const mineFound = found.docs.filter(d => d.get("teacher") === teacher.uid);
  const sid = mineFound.length ? mineFound[0].id : randomCode(), entry = newDb.doc(`students/${sid}`);
  const now = Date.now();
  if (!mineFound.length) {
    stats.entry = "new";
    if (write) await entry.set({ teacher: teacher.uid, teacherName, name, lang, instrument: "drums", always: list(st.get("always")).map(String),
      student: null, created: now, migratedFrom: code, teacherSeen: now });
  } else {
    stats.entry = mineFound[0].get("student") ? "exists, already joined" : "exists, not joined yet";
    if (write && !mineFound[0].get("instrument")) await entry.set({ instrument: "drums" }, { merge: true });
    if (write && !mineFound[0].get("always") && list(st.get("always")).length) await entry.set({ always: list(st.get("always")).map(String) }, { merge: true });
  }

  // homework
  const exIndex = {};   // old exercise id "<hid>/<i>" → [hid, new indexes]
  const hws = (await oldDb.collection(`students/${code}/homework`).get()).docs;
  for (const h of hws) {
    const { doc, map, oldIds } = convert(h.id, h.data(), warn);
    oldIds.forEach((id, i) => { exIndex[id] = [h.id, map[i]]; });
    stats.exercises = (stats.exercises || 0) + doc.exercises.length;
    stats.grooves = (stats.grooves || 0) + doc.exercises.filter(x => x.kind === "groove").length;
    stats.pdfs = (stats.pdfs || 0) + doc.exercises.filter(x => x.files).length;
    await setIfNew(newDb.doc(`students/${sid}/homework/${h.id}`), doc, stats, "homework");
  }

  // ticks and practice days
  const prog = (await oldDb.doc(`progress/${code}`).get()).data() || {};
  const days = list(prog.days).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const opened = list(prog.opened).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().slice(-120);
  await setIfNew(newDb.doc(`students/${sid}/progress/days`), { days, opened, updated: now }, stats, "days");
  // moved before "opened" was copied: add it (the app keeps adding today's)
  const daysDoc = await newDb.doc(`students/${sid}/progress/days`).get();
  if (write && daysDoc.exists && opened.length) {
    const have = (daysDoc.data() || {}).opened || [];
    await newDb.doc(`students/${sid}/progress/days`).set({ opened: [...new Set([...opened, ...have])].sort().slice(-120) }, { merge: true });
  }
  stats.dayCount = days.length;
  const sections = {};
  let unknownTicks = 0;
  for (const [id, ticks] of Object.entries(prog.tempos || {})) {
    const m = exIndex[id];
    if (!m) { unknownTicks++; continue; }
    const [hid, idxs] = m, nums = list(ticks).map(Number).filter(n => n > 0), done = list(ticks).includes("done");
    idxs.forEach(k => { (sections[hid] = sections[hid] || {})[k] = Object.assign({ ticks: nums }, done ? { done: true } : {}); });
  }
  if (unknownTicks) warn.push(`${unknownTicks} ticks belong to homework that no longer exists; left out`);
  for (const [hid, secs] of Object.entries(sections)) await setIfNew(newDb.doc(`students/${sid}/progress/${hid}`), { sections: secs, updated: now }, stats, "ticks");

  // questions, replies and recordings
  const seen = {};
  for (const m of (await oldDb.collection(`progress/${code}/messages`).get()).docs) {
    const v = m.data(), mapped = exIndex[v.ex];
    if (!mapped) { warn.push(`a message for an exercise that no longer exists; left out`); continue; }
    const [hid, idxs] = mapped, ex = idxs[0];
    seen[hid + "~" + ex] = now;
    const msg = { from: v.from === "teacher" ? "teacher" : "student", text: String(v.text || "").slice(0, 1000), hw: hid, ex, exTitle: v.exTitle || "", at: ms(v.at) || now };
    if (v.clip) { msg.clip = v.clip; msg.dur = v.dur || 0; }
    if (v.solved) msg.solved = true;
    await setIfNew(newDb.doc(`students/${sid}/messages/${m.id}`), msg, stats, "messages");
  }
  for (const c of (await oldDb.collection(`progress/${code}/clips`).get()).docs) {
    const v = c.data();
    await setIfNew(newDb.doc(`students/${sid}/clips/${c.id}`), { data: v.data, mime: v.mime || "audio/webm", from: v.from === "teacher" ? "teacher" : "student", at: ms(v.at) || now }, stats, "recordings");
  }
  if (Object.keys(seen).length && write) await newDb.doc(`students/${sid}/progress/seen`).set(seen, { merge: true });

  // bookkeeping (only the teacher reads it in Practime too): rate + opening balance, lessons and payments
  const priv = (await oldDb.doc(`private/${code}`).get()).data();
  if (priv) {
    const info = { price: priv.price ?? null, duration: priv.duration || 60, opening: priv.opening || 0 };
    await setIfNew(newDb.doc(`students/${sid}/teacher/info`), info, stats, "rate");
  }
  for (const l of (await oldDb.collection(`private/${code}/lessen`).get()).docs) {
    const v = l.data(), entry = { date: v.date || "", duration: v.duration ?? null, price: v.price || 0, paid: v.paid || 0,
      method: v.method || null, note: v.note || "", updated: ms(v.updated) || now };
    if (v.hw) entry.hw = v.hw;
    await setIfNew(newDb.doc(`students/${sid}/ledger/${l.id}`), entry, stats, "ledger");
  }

  const n = k => (stats[k] || 0) + (stats[k + "Kept"] ? ` (+${stats[k + "Kept"]} already there)` : "");
  console.log(`- ${label}: entry ${stats.entry}; homework ${n("homework")} with ${stats.exercises || 0} exercises ` +
    `(${stats.grooves || 0} grooves, ${stats.pdfs || 0} with a PDF); ${stats.dayCount} practice days; ticks on ${n("ticks")} homework; ` +
    `messages ${n("messages")}; recordings ${n("recordings")}; bookkeeping: rate ${stats.rate ? "yes" : stats.rateKept ? "already there" : "none"}, ${n("ledger")} lessons/payments`);
  warn.forEach(w => console.log("    note: " + w));
  console.log("");
}
console.log(write ? "Copied. The old drum homework is unchanged. Send each student their link from Leerlingen → Link in Practime."
  : "Dry run: nothing written.");
