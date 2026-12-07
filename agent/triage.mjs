// Reads new requests from the app (gitaar/<uid>/requests, status "new") and answers each one with Claude.
// Run by .github/workflows/requests-triage.yml, roughly every hour. Needs:
//   ANTHROPIC_API_KEY          Claude API key
//   FIREBASE_SERVICE_ACCOUNT   service account JSON of the Firebase project (admin access, bypasses the rules)
//   GITHUB_TOKEN, GITHUB_REPOSITORY   to open an issue when something must be built
// `run()` takes its connections as arguments, so test/ runs it with fakes (no network, no database).
import Anthropic from "@anthropic-ai/sdk";
import { LANGS, MODEL, OUTPUT_SCHEMA, STATUS_REPLY, SYSTEM, decide, userMessage } from "./lib.mjs";

// perMonth caps the cost: at most 10 calls to Claude per calendar month (UTC), for all users together, retries
// included. At $0.03 to $0.10 a call that's at most about $1. Requests over it wait (status stays "new") until
// next month.
export const LIMITS = { perRun: 10, perUserPer30Days: 3, perMonth: 10, attempts: 3 };
// the owner (same e-mail as OWNER in app/core/store.js) has no per-user limit, to test; the monthly total still counts
export const OWNER = "drumhof.gent@gmail.com";
export const monthKey = now => new Date(now).toISOString().slice(0, 7);

// ---------- Claude ----------
export function claudeAnswerer(client = new Anthropic()) {
  return async (req, items) => {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: "user", content: userMessage(req, items) }],
      output_config: { effort: "high", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
      // a declined request (safety classifiers) is re-run on the recommended fallback model
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default"
    });
    if (response.stop_reason === "refusal") return { decision: "decline", reply: "", refused: true };
    if (response.stop_reason === "max_tokens") throw new Error("answer cut off (max_tokens)");
    const text = response.content.filter(b => b.type === "text").map(b => b.text).join("");
    return JSON.parse(text);
  };
}

// ---------- GitHub ----------
export function githubIssues(token = process.env.GITHUB_TOKEN, repo = process.env.GITHUB_REPOSITORY) {
  const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  let labelReady = false;
  return async ({ title, body }) => {
    if (!labelReady) {
      // the "request" label (422 = it exists already)
      const l = await fetch("https://api.github.com/repos/" + repo + "/labels", { method: "POST", headers,
        body: JSON.stringify({ name: "request", color: "2b7a78", description: "A module requested in the app (agent/)" }) });
      if (!l.ok && l.status !== 422) throw new Error("GitHub label: " + l.status);
      labelReady = true;
    }
    const res = await fetch("https://api.github.com/repos/" + repo + "/issues", {
      method: "POST", headers,
      body: JSON.stringify({ title, body, labels: ["request"] })
    });
    if (!res.ok) throw new Error("GitHub issue: " + res.status + " " + (await res.text()).slice(0, 200));
    const j = await res.json();
    return { number: j.number, url: j.html_url };
  };
}

// ---------- Firestore (admin) ----------
// the app's data: gitaar/<uid> (folder doc), gitaar/<uid>/songs/<id>, gitaar/<uid>/requests/<id>
export async function firestoreDb() {
  const { initializeApp, cert } = await import("firebase-admin/app");
  const { getFirestore, FieldValue } = await import("firebase-admin/firestore");
  const { getAuth } = await import("firebase-admin/auth");
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const fs = getFirestore();
  const users = () => fs.collection("gitaar").listDocuments();
  return {
    async newRequests() {
      const out = [];
      for (const u of await users()) {
        const q = await u.collection("requests").where("status", "==", "new").get();
        q.docs.forEach(d => out.push({ uid: u.id, id: d.id, data: d.data() }));
      }
      return out.sort((a, b) => (a.data.created || 0) - (b.data.created || 0));
    },
    async recentCount(uid, since) {
      const q = await fs.collection("gitaar").doc(uid).collection("requests").where("created", ">=", since).get();
      return q.docs.filter(d => d.data().status !== "new").length;
    },
    async isOwner(uid) {
      try { return ((await getAuth().getUser(uid)).email || "").toLowerCase() === OWNER; } catch (e) { return false; }
    },
    async items(uid) {
      const q = await fs.collection("gitaar").doc(uid).collection("songs").get();
      return q.docs.map(d => itemSummary(d.id, d.data()));
    },
    // calls to Claude this month: agentUsage/<YYYY-MM> {calls}
    async usage(month) { const d = await fs.collection("agentUsage").doc(month).get(); return d.exists ? d.data().calls || 0 : 0; },
    async addUsage(month) { await fs.collection("agentUsage").doc(month).set({ calls: FieldValue.increment(1) }, { merge: true }); },
    // an idea on the board: suggestions/<id> (the author's uid, so they can see it while it waits for approval)
    async addSuggestion(x) { const ref = await fs.collection("suggestions").add(Object.assign({}, x, { created: FieldValue.serverTimestamp() })); return ref.id; },
    async update(uid, id, patch) { await fs.collection("gitaar").doc(uid).collection("requests").doc(id).set(patch, { merge: true }); },
    async byIssue(issue) {
      const out = [];
      for (const u of await users()) {
        const q = await u.collection("requests").where("issue", "==", issue).get();
        q.docs.forEach(d => out.push({ uid: u.id, id: d.id, data: d.data() }));
      }
      return out;
    }
  };
}

