// Tests for ../firestore.rules: the exercise library, and that the existing collections still work.
// Run: npm install, then npm test (starts the Firestore emulator; needs Java).
import { after, before, beforeEach, describe, test } from "node:test";
const expect = ok => { if (!ok) throw new Error("expectation failed"); };
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { deleteDoc, doc, getDoc, getDocs, collection, increment, query, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";

const OWNER = "drumhof.gent@gmail.com";
let env;
const as = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true }).firestore();
let owner, ann, bob, cas, tea, stranger;

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-practice", firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    for (const e of ["ann@x.be", "bob@x.be", "cas@x.be", "tea@x.be"]) await setDoc(doc(db, "gitaarAccess", e), { added: 1 });
    await setDoc(doc(db, "teachers", "tea"), { added: 1 });
    await setDoc(doc(db, "gitaarInvites", "code1"), { created: 1 });
  });
  owner = as("own", OWNER); ann = as("ann", "ann@x.be"); bob = as("bob", "bob@x.be"); cas = as("cas", "cas@x.be");
  tea = as("tea", "tea@x.be"); stranger = as("str", "str@x.be");
});

const ITEM = (uid, extra = {}) => Object.assign({
  type: "item", title: "Paradiddle", desc: "", instrument: "drums", kind: "rudiment", level: "easy", tags: ["rudiment"], author: "Ann",
  item: { kind: "rudiment", rud: "paradiddle", kick: false, bpm: 90 }, uid, shelf: "new", helped: 0,
  fit: { easy: 0, right: 0, hard: 0 }, reports: 0, hidden: false, created: 1, updated: 1 }, extra);
const today = () => Math.floor(Date.now() / 86400000);
const quotaOf = async uid => { let q = null; await env.withSecurityRulesDisabled(async c => { q = (await getDoc(doc(c.firestore(), "libraryQuota", uid))).data() || null; }); return q; };
// share an item the way the apps do: the item and your count for today in one write. n = the count to write
// (default: one more than now)
const share = async (db, uid, id, data, n) => {
  const q = await quotaOf(uid), b = writeBatch(db);
  b.set(doc(db, "library", id), data);
  b.set(doc(db, "libraryQuota", uid), { day: today(), n: n ?? ((q && q.day === today() ? q.n : 0) + 1) });
  return b.commit();
};
const put = (id, data) => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "library", id), data));
const vote = (db, id, uid, on) => { const b = writeBatch(db); if (on) b.set(doc(db, "library", id, "votes", uid), { created: 1 }); else b.delete(doc(db, "library", id, "votes", uid)); b.update(doc(db, "library", id), { helped: increment(on ? 1 : -1) }); return b.commit(); };
// 👍 / 👎: v = "up" | "down" | null (take it back), prev = your vote before; the counters move together with it
const thumb = (db, id, uid, v, prev, extra = {}) => {
  const b = writeBatch(db), r = doc(db, "library", id, "votes", uid), p = {};
  if (v) b.set(r, { created: 1, v }); else b.delete(r);
  const d = k => (v === k ? 1 : 0) - (prev === k ? 1 : 0);
  if (d("up")) p.helped = increment(d("up"));
  if (d("down")) p.down = increment(d("down"));
  b.update(doc(db, "library", id), Object.assign(p, extra));
  return b.commit();
};
const fit = (db, id, uid, v, prev) => { const b = writeBatch(db); b.set(doc(db, "library", id, "fits", uid), { v, at: 1 }); const p = { ["fit." + v]: increment(1) }; if (prev) p["fit." + prev] = increment(-1); b.update(doc(db, "library", id), p); return b.commit(); };
// n = the number of reports after this one (the 3rd hides it)
const report = (db, id, uid, n) => { const b = writeBatch(db); b.set(doc(db, "library", id, "reports", uid), { reason: "song", at: 1 }); b.update(doc(db, "library", id), { reports: increment(1), hidden: n >= 3 }); return b.commit(); };
const open = v => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "libraryConfig", "main"), { open: v }));
const anon = () => env.unauthenticatedContext().firestore();

