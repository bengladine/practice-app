// Put the curated drum beats (library-beats.json) in the public library, shared by the owner as "Ben".
// Run by .github/workflows/migrate-library.yml:  MODE  dry-run (default: only lists) | copy
// The beats were picked from the grooves read out of the teaching PDFs (drive-grooves.json): no beats from real songs,
// no doubles; split, named, levelled and tagged, with title and description in the five languages (i18n).
// Each beat gets its own fixed id library/beat-<slug>, so running it again adds nothing twice and never touches an
// item that is already there (votes, reports and your own edits stay). Remove a beat from the JSON before the copy
// to leave it out.
import fs from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const MODE = process.env.MODE === "copy" ? "copy" : "dry-run", write = MODE === "copy";
const OWNER_EMAIL = "drumhof.gent@gmail.com";
const BEATS = JSON.parse(fs.readFileSync(new URL("./library-beats.json", import.meta.url), "utf8"));
if (!process.env.NEW_SERVICE_ACCOUNT) { console.log("Missing secret FIREBASE_SERVICE_ACCOUNT: nothing done."); process.exit(1); }
const app = initializeApp({ credential: cert(JSON.parse(process.env.NEW_SERVICE_ACCOUNT)) });
const db = getFirestore(app);

// the same limits the app and firestore.rules hold a library item to
function check(b) {
  const bad = [];
  if (!(b.title.length >= 3 && b.title.length <= 80)) bad.push("title");
  if (b.desc.length > 1000) bad.push("desc");
  if (!["easy", "medium", "hard"].includes(b.level)) bad.push("level");
  if (b.tags.length > 6) bad.push("tags");
  const bars = +((b.groove.match(/(?:^|&)Measures=(\d+)/) || [])[1] || 0);
  if (!bars || bars > 8) bad.push("bars");
  for (const [l, t] of Object.entries(b.i18n || {})) if (!["en", "fr", "es", "de"].includes(l) || !(t.title.length >= 3 && t.title.length <= 80)) bad.push("i18n." + l);
  return bad;
}

const uid = (await getAuth(app).getUserByEmail(OWNER_EMAIL)).uid;
const open = (await db.doc("libraryConfig/main").get()).data();
console.log(`${MODE}: ${BEATS.length} beats for the library, shared by ${OWNER_EMAIL}. Library open for everyone: ${open && open.open ? "yes" : "no (only you and your teachers see it)"}`);
let added = 0, there = 0, wrong = 0;
for (const b of BEATS) {
  const bad = check(b);
  const id = "beat-" + b.slug, ref = db.doc("library/" + id);
  const line = `${b.proven ? "★" : " "} ${b.level.padEnd(6)} ${b.title}  [${b.tags.join(", ")}]`;
  if (bad.length) { wrong++; console.log("✗ " + line + "  NOT OK: " + bad.join(", ")); continue; }
  if ((await ref.get()).exists) { there++; console.log("= " + line + "  (already in the library)"); continue; }
  console.log("+ " + line);
  if (!write) { added++; continue; }
  const now = Date.now();
  await ref.set({
    type: "item", kind: "groove", instrument: "drums", level: b.level, tags: b.tags, title: b.title, desc: b.desc,
    author: "Ben", item: { kind: "groove", groove: b.groove, bpm: b.bpm }, i18n: b.i18n, uid,
    shelf: b.proven ? "proven" : "new", helped: 0, down: 0, fit: { easy: 0, right: 0, hard: 0 }, reports: 0, hidden: false,
    created: now + BEATS.indexOf(b), updated: now
  });
  added++;
}
console.log(`\n${write ? "Added" : "Would add"} ${added}; already there ${there}; not OK ${wrong}. ★ = on Bewezen.`);
if (!write) console.log("Nothing written (dry-run). Run again with mode copy to add them.");
process.exit(wrong ? 1 : 0);
