// Copy one person's own practice data from one Practime account to another (both in practice-app-503d7).
// Run by .github/workflows/copy-account.yml, see README.md.
//   FROM, TO  the two Google e-mail addresses
//   MODE      dry-run (default: only reports) | copy
// Copied: gitaar/<from> (songs, files + chunks, any other subcollection) into gitaar/<to>, plus the streak days,
// routines and instruments from the account's own doc.
// Not copied: devices (reminders belong to a phone and an account: turn them on again in the new account) and
// requests ("Mis je iets?": they stay with the account that asked). Teacher things (students, ledger, teachers/)
// aren't in gitaar/<uid> and stay where they are. The old account isn't changed: nothing is deleted there.
// Safe to run again: docs that already exist in the new account are kept. The new account gets app access
// (gitaarAccess/<e-mail>) if it hasn't got it. The log of a public repo is public: addresses are shown masked.
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const MODE = process.env.MODE === "copy" ? "copy" : "dry-run", write = MODE === "copy";
const SKIP = new Set(["devices", "requests"]);
const mask = e => (e || "?").replace(/^(.)[^@]*(@.).*?(\.[^.]+)$/, "$1***$2***$3");
const FROM = (process.env.FROM || "").trim().toLowerCase(), TO = (process.env.TO || "").trim().toLowerCase();
if (!process.env.NEW_SERVICE_ACCOUNT) { console.log("Missing secret FIREBASE_SERVICE_ACCOUNT: nothing done."); process.exit(1); }
if (!FROM || !TO || FROM === TO) { console.log("Give two different e-mail addresses (from and to)."); process.exit(1); }
const app = initializeApp({ credential: cert(JSON.parse(process.env.NEW_SERVICE_ACCOUNT)) });
const db = getFirestore(app), auth = getAuth(app);

async function uidOf(email, what) {
  try { return (await auth.getUserByEmail(email)).uid; }
  catch (e) {
    if (e.code !== "auth/user-not-found") throw e;
    console.log(`${what} ${mask(email)} has no Practime account.` + (what === "To" ? " Sign in once on practime.app with it, then run this again." : ""));
    process.exit(1);
  }
}
const from = await uidOf(FROM, "From"), to = await uidOf(TO, "To");

// subcollections first (deepest first, so file chunks land before the file doc), then the user's own doc
const stats = {};
async function copyTree(src, dst, depth) {
  for (const col of await src.listCollections()) {
    if (depth === 0 && SKIP.has(col.id)) { stats["skipped " + col.id] = (await col.get()).size; continue; }
    for (const d of (await col.get()).docs) {
      const target = dst.collection(col.id).doc(d.id);
      await copyTree(d.ref, target, depth + 1);
      const s = stats[col.id] = stats[col.id] || { copy: 0, kept: 0 };
      if ((await target.get()).exists) s.kept++;
      else { s.copy++; if (write) await target.set(d.data()); }
    }
  }
}
const src = db.collection("gitaar").doc(from), dst = db.collection("gitaar").doc(to);
await copyTree(src, dst, 0);
// own doc (streak days, instruments, settings): what the new account already has wins, the days are added up
const o = await src.get(), n = await dst.get();
if (o.exists) {
  const od = o.data(), nd = n.exists ? n.data() : {};
  const merged = Object.assign({}, od, nd);
  if (od.days || nd.days) merged.days = [...new Set([...(od.days || []), ...(nd.days || [])])].sort();
  if (od.instruments || nd.instruments) merged.instruments = [...new Set([...(nd.instruments || []), ...(od.instruments || [])])];
  if (od.routines || nd.routines) {   // routines live here too (screens/routine.js): add the ones the new account lacks
    const have = new Set((nd.routines || []).map(r => r.id));
    merged.routines = (nd.routines || []).concat((od.routines || []).filter(r => !have.has(r.id)));
  }
  console.log(`Own settings: ${n.exists ? "merged" : "copied"} (${(merged.days || []).length} streak days, ${(merged.routines || []).length} routines)`);
  if (write) await dst.set(merged);
}
for (const [k, v] of Object.entries(stats))
  console.log(typeof v === "number" ? `${k}: ${v} (not copied)` : `${k}: ${v.copy} copy${v.kept ? `, ${v.kept} already there` : ""}`);
const access = db.collection("gitaarAccess").doc(TO);
if (!(await access.get()).exists) { console.log(`App access for ${mask(TO)}: added`); if (write) await access.set({ added: Date.now() }); }
console.log(`\n${mask(FROM)} → ${mask(TO)}. ${write ? "Copied. Reload the app in the new account." : "Dry run: nothing written."}`);