describe("existing collections keep working", () => {
  test("own folder only", async () => {
    await assertSucceeds(setDoc(doc(ann, "gitaar", "ann", "songs", "s1"), { title: "x" }));
    await assertSucceeds(getDoc(doc(ann, "gitaar", "ann", "songs", "s1")));
    await assertFails(getDoc(doc(bob, "gitaar", "ann", "songs", "s1")));
    // open to everyone with a verified e-mail; not without one, and never someone else's folder
    await assertSucceeds(setDoc(doc(stranger, "gitaar", "str"), { days: [] }));
    await assertFails(setDoc(doc(env.authenticatedContext("nv", { email: "nv@x.be", email_verified: false }).firestore(), "gitaar", "nv"), { days: [] }));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), "gitaar", "anon"), { days: [] }));
    await assertFails(setDoc(doc(stranger, "gitaar", "ann"), { days: [] }));
    await assertSucceeds(setDoc(doc(owner, "gitaar", "own"), { days: [] }));
  });
  test("joining with an invite link", async () => {
    await assertSucceeds(setDoc(doc(stranger, "gitaarAccess", "str@x.be"), { added: 1, invite: "code1" }));
    await assertFails(setDoc(doc(as("z", "z@x.be"), "gitaarAccess", "z@x.be"), { added: 1, invite: "nope" }));
  });
  test("ideas board votes", async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "suggestions", "i1"), { title: "Idee", approved: true, votes: 0, uid: "own" }));
    const b = writeBatch(ann); b.set(doc(ann, "suggestions", "i1", "votes", "ann"), { created: 1 }); b.update(doc(ann, "suggestions", "i1"), { votes: increment(1) });
    await assertSucceeds(b.commit());
    await assertSucceeds(getDocs(query(collection(ann, "suggestions"), where("approved", "==", true))));
  });
  test("teacher and student", async () => {
    await assertSucceeds(setDoc(doc(tea, "students", "st1"), { teacher: "tea", student: null, name: "Bob" }));
    await assertSucceeds(updateDoc(doc(bob, "students", "st1"), { student: "bob", joined: 1 }));
    await assertSucceeds(setDoc(doc(bob, "students", "st1", "progress", "p"), { x: 1 }));
    await assertFails(getDoc(doc(cas, "students", "st1")));
  });
});