// what Claude may see of an item: id, kind, title and part keys (for routine steps)
export function itemSummary(id, s) {
  const parts = [];
  const tab = String(s.tab || "");
  for (const m of tab.matchAll(/^\s*\[([^\]\n]{1,40})\]\s*$/gm)) {
    const key = m[1].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (key && !parts.includes(key)) parts.push(key);
  }
  if (["toonladder", "akkoorden", "noten", "groove", "rudiment", "polyritme", "onafhankelijkheid", "lezen", "gehoor", "pianoladder", "pianoakkoorden", "inzingen", "toonraken", "gehoor-piano", "gehoor-zang", "improviseren", "pedaal", "notenlezen", "bladlezen", "begeleiding"].includes(s.kind)) parts.splice(0, parts.length, "main");
  return { id, kind: s.kind || "liedje", title: String(s.title || "").slice(0, 80), parts: parts.slice(0, 12) };
}

// ---------- one run ----------
export async function run({ db, answer, openIssue, now = Date.now(), log = console.log }) {
  const todo = (await db.newRequests()).slice(0, LIMITS.perRun);
  const month = monthKey(now);
  let used = await db.usage(month);
  log("new requests:", todo.length, "· calls this month:", used + "/" + LIMITS.perMonth);
  for (const r of todo) {
    const req = r.data, lang = LANGS.includes(req.lang) ? req.lang : "nl";
    try {
      if (!(await db.isOwner(r.uid)) && await db.recentCount(r.uid, now - 30 * 864e5) >= LIMITS.perUserPer30Days) {
        await db.update(r.uid, r.id, { status: "limit", reply: STATUS_REPLY.limit[lang], updated: now });
        log(r.id, "→ limit");
        continue;
      }
      if (used >= LIMITS.perMonth) {
        // the monthly budget is spent: leave the rest as "new" for next month
        log("monthly limit reached:", used + "/" + LIMITS.perMonth, "· waiting:", todo.length - todo.indexOf(r));
        break;
      }
      const items = await db.items(r.uid);
      used++;
      await db.addUsage(month);   // counted before the call: a failed call can cost too
      const a = await answer({ text: String(req.text || "").slice(0, 1000), instrument: req.instrument, lang }, items);
      if (a.refused) {
        await db.update(r.uid, r.id, { status: "declined", reply: STATUS_REPLY.declined[lang], updated: now });
        log(r.id, "→ refused");
        continue;
      }
      const { patch, issue, suggestion } = decide(a, req, items, now);
      if (issue) {
        const made = await openIssue(issue);
        patch.issue = made.number;
        patch.issueUrl = made.url;
      }
      if (suggestion) patch.suggestion = await db.addSuggestion(Object.assign({ uid: r.uid }, suggestion, patch.issue ? { issue: patch.issue } : {}));
      await db.update(r.uid, r.id, patch);
      log(r.id, "→", patch.status, a.decision, issue ? "issue #" + patch.issue : "");
    } catch (e) {
      // try again next run, up to LIMITS.attempts times
      const attempts = (req.attempts || 0) + 1;
      await db.update(r.uid, r.id, attempts >= LIMITS.attempts
        ? { status: "error", error: String(e.message || e).slice(0, 300), attempts, updated: now }
        : { attempts, updated: now });
      log(r.id, "→ failed (" + attempts + "):", e.message || e);
    }
  }
}

if (import.meta.url === "file://" + process.argv[1]) {
  const db = await firestoreDb();
  await run({ db, answer: claudeAnswerer(), openIssue: githubIssues() });
}
