// Import old homework from the teacher's Google Drive ("Teaching" folder) into each student's Practime homework.
// Run by .github/workflows/migrate-drive.yml, see README.md.
//   STUDENTS  first names, comma-separated (as the Drive folder and the Practime student are called), or "all"
//   MODE      dry-run (default: only reports) | copy
// Only READS Drive (drive.readonly). The service account in FIREBASE_SERVICE_ACCOUNT needs Viewer access to the
// Teaching folder, and the Google Drive API must be on in its Google Cloud project.
//
// Drive layout: Teaching/<Student>/… (lesson folders "26_11_23", month folders "08_Augustus", PDFs, groove-link.txt),
// plus loose files in Teaching whose name starts with the student's name ("Celine_25_03_02_….pdf").
// Each lesson becomes one homework doc students/<sid>/homework/drive-<yyyy-mm-dd>; the date comes from the nearest
// dated folder, else the file name, else the day the file was made. In it, per file:
//   PDF  → its grooves from drive-grooves.json (read from the PDF, one groove item each) with the PDF attached to the
//          first; no grooves there → a free exercise with the PDF. Google Docs are attached as a PDF, photos as is.
//   .txt → Drumsheet / Groove Scribe links become groove items, the other lines the homework's notes. The teacher's
//          own lesson plans (Plan.txt, PlanLes.txt, les.txt …) stay out.
// Files go to students/<sid>/files/drive-<driveId> (chunks, as core/homework.js putHwFile). Students are matched by
// first name with the teacher's Practime students; no match → listed and skipped. Safe to run again: what exists is
// kept (a lesson that is already there is not changed).
import crypto from "node:crypto";
import fs from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { input, safeErrors } from "./private-log.mjs";

safeErrors();
const MODE = input("mode") === "copy" ? "copy" : "dry-run", write = MODE === "copy";
const WANT = input("students").split(/[\s,]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
const TEACHER_EMAIL = "drumhof.gent@gmail.com", TEACHING = process.env.TEACHING_FOLDER || "1W1yRtPu-28xz4G61serCNUW7EluqpnMg";
const MAX_BYTES = 15e6, CHUNK = 900000;
const GROOVES = JSON.parse(fs.readFileSync(new URL("./drive-grooves.json", import.meta.url), "utf8"));
if (!WANT.length) { console.log("No students given (input 'students', e.g. bram, or all)."); process.exit(1); }
if (!process.env.NEW_SERVICE_ACCOUNT) { console.log("Missing secret FIREBASE_SERVICE_ACCOUNT: nothing done."); process.exit(1); }
const SA = JSON.parse(process.env.NEW_SERVICE_ACCOUNT);
const app = initializeApp({ credential: cert(SA) });
const db = getFirestore(app), auth = getAuth(app);

// ---- Drive (REST with a service-account token) ----
let token = null, tokenAt = 0;
async function driveToken() {
  if (token && Date.now() - tokenAt < 45 * 60e3) return token;
  const now = Math.floor(Date.now() / 1000), b = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = b({ alg: "RS256", typ: "JWT" }) + "." + b({ iss: SA.client_email, scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 });
  const jwt = unsigned + "." + crypto.sign("RSA-SHA256", Buffer.from(unsigned), SA.private_key).toString("base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
  if (!r.ok) throw new Error("Drive sign-in failed: " + r.status + " " + (await r.text()).slice(0, 200));
  token = (await r.json()).access_token; tokenAt = Date.now();
  return token;
}
async function drive(path, params = {}, raw = false) {
  const u = new URL("https://www.googleapis.com/drive/v3/" + path);
  Object.entries(Object.assign({ supportsAllDrives: "true" }, params)).forEach(([k, v]) => u.searchParams.set(k, v));
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(u, { headers: { authorization: "Bearer " + await driveToken() } });
    if (r.ok) return raw ? Buffer.from(await r.arrayBuffer()) : r.json();
    const text = await r.text();
    if ((r.status === 429 || r.status >= 500) && attempt < 4) { await new Promise(ok => setTimeout(ok, 2000 * (attempt + 1))); continue; }
    if (/accessNotConfigured|has not been used|is disabled/.test(text)) {
      console.log("The Google Drive API is off for the Practime Google Cloud project: turn it on (see migrate/README.md), then run again.");
      process.exit(1);
    }
    throw Object.assign(new Error(`Drive ${r.status}: ${text.slice(0, 200)}`), { status: r.status });
  }
}
async function children(folderId) {
  const out = [];
  let pageToken;
  do {
    const p = { q: `'${folderId}' in parents and trashed = false`, fields: "nextPageToken,files(id,name,mimeType,size,createdTime)",
      pageSize: "1000", includeItemsFromAllDrives: "true" };
    if (pageToken) p.pageToken = pageToken;
    const r = await drive("files", p);
    out.push(...r.files);
    pageToken = r.nextPageToken;
  } while (pageToken);
  return out.sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));
}
const FOLDER = "application/vnd.google-apps.folder", GDOC = "application/vnd.google-apps.document";
const download = f => f.mimeType === GDOC ? drive(`files/${f.id}/export`, { mimeType: "application/pdf" }, true) : drive(`files/${f.id}`, { alt: "media" }, true);