describe("library: sharing", () => {
  test("a written riff (kind riff) is an item; its author changes it", async () => {
    const riff = Object.assign(ITEM("ann"), { kind: "riff", instrument: "bass", item: { kind: "riff", ins: "bass", bars: 2, count: 4, unit: 4, notes: "0.3.0.2 2.3.3.2", tuning: "basdropd" } });
    await assertSucceeds(share(ann, "ann", "riff1", riff));
    await assertSucceeds(updateDoc(doc(ann, "library", "riff1"), { item: Object.assign({}, riff.item, { notes: "0.3.5.2" }), updated: 2 }));
    await assertFails(updateDoc(doc(bob, "library", "riff1"), { title: "Mine now" }));
  });
  test("anyone signed in shares on the New shelf", async () => {
    await assertSucceeds(share(ann, "ann", "a", ITEM("ann")));
    await assertSucceeds(share(stranger, "str", "s", ITEM("str")));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), "library", "x"), ITEM("x")));
  });
  test("not as someone else, not with counters, not straight to Proven", async () => {
    await assertFails(share(ann, "ann", "a", ITEM("bob")));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { helped: 5 })));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { reports: -3 })));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { fit: { easy: 9, right: 0, hard: 0 } })));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { hidden: true })));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { shelf: "proven" })));
  });
  test("only what the app can build", async () => {
    await assertFails(share(ann, "ann", "a", ITEM("ann", { type: "pdf" })));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { files: [{ id: "x" }] })));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { title: "x".repeat(81) })));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { instrument: "banjo" })));
    await assertFails(share(ann, "ann", "a", ITEM("ann", { type: "theory", theory: { text: "x".repeat(3001) } })));
    await assertSucceeds(share(ann, "ann", "t", ITEM("ann", { type: "theory", kind: null, item: null, theory: { text: "De kwintencirkel…", abc: "X:1\nK:C\nCDEF|" } })));
    await assertSucceeds(share(ann, "ann", "r", ITEM("ann", { type: "routine", kind: null, item: null, routine: { steps: [{ label: "Opwarmen", min: 5 }] } })));
    await assertFails(share(ann, "ann", "r2", ITEM("ann", { type: "routine", kind: null, item: null, routine: { steps: [] } })));
  });
  test("curators put an item on Proven straight away", async () => {
    await assertSucceeds(share(owner, "own", "o", ITEM("own", { shelf: "proven" })));
    await assertSucceeds(share(tea, "tea", "t", ITEM("tea", { shelf: "proven" })));
    await put("a", ITEM("ann"));
    await assertFails(updateDoc(doc(bob, "library", "a"), { shelf: "proven" }));
    await assertFails(updateDoc(doc(ann, "library", "a"), { shelf: "proven" }));
    await assertSucceeds(updateDoc(doc(tea, "library", "a"), { shelf: "proven" }));
    await assertFails(updateDoc(doc(tea, "library", "a"), { shelf: "proven", helped: 50 }));
  });
  test("the author edits the content, nobody else does", async () => {
    await put("a", ITEM("ann"));
    await assertSucceeds(updateDoc(doc(ann, "library", "a"), { title: "Paradiddle met accenten", level: "medium", updated: 2 }));
    await assertFails(updateDoc(doc(ann, "library", "a"), { helped: 10 }));
    await assertFails(updateDoc(doc(ann, "library", "a"), { uid: "bob" }));
    await assertFails(updateDoc(doc(bob, "library", "a"), { title: "Van mij" }));
    await assertSucceeds(deleteDoc(doc(ann, "library", "a")));
  });
  test("changing a groove (Drumsheet ✏️, Practime ✏️ Bewerken): notes, level, tags; then the English words", async () => {
    const G = "TimeSig=4/4&Div=16&Tempo=90&Measures=1&H=|x-x-x-x-x-x-x-x-|&S=|----o-------o---|&K=|o-------o-------|";
    await put("g", ITEM("own", { kind: "groove", item: { kind: "groove", groove: G, bpm: 90 }, i18n: { en: { title: "Rock", desc: "" } } }));
    const changed = { kind: "groove", groove: G.replace("Tempo=90", "Tempo=100").replace("o-------o-------", "o-------o-o-----"), bpm: 100 };
    await assertSucceeds(updateDoc(doc(owner, "library", "g"), { level: "hard", tags: ["groove", "rock"], author: "Ben", item: changed, updated: 3 }));
    await assertSucceeds(updateDoc(doc(owner, "library", "g"), { i18n: { en: { title: "Rock with an extra kick", desc: "Feel the 3-and." } } }));
    await assertFails(updateDoc(doc(ann, "library", "g"), { item: changed }));          // not hers
    await put("a", ITEM("ann", { kind: "groove", item: { kind: "groove", groove: G, bpm: 90 } }));
    await assertSucceeds(updateDoc(doc(ann, "library", "a"), { title: "Mijn rock", desc: "", item: changed, updated: 3 }));
  });
  test("a variation says what it was made from (basedOn: an id), and can't change that later", async () => {
    await assertSucceeds(share(ann, "ann", "v1", ITEM("ann", { basedOn: "orig1" })));
    await assertFails(share(bob, "bob", "v2", ITEM("bob", { basedOn: 42 })));
    await assertFails(share(bob, "bob", "v3", ITEM("bob", { basedOn: "x".repeat(41) })));
    await assertFails(updateDoc(doc(ann, "library", "v1"), { basedOn: "other" }));
  });
  test("only the owner adds translations", async () => {
    await put("a", ITEM("ann"));
    const i18n = { en: { title: "Paradiddle with accents", desc: "Slow first." } };
    await assertFails(updateDoc(doc(ann, "library", "a"), { i18n }));
    await assertFails(updateDoc(doc(tea, "library", "a"), { i18n }));
    await assertFails(updateDoc(doc(owner, "library", "a"), { i18n: Object.fromEntries(Array.from({ length: 61 }, (_, i) => ["x" + i, { title: "?" }])) }));
    await assertFails(updateDoc(doc(owner, "library", "a"), { i18n, helped: 9 }));
    await assertSucceeds(updateDoc(doc(owner, "library", "a"), { i18n }));
  });
  test("only the author or the owner deletes", async () => {
    await put("a", ITEM("ann"));
    await assertFails(deleteDoc(doc(bob, "library", "a")));
    await assertFails(deleteDoc(doc(tea, "library", "a")));
    await assertSucceeds(deleteDoc(doc(owner, "library", "a")));
  });
});

