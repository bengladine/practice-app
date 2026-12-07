// Sets the status of the request(s) behind a GitHub issue, so the user sees what happens:
//   node status.mjs <issue number> building|ready|declined
// Run by .github/workflows/request-status.yml (issue closed: ready, or declined when not planned). "building" by hand.
import { LANGS, STATUS_REPLY } from "./lib.mjs";
import { firestoreDb } from "./triage.mjs";

export const STATUSES = ["building", "ready", "declined"];

export async function setStatus(db, issue, status, now = Date.now()) {
  if (!STATUSES.includes(status)) throw new Error("unknown status " + status);
  const found = await db.byIssue(issue);
  for (const r of found) {
    // never go back: a request that's ready isn't "building" again because a workflow re-ran
    if (r.data.status === "ready" || r.data.status === "added") continue;
    const lang = LANGS.includes(r.data.lang) ? r.data.lang : "nl";
    await db.update(r.uid, r.id, { status, reply: STATUS_REPLY[status][lang], updated: now });
  }
  return found.length;
}

if (import.meta.url === "file://" + process.argv[1]) {
  const issue = parseInt(process.argv[2], 10), status = process.argv[3];
  if (!issue || !STATUSES.includes(status)) { console.error("usage: node status.mjs <issue> building|ready|declined"); process.exit(2); }
  const n = await setStatus(await firestoreDb(), issue, status);
  console.log("issue #" + issue + " → " + status + " (" + n + " request" + (n === 1 ? "" : "s") + ")");
}