// ---- names, dates, titles ----
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const dateOf = name => {
  const m = String(name).match(/(?:^|[^\d])(\d{2})_(\d{2})_(\d{2})(?![\d])/);
  if (!m) return null;
  const [, y, mo, d] = m;
  return +mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31 ? `20${y}-${mo}-${d}` : null;
};
const isPlan = name => /\.txt$/i.test(name) && /(^|[^a-z])(plan|planles|les|lesplan)([^a-z]|$)/i.test(name.replace(/\.txt$/i, "").replace(/_/g, " ")) && !/groove|link|notitie/i.test(name);
// "Tanne_25_08_26_SnareErtussen_GreenDayRefrein.pdf" → "Snare Ertussen · Green Day Refrein"
function topic(name, student) {
  let s = name.replace(/\.[a-z0-9]+$/i, "");
  if (student && norm(s).startsWith(norm(student) + "_")) s = s.slice(student.length + 1);
  s = s.replace(/^\d{2}_\d{2}_\d{2}_?/, "").replace(/_\d{2}_\d{2}_\d{2}(?=_|$)/, "");
  const parts = s.split(/[_]+/).filter(Boolean).map(p => p.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2"));
  return parts.join(" · ") || name;
}
function grooveQuery(link) {
  let q = String(link || "").trim();
  const i = q.indexOf("?");
  if (i >= 0) q = q.slice(i + 1);
  q = q.replace(/#.*$/, "").replace(/\\&/g, "&").replace(/\s+$/, "");
  return /(^|&)(H|S|K|T\d|Measures|TimeSig)=/.test(q) ? q : null;
}
const isImage = f => /^image\/(jpeg|png|webp|gif)$/.test(f.mimeType);
const isPdf = f => f.mimeType === "application/pdf" || /\.pdf$/i.test(f.name);
const isText = f => f.mimeType === "text/plain" || /\.txt$/i.test(f.name);

// all usable files under a folder, each with the date of its lesson
async function collect(folderId, folderDate, out, path) {
  for (const f of await children(folderId)) {
    if (f.mimeType === FOLDER) { await collect(f.id, dateOf(f.name) || folderDate, out, path + f.name + "/"); continue; }
    out.push(Object.assign(f, { path: path + f.name, date: folderDate || dateOf(f.name) || String(f.createdTime || "").slice(0, 10) }));
  }
  return out;
}

// one lesson's files → homework doc (without the uploads) + the files to upload
function lesson(date, files, student, warn) {
  const exercises = [], notes = [], uploads = [], topics = [], seen = new Set();
  for (const f of [...files.filter(f => !isText(f)), ...files.filter(isText)]) {
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    const where = `${date || "no date"}, file ${seen.size}`;   // not its name: the log is public
    if (isText(f)) {
      if (isPlan(f.name)) { warn.push(`${where}: lesson plan, left out`); continue; }
      const lines = String(f.text || "").replace(/\\([&!*_#-])/g, "$1").split(/\r?\n/).map(l => l.trim());
      let k = 0;
      for (const l of lines) {
        const q = /^https?:\/\//.test(l) && grooveQuery(l);
        if (q) { k++; exercises.push({ kind: "groove", groove: q, title: k > 1 ? `Drumsheet groove ${k}` : "Drumsheet groove" }); }
        else if (l) notes.push(l);
      }
      continue;
    }
    if (!isPdf(f) && !isImage(f) && f.mimeType !== GDOC) { warn.push(`${where}: ${f.mimeType} isn't imported`); continue; }
    const size = +f.size || 0, title = topic(f.name, student);
    const g = GROOVES[f.id];
    if (size > MAX_BYTES) warn.push(`${where}: ${Math.round(size / 1e6)} MB, too big to attach${g && g.grooves && g.grooves.length ? "; only its grooves come along" : ", left out"}`);
    const file = size > MAX_BYTES ? null : { id: "drive-" + f.id, src: f, name: f.mimeType === GDOC ? f.name + ".pdf" : f.name,
      mime: f.mimeType === GDOC ? "application/pdf" : f.mimeType };
    if (file) uploads.push(file);
    const files = file ? [{ id: `hw~SID~${file.id}`, name: file.name, mime: file.mime }] : null;
    const grooves = g && Array.isArray(g.grooves) ? g.grooves.map(x => Object.assign({}, x, { q: grooveQuery(x.url) })).filter(x => x.q) : [];
    if (isPdf(f) && !g && file) warn.push(`${where}: not in drive-grooves.json, attached without grooves`);
    if (g && g.note) notes.push(g.note);
    if (grooves.length || files) topics.push(title);
    if (!grooves.length) { if (files) exercises.push({ kind: "oefening", title, files }); continue; }
    grooves.forEach((x, i) => exercises.push(Object.assign({ kind: "groove", groove: x.q, title: x.title || title }, i === 0 && files ? { files } : {})));
  }
  if (!exercises.length) return null;
  const title = ([...new Set(topics)].join(" · ") || "Huiswerk").slice(0, 90);
  const doc = { date, title, notes: [...new Set(notes)], exercises, updated: Date.parse(date) || 1, migratedFrom: "drive" };
  return { doc, uploads };
}

console.log(`Mode: ${MODE}\n`);
let teacher;
try { teacher = await auth.getUserByEmail(TEACHER_EMAIL); }
catch (e) { console.log(`The teacher account isn't in Practime yet: sign in there once first.`); process.exit(1); }
const entries = (await db.collection("students").where("teacher", "==", teacher.uid).get()).docs;
const byName = {};
for (const e of entries) {
  const first = norm(String(e.get("name") || "").split(/\s+/)[0]);
  if (first) (byName[first] = byName[first] || []).push(e);
}

let top;
try { top = await children(TEACHING); }
catch (e) {
  if (e.status === 404 || e.status === 403) { console.log("Can't open the Teaching folder: share it (Viewer) with the e-mail in FIREBASE_SERVICE_ACCOUNT (see migrate/README.md)."); process.exit(1); }
  throw e;
}
// student → their files (folder contents + loose files named after them)
const perStudent = {};
const folderNames = top.filter(f => f.mimeType === FOLDER).map(f => f.name);
for (const f of top) {
  if (f.mimeType === FOLDER) { (perStudent[f.name] = perStudent[f.name] || []).push({ folder: f }); continue; }
  if (!isPdf(f) && !isImage(f) && !isText(f) && f.mimeType !== GDOC) continue;
  const who = folderNames.find(n => norm(f.name).startsWith(norm(n) + "_")) || (f.name.match(/^([A-ZÀ-Ý][A-Za-zÀ-ÿ]+)_/) || [])[1];
  if (who) (perStudent[who] = perStudent[who] || []).push({ file: f });
}
const names = Object.keys(perStudent).sort((a, b) => a.localeCompare(b, "nl"));
const pick = WANT.includes("all") ? names : names.filter(n => WANT.includes(norm(n)));
WANT.filter(w => w !== "all" && !names.some(n => norm(n) === w)).forEach(w => console.log(`- name ${WANT.indexOf(w) + 1} in the input: no folder or files with that name in Teaching`));
const label = name => `folder ${names.indexOf(name) + 1}`;   // its place in Teaching, alphabetical: the log is public
const unmatched = [];

for (const name of pick) {
  const match = byName[norm(name)] || [];
  if (match.length !== 1) { unmatched.push(`${label(name)} (${match.length ? match.length + " Practime students with that first name" : "no Practime student with that first name"})`); continue; }
  const sid = match[0].id, warn = [], stats = { homework: 0, kept: 0, exercises: 0, grooves: 0, files: 0, filesKept: 0, bytes: 0 };
  const files = [];
  for (const it of perStudent[name]) {
    if (it.folder) await collect(it.folder.id, dateOf(it.folder.name), files, it.folder.name + "/");
    else files.push(Object.assign(it.file, { path: it.file.name, date: dateOf(it.file.name) || String(it.file.createdTime || "").slice(0, 10) }));
  }
  for (const f of files.filter(f => isText(f) && !isPlan(f.name))) f.text = (await drive(`files/${f.id}`, { alt: "media" }, true)).toString("utf8");
  const byDate = {};
  files.forEach(f => (byDate[f.date] = byDate[f.date] || []).push(f));
  for (const date of Object.keys(byDate).sort()) {
    const l = lesson(date, byDate[date], name, warn);
    if (!l) continue;
    const ref = db.doc(`students/${sid}/homework/drive-${date}`);
    if ((await ref.get()).exists) { stats.kept++; continue; }
    for (const u of l.uploads) {
      const fref = db.doc(`students/${sid}/files/${u.id}`);
      if ((await fref.get()).exists) { stats.filesKept++; continue; }
      stats.files++; stats.bytes += +u.src.size || 0;
      if (!write) continue;
      const b64 = (await download(u.src)).toString("base64"), n = Math.ceil(b64.length / CHUNK);
      for (let i = 0; i < n; i++) await db.doc(`students/${sid}/files/${u.id}/chunks/${i}`).set({ d: b64.slice(i * CHUNK, (i + 1) * CHUNK) });
      await fref.set({ name: u.name, mime: u.mime, size: Math.round(b64.length * .75), chunks: n, at: Date.now() });
    }
    l.doc.exercises.forEach(x => { if (x.files) x.files = x.files.map(f => Object.assign({}, f, { id: f.id.replace("~SID~", `~${sid}~`) })); });
    stats.homework++; stats.exercises += l.doc.exercises.length; stats.grooves += l.doc.exercises.filter(x => x.kind === "groove").length;
    if (write) await ref.set(l.doc);
  }
  console.log(`- ${label(name)}: ${stats.homework} lessons added${stats.kept ? ` (+${stats.kept} already there)` : ""}, ${stats.exercises} exercises ` +
    `(${stats.grooves} Drumsheet grooves), ${stats.files} files (${(stats.bytes / 1e6).toFixed(1)} MB)${stats.filesKept ? ` (+${stats.filesKept} already there)` : ""}`);
  warn.forEach(w => console.log("    note: " + w));
}
if (unmatched.length) console.log(`\nNot imported, folders numbered in alphabetical order (match them by giving the Practime student the same first name as the Drive folder):\n  ` + unmatched.join("\n  "));
console.log("\n" + (write ? "Imported. Drive is unchanged." : "Dry run: nothing written."));