describe("library: sharing limit (10 a day)", () => {
  test("the 11th share of the day fails, teachers excepted", async () => {
    for (let i = 1; i <= 10; i++) await assertSucceeds(share(ann, "ann", "a" + i, ITEM("ann")));
    await assertFails(share(ann, "ann", "a11", ITEM("ann")));
    for (let i = 1; i <= 11; i++) await assertSucceeds(share(tea, "tea", "t" + i, ITEM("tea")));
  });
  test("a new day starts at 1 again", async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "libraryQuota", "ann"), { day: today() - 1, n: 10 }));
    await assertSucceeds(share(ann, "ann", "a", ITEM("ann")));
    expect((await quotaOf("ann")).n === 1);
  });
  test("no share without counting it, and the count can't be cheated", async () => {
    await assertFails(setDoc(doc(ann, "library", "a"), ITEM("ann")));                    // item alone
    await assertFails(share(ann, "ann", "a", ITEM("ann"), 0));                             // count not raised
    await assertFails(share(ann, "ann", "a", ITEM("ann"), 5));                             // jumps ahead
    await assertSucceeds(setDoc(doc(ann, "libraryQuota", "ann"), { day: today(), n: 1 })); // counting without an item only costs yourself
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "libraryQuota", "ann"), { day: today(), n: 4 }));
    await assertFails(setDoc(doc(ann, "libraryQuota", "ann"), { day: today(), n: 0 }));   // never lowered
    await assertFails(setDoc(doc(ann, "libraryQuota", "ann"), { day: today() - 1, n: 1 })); // or moved to another day
    await assertFails(deleteDoc(doc(ann, "libraryQuota", "ann")));
    await assertFails(setDoc(doc(bob, "libraryQuota", "ann"), { day: today(), n: 5 }));  // someone else's
    await assertFails(getDoc(doc(bob, "libraryQuota", "ann")));
    await assertSucceeds(getDoc(doc(ann, "libraryQuota", "ann")));
  });
});

describe("library: votes", () => {
  test("one helped-me vote per person, with the counter", async () => {
    await put("a", ITEM("ann"));
    await assertSucceeds(vote(bob, "a", "bob", true));
    await assertFails(vote(bob, "a", "bob", true));
    await assertSucceeds(vote(cas, "a", "cas", true));
    await assertSucceeds(vote(bob, "a", "bob", false));
    await assertFails(vote(bob, "a", "bob", false));
  });
  test("no voting on your own item, no counter without a vote, no vote for someone else", async () => {
    await put("a", ITEM("ann"));
    await assertFails(vote(ann, "a", "ann", true));
    await assertFails(updateDoc(doc(bob, "library", "a"), { helped: increment(1) }));
    await assertFails(updateDoc(doc(bob, "library", "a"), { helped: 5 }));
    await assertFails(vote(bob, "a", "cas", true));
    await assertFails(setDoc(doc(bob, "library", "a", "votes", "bob"), { created: 1 }));
  });
  test("the 5th vote may put it on Bewezen, an earlier one may not", async () => {
    await put("a", ITEM("ann", { helped: 3 }));
    const voteUp = (db, uid) => { const b = writeBatch(db); b.set(doc(db, "library", "a", "votes", uid), { created: 1 }); b.update(doc(db, "library", "a"), { helped: increment(1), shelf: "proven" }); return b.commit(); };
    await assertFails(voteUp(bob, "bob"));                       // 4 votes
    await assertSucceeds(vote(bob, "a", "bob", true));
    await assertSucceeds(voteUp(cas, "cas"));                    // 5 votes
    await assertFails(updateDoc(doc(cas, "library", "a"), { shelf: "new" }));
  });
  test("👍 or 👎, switch or take back: both counters follow exactly", async () => {
    await put("a", ITEM("ann"));
    await assertSucceeds(thumb(bob, "a", "bob", "down", null));
    await assertFails(thumb(bob, "a", "bob", "down", "down"));                       // the same vote again
    await assertSucceeds(thumb(bob, "a", "bob", "up", "down"));                      // switch: 👎 −1, 👍 +1
    await assertSucceeds(thumb(bob, "a", "bob", null, "up"));                        // take back
    await assertSucceeds(thumb(cas, "a", "cas", "down", null));
    await assertFails(thumb(ann, "a", "ann", "down", null));                         // not on your own
    await assertFails(thumb(tea, "a", "tea", "down", null, { down: 3 }));            // wrong count
    await assertFails(setDoc(doc(tea, "library", "a", "votes", "tea"), { created: 1, v: "meh" }));
    let d;
    await env.withSecurityRulesDisabled(async c => { d = (await getDoc(doc(c.firestore(), "library", "a"))).data(); });
    if (d.helped !== 0 || d.down !== 1) throw new Error("counters " + JSON.stringify(d));
  });
  test("a vote from before 👎 (no v) is a 👍 and can still be taken back", async () => {
    await put("a", ITEM("ann"));
    await assertSucceeds(vote(bob, "a", "bob", true));
    await assertSucceeds(thumb(bob, "a", "bob", "down", "up"));
  });
  test("Bewezen at a score (👍 − 👎) of 5, not before", async () => {
    await put("a", ITEM("ann", { helped: 5, down: 2 }));
    await assertFails(thumb(bob, "a", "bob", "up", null, { shelf: "proven" }));      // 6 − 2 = 4
    await assertSucceeds(thumb(bob, "a", "bob", "up", null));
    await assertSucceeds(thumb(cas, "a", "cas", "up", null, { shelf: "proven" }));   // 7 − 2 = 5
  });
  test("you can read your own vote only", async () => {
    await put("a", ITEM("ann"));
    await vote(bob, "a", "bob", true);
    await assertSucceeds(getDoc(doc(bob, "library", "a", "votes", "bob")));
    await assertFails(getDoc(doc(cas, "library", "a", "votes", "bob")));
  });
});

