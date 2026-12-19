import { OWNER, store, user } from "./store.js";

// ================= your data: download it, or delete your account =================
// GDPR (privacy page: app/privacy/): everyone can take their data with them and remove their account themselves.
// What belongs to you (see firestore.rules):
//   gitaar/<uid>                  meta (streak, goals, settings), songs/, files/<fid>/chunks/, requests/, devices/
//   library/<id> with uid = you   what you shared in the exercise library
//   students/<sid>, student = you your progress, your questions and recordings to your teacher; the entry itself is the
//                                 teacher's: you leave it (student: "left"), so the link can't be used again
//   students/<sid>, teacher = you your students' entries and everything under them (they lose that homework)
//   teachers/<uid>, gitaarAccess/<email>  your teacher status and your access
//   the Firebase sign-in account, and on this device: localStorage and the recordings (IndexedDB)
// Not here: votes/"fits"/reports you gave on others' library items and ideas (a counter + your user id, which means
// nothing once the account is gone) and ideas you sent (the owner removes those on request, see the privacy page).
// The owner's account can't be deleted from the app (it holds the app's settings).

const F = () => store.F;
const db = () => store.db;
const docs = async (...p) => (await F().getDocs(F().collection(db(), ...p))).docs;
const where = (c, k, v) => F().getDocs(F().query(F().collection(db(), c), F().where(k, "==", v))).then(q => q.docs);
const del = r => F().deleteDoc(r);
const delAll = async list => { for (let i = 0; i < list.length; i += 50) await Promise.all(list.slice(i, i + 50).map(d => del(d.ref))); };
const data = d => Object.assign({ id: d.id }, d.data());

const isOwnerAccount = () => !!user && (user.email || "").toLowerCase() === OWNER;

// ---- download: one JSON file with everything stored under your account (files as base64, like they're stored) ----
async function exportData() {
  const base = store.base || ["gitaar", user.uid];
  const meta = await F().getDoc(F().doc(db(), ...base));
  const out = { app: "Practime", exported: new Date().toISOString(), account: { email: user.email, name: user.displayName || null },
    meta: meta.exists() ? meta.data() : null, songs: [], files: [], requests: [], agenda: [], library: [], asStudent: [], asTeacher: [] };
  out.songs = (await docs(...base, "songs")).map(data);
  out.requests = (await docs(...base, "requests")).map(data);
  out.agenda = (await docs(...base, "agenda").catch(() => [])).map(data);
  for (const f of await docs(...base, "files")) {
    const chunks = (await docs(...base, "files", f.id, "chunks")).sort((a, b) => +a.id - +b.id).map(c => c.data().d || "");
    out.files.push(Object.assign(data(f), { base64: chunks.join("") }));
  }
  out.library = (await where("library", "uid", user.uid).catch(() => [])).map(data);
  for (const s of await where("students", "student", user.uid).catch(() => [])) {
    out.asStudent.push(Object.assign(data(s), {
      homework: (await docs("students", s.id, "homework")).map(data),
      progress: (await docs("students", s.id, "progress")).map(data),
      messages: (await docs("students", s.id, "messages")).map(data),
      pilotWeeks: await F().getDoc(F().doc(db(), "pilotWeeks", s.id)).then(d => d.exists() ? d.data() : null).catch(() => null) }));
  }
  for (const s of await where("students", "teacher", user.uid).catch(() => [])) {
    out.asTeacher.push(Object.assign(data(s), {
      homework: (await docs("students", s.id, "homework")).map(data),
      progress: (await docs("students", s.id, "progress")).map(data),
      messages: (await docs("students", s.id, "messages")).map(data),
      ledger: (await docs("students", s.id, "ledger")).map(data),
      teacher: (await docs("students", s.id, "teacher")).map(data) }));
  }
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "practime-" + new Date().toISOString().slice(0, 10) + ".json" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---- delete ----
// Firebase only deletes a sign-in account that signed in recently; ask Google again first if it's been a while.
// Returns false when that didn't work (e-mail link accounts: sign out and in again).
async function freshSignIn() {
  const u = store.auth.currentUser;
  const last = Date.parse(u.metadata && u.metadata.lastSignInTime || 0);
  if (Date.now() - last < 4 * 60 * 1000) return true;
  if (!u.providerData.some(p => p.providerId === "google.com")) return false;
  const p = new store.A.GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account", login_hint: u.email || "" });
  try { await store.A.reauthenticateWithPopup(u, p); return true; } catch (e) { return false; }
}

async function deleteStudentEntry(sid) {          // as the teacher: the entry and everything under it
  for (const f of await docs("students", sid, "files")) { await delAll(await docs("students", sid, "files", f.id, "chunks")); await del(f.ref); }
  for (const c of ["homework", "progress", "messages", "clips", "ledger", "teacher"]) await delAll(await docs("students", sid, c));
  await del(F().doc(db(), "pilotWeeks", sid)).catch(() => {});   // before the entry: the rules look it up
  await del(F().doc(db(), "students", sid));
}
async function leaveTeacher(sid) {                // as the student: your part, then leave the entry
  await delAll(await docs("students", sid, "progress"));
  const mine = d => d.data().from === "student";
  await delAll((await docs("students", sid, "messages")).filter(mine));
  await delAll((await docs("students", sid, "clips")).filter(mine));
  await del(F().doc(db(), "pilotWeeks", sid)).catch(() => {});
  await F().updateDoc(F().doc(db(), "students", sid), { student: "left", left: Date.now() });
}

// step(text) reports progress. Throws on a failure; what was deleted stays deleted, and running it again finishes it.
async function deleteAccount(step = () => {}) {
  if (isOwnerAccount()) throw new Error("owner");
  const u = store.auth.currentUser, uid = u.uid, email = (u.email || "").toLowerCase();
  step("Je leerlingen");
  for (const s of await where("students", "teacher", uid).catch(() => [])) await deleteStudentEntry(s.id);
  step("Je lessen bij je leraar");
  for (const s of await where("students", "student", uid).catch(() => [])) await leaveTeacher(s.id);
  step("Wat je deelde in de bibliotheek");
  await delAll(await where("library", "uid", uid).catch(() => []));
  step("Je liedjes en oefeningen");
  const base = ["gitaar", uid];
  for (const f of await docs(...base, "files")) { await delAll(await docs(...base, "files", f.id, "chunks")); await del(f.ref); }
  for (const c of ["songs", "requests", "devices", "agenda"]) await delAll(await docs(...base, c));
  await del(F().doc(db(), ...base));
  step("Je toegang");
  await del(F().doc(db(), "teachers", uid)).catch(() => {});
  if (email) await del(F().doc(db(), "gitaarAccess", email)).catch(() => {});
  step("Op dit toestel");
  await clearDevice();
  step("Je account");
  await store.A.deleteUser(u);
}

async function clearDevice() {
  try { localStorage.clear(); } catch (e) {}
  try { sessionStorage.clear(); } catch (e) {}
  for (const name of ["pa-recordings", "gitaar-demo"]) {
    await new Promise(res => { try { const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => res(); } catch (e) { res(); } });
  }
}

export { deleteAccount, exportData, freshSignIn, isOwnerAccount };
