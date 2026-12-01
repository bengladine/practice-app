// One-time move of the guitar app's users from drumhof.com/gitaar (Firebase project drumhof-a1836) to Practime
// (practice-app-503d7). Run by .github/workflows/migrate-gitaar.yml, see README.md.
//   MODE=dry-run  only reports what it would do (default)
//   MODE=copy     copies; safe to run again (never overwrites or deletes anything)
// Needs OLD_SERVICE_ACCOUNT (drumhof-a1836) and NEW_SERVICE_ACCOUNT (practice-app-503d7).
//
// Firebase user ids differ per project. A user who never signed in to Practime is created there with their OLD id
// and their Google account linked, so signing in with Google on practime.app lands on the same id and finds the data.
// A user who already has a Practime account keeps it; the old data is added to their folder.
// Copied: gitaar/<uid> (+ songs, files/chunks, any other subcollection), gitaarAccess/*, gitaarInvites/*.
// Never overwritten: a doc that already exists in Practime is skipped (counted as "kept"); streak days are merged.
// The log of a public repo is public: e-mail addresses are shown masked.
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const MODE = process.env.MODE === "copy" ? "copy" : "dry-run";
const need = k => { const v = process.env[k]; if (!v) { console.log(`Missing secret ${k}: nothing done.`); process.exit(1); } return JSON.parse(v); };
const oldApp = initializeApp({ credential: cert(need("OLD_SERVICE_ACCOUNT")) }, "old");
const newApp = initializeApp({ credential: cert(need("NEW_SERVICE_ACCOUNT")) }, "new");
const oldDb = getFirestore(oldApp), newDb = getFirestore(newApp), oldAuth = getAuth(oldApp), newAuth = getAuth(newApp);
const mask = e => (e || "?").replace(/^(.)[^@]*(@.).*?(\.[^.]+)$/, "$1***$2***$3");
const write = MODE === "copy";

// Copies a doc's subcollections (deepest first) and then the doc itself, skipping what already exists.
// Files: chunks are copied before the file doc, like the app does, so a half copy never looks complete.
async function copyTree(from, to, stats, isRoot) {
  for (const col of await from.listCollections()) {
    for (const d of (await col.get()).docs) {
      await copyTree(d.ref, to.collection(col.id).doc(d.id), stats, false);
      const kind = col.id === "chunks" ? "chunks" : col.id;
      stats[kind] = stats[kind] || { copy: 0, kept: 0 };
      if ((await to.collection(col.id).doc(d.id).get()).exists) stats[kind].kept++;
      else { stats[kind].copy++; if (write) await to.collection(col.id).doc(d.id).set(d.data()); }
    }
  }
  if (!isRoot) return;
  // the user's own doc (streak days, settings): merge, keep what Practime already has, add up the days
  const o = await from.get(), n = await to.get();
  if (!o.exists) return;
  const od = o.data(), nd = n.exists ? n.data() : {};
  const merged = Object.assign({}, od, nd);
  if (od.days || nd.days) merged.days = [...new Set([...(od.days || []), ...(nd.days || [])])].sort();
  stats.meta = n.exists ? "merged" : "copied";
  if (write) await to.set(merged);
}

console.log(`Mode: ${MODE}\n`);
const users = await oldDb.collection("gitaar").listDocuments();
let problems = 0;
for (const ref of users) {
  let au;
  try { au = await oldAuth.getUser(ref.id); }
  catch (e) { console.log(`- ${ref.id}: no account in the old project, skipped`); problems++; continue; }
  const google = au.providerData.filter(p => p.providerId === "google.com");
  let target = ref.id, how;
  try { target = (await newAuth.getUserByEmail(au.email)).uid; how = target === ref.id ? "already moved" : "has a Practime account"; }
  catch (e) {
    if (e.code !== "auth/user-not-found") throw e;
    if (!google.length) { console.log(`- ${mask(au.email)}: not a Google account, skipped`); problems++; continue; }
    let taken = false;
    try { await newAuth.getUser(ref.id); taken = true; } catch (e2) { if (e2.code !== "auth/user-not-found") throw e2; }
    if (taken) { console.log(`- ${mask(au.email)}: id already used by someone else in Practime, skipped`); problems++; continue; }
    how = "new in Practime (same id)";
    if (write) {
      const r = await newAuth.importUsers([{
        uid: ref.id, email: au.email, emailVerified: au.emailVerified, displayName: au.displayName, photoURL: au.photoURL,
        providerData: google.map(p => ({ uid: p.uid, providerId: p.providerId, email: p.email, displayName: p.displayName, photoURL: p.photoURL }))
      }]);
      if (r.failureCount) { console.log(`- ${mask(au.email)}: account import failed: ${r.errors[0].error.message}`); problems++; continue; }
    }
  }
  const stats = {};
  await copyTree(ref, newDb.collection("gitaar").doc(target), stats, true);
  const parts = Object.entries(stats).filter(([k]) => k !== "meta").map(([k, v]) => `${k} ${v.copy} copy${v.kept ? ` / ${v.kept} kept` : ""}`);
  console.log(`- ${mask(au.email)}: ${how}; ${stats.meta ? "days " + stats.meta + "; " : ""}${parts.join(", ") || "no songs or files"}`);
}

// access list and invite links (an old invite link still works: drumhof.com/gitaar forwards with ?invite=)
for (const name of ["gitaarAccess", "gitaarInvites"]) {
  let copy = 0, kept = 0;
  for (const d of (await oldDb.collection(name).get()).docs) {
    if ((await newDb.collection(name).doc(d.id).get()).exists) kept++;
    else { copy++; if (write) await newDb.collection(name).doc(d.id).set(d.data()); }
  }
  console.log(`${name}: ${copy} copy, ${kept} already there`);
}
console.log(`\n${users.length} users, ${problems} skipped. ${write ? "Copied." : "Dry run: nothing written."}`);