describe("library: level after practising", () => {
  test("one answer per person, which can change", async () => {
    await put("a", ITEM("ann"));
    await assertSucceeds(fit(bob, "a", "bob", "easy"));
    await assertFails(fit(bob, "a", "bob", "easy"));             // a second first answer
    await assertFails(fit(bob, "a", "bob", "easy", "easy"));     // the same answer again
    await assertSucceeds(fit(bob, "a", "bob", "hard", "easy"));
    await assertFails(fit(bob, "a", "bob", "right", "easy"));    // lying about the previous answer
    await assertFails(updateDoc(doc(cas, "library", "a"), { "fit.hard": increment(5) }));
    await assertFails(fit(cas, "a", "cas", "silly"));
    const d = await getDoc(doc(owner, "library", "a"));
    const f = d.data().fit;
    if (f.easy !== 0 || f.right !== 0 || f.hard !== 1) throw new Error("fit " + JSON.stringify(d.data().fit));
  });
});

describe("library: reports", () => {
  test("three reports hide an item from everyone but its author and the owner", async () => {
    await put("a", ITEM("ann"));
    await assertSucceeds(report(bob, "a", "bob", 1));
    await assertFails(report(bob, "a", "bob", 2));
    await assertFails(report(cas, "a", "cas", 3));               // hidden must match the count
    await assertSucceeds(report(cas, "a", "cas", 2));
    await assertFails(report(tea, "a", "tea", 2));
    await assertSucceeds(report(tea, "a", "tea", 3));
    await assertFails(getDoc(doc(bob, "library", "a")));
    await assertFails(getDoc(doc(tea, "library", "a")));
    await assertSucceeds(getDoc(doc(ann, "library", "a")));
    await assertSucceeds(getDoc(doc(owner, "library", "a")));
    // the browse query must say it only wants what isn't hidden
    await assertFails(getDocs(collection(bob, "library")));
    await assertSucceeds(getDocs(query(collection(bob, "library"), where("reports", "<", 3))));
    await assertSucceeds(getDocs(query(collection(ann, "library"), where("uid", "==", "ann"))));
    await assertSucceeds(getDocs(collection(owner, "library")));
    // the owner looked: back for everyone
    await assertFails(updateDoc(doc(tea, "library", "a"), { reports: 0, hidden: false }));
    await assertFails(updateDoc(doc(owner, "library", "a"), { reports: 0 }));     // still hidden: not allowed half
    await assertSucceeds(updateDoc(doc(owner, "library", "a"), { reports: 0, hidden: false }));
    await assertSucceeds(getDoc(doc(bob, "library", "a")));
    await assertSucceeds(getDocs(collection(owner, "library", "a", "reports")));
    await assertFails(getDocs(collection(bob, "library", "a", "reports")));
  });
  test("a report can't be undone or faked", async () => {
    await put("a", ITEM("ann"));
    await assertFails(updateDoc(doc(bob, "library", "a"), { reports: 3 }));
    await report(bob, "a", "bob", 1);
    await assertFails(deleteDoc(doc(bob, "library", "a", "reports", "bob")));
    await assertFails(updateDoc(doc(bob, "library", "a"), { reports: 0 }));
    await assertFails(updateDoc(doc(bob, "library", "a"), { hidden: true }));
  });
});

describe("library: settings", () => {
  test("everyone reads whether it's open, only the owner switches it", async () => {
    await assertSucceeds(setDoc(doc(owner, "libraryConfig", "main"), { open: true }));
    await assertSucceeds(getDoc(doc(ann, "libraryConfig", "main")));
    await assertSucceeds(getDoc(doc(stranger, "libraryConfig", "main")));
    await assertSucceeds(getDoc(doc(anon(), "libraryConfig", "main")));
    await assertFails(setDoc(doc(tea, "libraryConfig", "main"), { open: false }));
  });
});

describe("library: the public page", () => {
  test("anyone reads everything not hidden once the library is open, nothing else", async () => {
    await put("p", ITEM("own", { shelf: "proven" }));
    await put("n", ITEM("ann"));
    await put("h", ITEM("own", { shelf: "proven", reports: 3, hidden: true }));
    const q = db => query(collection(db, "library"), where("hidden", "==", false));
    await open(false);
    await assertFails(getDoc(doc(anon(), "library", "p")));
    await assertFails(getDocs(q(anon())));
    await open(true);
    await assertSucceeds(getDoc(doc(anon(), "library", "p")));
    await assertSucceeds(getDocs(q(anon())));
    await assertSucceeds(getDocs(q(stranger)));                  // signed in, never invited: like anyone
    await assertSucceeds(getDoc(doc(anon(), "library", "n")));      // New too: 👍/👎 tell you what others thought
    await assertFails(getDoc(doc(anon(), "library", "h")));
    await assertFails(getDocs(collection(anon(), "library")));
    await assertFails(getDocs(query(collection(anon(), "library"), where("shelf", "==", "proven"))));
    await assertSucceeds(getDocs(query(collection(anon(), "library"), where("shelf", "==", "proven"), where("hidden", "==", false))));   // older page
    await assertFails(getDoc(doc(anon(), "library", "p", "votes", "x")));
    await assertFails(updateDoc(doc(anon(), "library", "p"), { title: "Van mij" }));
  });
});

describe("teacher links", () => {
  const redeem = (db, uid, email, code, extra = {}) => { const b = writeBatch(db); b.set(doc(db, "teachers", uid), Object.assign({ name: "Hessel", email, invite: code, added: 1 }, extra)); b.delete(doc(db, "teacherInvites", code)); return b.commit(); };
  test("the owner makes a link, it works once, for yourself", async () => {
    await assertFails(setDoc(doc(tea, "teacherInvites", "t1"), { created: Date.now(), name: "Hessel" }));
    await assertSucceeds(setDoc(doc(owner, "teacherInvites", "t1"), { created: Date.now(), name: "Hessel" }));
    await assertFails(redeem(bob, "cas", "bob@x.be", "t1"));            // someone else's account
    await assertFails(redeem(bob, "bob", "cas@x.be", "t1"));            // someone else's e-mail
    await assertFails(redeem(env.authenticatedContext("nv", { email: "nv@x.be", email_verified: false }).firestore(), "nv", "nv@x.be", "t1"));   // e-mail not verified
    await assertFails(setDoc(doc(bob, "teachers", "bob"), { name: "Bob", email: "bob@x.be", invite: "t1", added: 1 }));   // without using it up
    await assertFails(redeem(bob, "bob", "bob@x.be", "nope"));
    await assertSucceeds(redeem(bob, "bob", "bob@x.be", "t1"));
    await assertSucceeds(setDoc(doc(bob, "students", "s9"), { teacher: "bob", student: null, name: "Leerling" }));   // a teacher now
    await assertFails(redeem(cas, "cas", "cas@x.be", "t1"));            // used up
    await assertSucceeds(deleteDoc(doc(owner, "teachers", "bob")));      // the owner takes it back
    await assertFails(setDoc(doc(bob, "students", "s10"), { teacher: "bob", student: null, name: "Leerling" }));
  });
  test("an old link doesn't work", async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "teacherInvites", "old"), { created: Date.now() - 15 * 86400000, name: "" }));
    await assertFails(redeem(cas, "cas", "cas@x.be", "old"));
  });
  test("a teacher can't make teachers", async () => {
    await assertFails(setDoc(doc(tea, "teachers", "cas"), { added: 1 }));
    await assertFails(getDocs(collection(tea, "teacherInvites")));
  });
});

describe("deleting your account (app/core/erase.js)", () => {
  const joined = async () => {
    await env.withSecurityRulesDisabled(async c => {
      const db = c.firestore();
      await setDoc(doc(db, "students", "st1"), { teacher: "tea", student: "bob", name: "Bob" });
      await setDoc(doc(db, "students", "st1", "progress", "p"), { x: 1 });
      await setDoc(doc(db, "students", "st1", "messages", "m1"), { from: "student", text: "?" });
      await setDoc(doc(db, "students", "st1", "messages", "m2"), { from: "teacher", text: "!" });
    });
  };
  test("your own access and teacher status, nobody else's", async () => {
    await assertFails(deleteDoc(doc(ann, "gitaarAccess", "bob@x.be")));
    await assertSucceeds(deleteDoc(doc(ann, "gitaarAccess", "ann@x.be")));
    await assertFails(deleteDoc(doc(ann, "teachers", "tea")));
    await assertSucceeds(deleteDoc(doc(tea, "teachers", "tea")));
  });
  test("a student removes their progress and their own messages, then leaves for good", async () => {
    await joined();
    await assertSucceeds(deleteDoc(doc(bob, "students", "st1", "progress", "p")));
    await assertSucceeds(deleteDoc(doc(bob, "students", "st1", "messages", "m1")));
    await assertFails(deleteDoc(doc(bob, "students", "st1", "messages", "m2")));
    await assertFails(updateDoc(doc(bob, "students", "st1"), { student: "cas" }));
    await assertFails(updateDoc(doc(bob, "students", "st1"), { student: "left", name: "X" }));
    await assertFails(deleteDoc(doc(bob, "students", "st1")));
    await assertSucceeds(updateDoc(doc(bob, "students", "st1"), { student: "left", left: 1 }));
    // the link can't be used again, and the teacher still has the entry
    await assertFails(updateDoc(doc(cas, "students", "st1"), { student: "cas", joined: 1 }));
    await assertFails(getDoc(doc(bob, "students", "st1")));
    await assertSucceeds(getDoc(doc(tea, "students", "st1")));
  });
  test("someone else can't make a student leave", async () => {
    await joined();
    await assertFails(updateDoc(doc(cas, "students", "st1"), { student: "left", left: 1 }));
    await assertFails(deleteDoc(doc(cas, "students", "st1", "progress", "p")));
  });
});

describe("pilot weeks (core/homework.js, screens/pilot.js)", () => {
  const W = (extra = {}) => Object.assign({ teacher: "tea", joined: 1, opened: ["2026-11-30"], practised: ["2026-11-30"] }, extra);
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "students", "st1"), { teacher: "tea", student: "bob", name: "Bob" }));
  });
  test("the student writes only weeks, for their real teacher", async () => {
    await assertSucceeds(setDoc(doc(bob, "pilotWeeks", "st1"), W()));
    await assertFails(setDoc(doc(bob, "pilotWeeks", "st1"), W({ teacher: "other" })));
    await assertFails(setDoc(doc(bob, "pilotWeeks", "st1"), W({ name: "Bob" })));
    await assertFails(setDoc(doc(bob, "pilotWeeks", "st1"), W({ opened: Array(61).fill("2026-11-30") })));
    await assertFails(setDoc(doc(cas, "pilotWeeks", "st1"), W()));
    await assertFails(setDoc(doc(tea, "pilotWeeks", "st1"), W()));
  });
  test("newer apps add the practice dates and the newest homework's ticks", async () => {
    await assertSucceeds(setDoc(doc(bob, "pilotWeeks", "st1"), W({ days: ["2026-12-01"], hw: { date: "2026-12-01", of: 4, ticked: 2 } })));
    await assertFails(setDoc(doc(bob, "pilotWeeks", "st1"), W({ days: Array(61).fill("2026-12-01") })));
    await assertFails(setDoc(doc(bob, "pilotWeeks", "st1"), W({ hw: { date: "2026-12-01", of: 4, ticked: 2, title: "Les 3" } })));
    await assertFails(setDoc(doc(bob, "pilotWeeks", "st1"), W({ hw: { date: "2026-12-01", of: "4", ticked: 2 } })));
  });
  test("only the owner lists them; the student reads their own", async () => {
    await assertSucceeds(setDoc(doc(bob, "pilotWeeks", "st1"), W()));
    await assertSucceeds(getDocs(collection(owner, "pilotWeeks")));
    await assertFails(getDocs(collection(tea, "pilotWeeks")));
    await assertFails(getDocs(collection(bob, "pilotWeeks")));
    await assertSucceeds(getDoc(doc(bob, "pilotWeeks", "st1")));
    await assertFails(getDoc(doc(cas, "pilotWeeks", "st1")));
  });
  test("student or teacher can delete it (deleting an account or a student)", async () => {
    await assertSucceeds(setDoc(doc(bob, "pilotWeeks", "st1"), W()));
    await assertFails(deleteDoc(doc(cas, "pilotWeeks", "st1")));
    await assertSucceeds(deleteDoc(doc(tea, "pilotWeeks", "st1")));
    await assertSucceeds(setDoc(doc(bob, "pilotWeeks", "st1"), W()));
    await assertSucceeds(deleteDoc(doc(bob, "pilotWeeks", "st1")));
  });
});

describe("teachers who sign up themselves (screens/teacher-signup.js)", () => {
  const SELF = (email, extra = {}) => Object.assign({ name: "Cas", email, self: true, terms: "pilot-2026-12", added: Date.now() }, extra);
  const STUDENT = uid => ({ teacher: uid, student: null, name: "Lea" });
  test("anyone signed in can sign up for themselves, and is then a teacher", async () => {
    await assertFails(setDoc(doc(cas, "students", "s1"), STUDENT("cas")));
    await assertSucceeds(setDoc(doc(cas, "teachers", "cas"), SELF("cas@x.be")));
    await assertSucceeds(getDoc(doc(cas, "teachers", "cas")));
  });
  test("not for someone else, not with another e-mail, not without self or terms, no extra fields", async () => {
    await assertFails(setDoc(doc(cas, "teachers", "bob"), SELF("cas@x.be")));
    await assertFails(setDoc(doc(cas, "teachers", "cas"), SELF("bob@x.be")));
    await assertFails(setDoc(doc(cas, "teachers", "cas"), SELF("cas@x.be", { self: false })));
    await assertFails(setDoc(doc(cas, "teachers", "cas"), { name: "Cas", email: "cas@x.be", self: true, added: 1 }));
    await assertFails(setDoc(doc(cas, "teachers", "cas"), SELF("cas@x.be", { invite: "x" })));
    await assertFails(setDoc(doc(cas, "teachers", "cas"), SELF("cas@x.be", { name: "x".repeat(81) })));
  });
  test("can't change their own entry afterwards (only the owner)", async () => {
    await assertSucceeds(setDoc(doc(cas, "teachers", "cas"), SELF("cas@x.be")));
    await assertFails(updateDoc(doc(cas, "teachers", "cas"), { terms: "x" }));
  });
  test("the owner switches someone off; they can't switch themselves on again or sign up again", async () => {
    await assertSucceeds(setDoc(doc(cas, "teachers", "cas"), SELF("cas@x.be")));
    await assertFails(setDoc(doc(cas, "teacherOff", "cas"), { at: 1 }));
    await assertSucceeds(setDoc(doc(owner, "teacherOff", "cas"), { at: 1 }));
    await assertSucceeds(getDoc(doc(cas, "teacherOff", "cas")));
    await assertFails(getDocs(collection(cas, "teacherOff")));
    await assertFails(deleteDoc(doc(cas, "teacherOff", "cas")));
    await assertFails(setDoc(doc(cas, "students", "s2"), STUDENT("cas")));
    // deleting the entry (as when deleting the account) doesn't let them back in
    await assertSucceeds(deleteDoc(doc(cas, "teachers", "cas")));
    await assertFails(setDoc(doc(cas, "teachers", "cas"), SELF("cas@x.be")));
    // the owner switches them on again
    await assertSucceeds(deleteDoc(doc(owner, "teacherOff", "cas")));
    await assertSucceeds(setDoc(doc(cas, "teachers", "cas"), SELF("cas@x.be")));
    await assertSucceeds(setDoc(doc(cas, "students", "s3"), STUDENT("cas")));
  });
  test("teachers from a teacher link keep working; the owner lists everyone", async () => {
    await assertSucceeds(setDoc(doc(tea, "students", "s4"), STUDENT("tea")));
    await assertSucceeds(getDocs(collection(owner, "teachers")));
    await assertSucceeds(getDocs(collection(owner, "teacherOff")));
    await assertFails(getDocs(collection(tea, "teachers")));
  });
});
