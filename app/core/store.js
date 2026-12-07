import { firebaseConfig } from "../firebase-config.js";
import { exampleSong } from "../main.js";
import { overlay } from "../screens/forms.js";
import { APP_NAME } from "./brand.js";
import { el, toast } from "./dom.js";
import { meta, reload, songs } from "./state.js";
import { teachersBox } from "../screens/teacher-invite.js";

const FB = "https://www.gstatic.com/firebasejs/10.14.1/";
// ================= storage =================
// Firebase: private/_gitaar (streak days), private/_gitaar/songs/<id>,
// private/_gitaar/files/<id> {name, mime, size, chunks} + /chunks/<n> {d: base64 piece} (Firestore docs max 1 MB).
// The existing rule "match /private/{document=**}" already allows only Ben's account.
// ?demo keeps everything in this browser instead (files in IndexedDB).
const CHUNK = 900000;
let store, user = null;

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("gitaar-demo", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbDo(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction("files", mode), req = fn(tx.objectStore("files"));
    tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error);
  });
}
function demoStore() {
  const K = "gitaar-demo";
  const read = () => { try { return JSON.parse(localStorage.getItem(K)) || null; } catch (e) { return null; } };
  const write = d => { try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) {} };
  let d = read();
  if (!d) { d = { meta: { days: [] }, songs: { voorbeeld: exampleSong(),
    "am-pent": { kind: "toonladder", root: "A", type: "pentmin", pos: "1", title: "A pentatonisch mineur · positie 1", created: 2, updated: 2, sections: { main: { pin: true } } },
    "g-c-d": { kind: "akkoorden", chords: ["G", "C", "D"], beats: 4, title: "G – C – D wisselen", created: 3, updated: 3, sections: { main: {} } } } }; write(d); }
  return {
    async load() { return { meta: d.meta, songs: Object.entries(d.songs).map(([id, s]) => Object.assign({ id }, s)) }; },
    async saveSong(id, s) { d.songs[id] = Object.assign({}, d.songs[id], s); write(d); },
    async patchSection(id, key, sec) { const s = d.songs[id]; s.sections = s.sections || {}; s.sections[key] = sec; write(d); },
    async deleteSong(id) { delete d.songs[id]; write(d); },
    async saveMeta(m) { d.meta = Object.assign({}, d.meta, m); write(d); },
    async putFile(fid, meta, b64) { await idbDo("readwrite", s => s.put(Object.assign({ data: b64 }, meta), fid)); },
    async getFile(fid) { return idbDo("readonly", s => s.get(fid)); },
    async deleteFile(fid) { await idbDo("readwrite", s => s.delete(fid)); },
    // requests ("Mis je iets?"): in the demo they stay in this browser; nobody answers them
    async listRequests() { return Object.entries(d.requests || {}).map(([id, r]) => Object.assign({ id }, r)); },
    async saveRequest(id, r) { d.requests = d.requests || {}; d.requests[id] = Object.assign({}, d.requests[id], r); write(d); },
    // ideas board: in the demo a few examples and your votes stay in this browser (d.admin = true shows the owner's tools)
    isAdmin() { return !!d.admin; },
    async listSuggestions() {
      if (!d.suggestions) { d.suggestions = DEMO_IDEAS(); write(d); }
      return Object.entries(d.suggestions).filter(([, x]) => x.approved || d.admin).map(([id, x]) => Object.assign({ id, voted: !!(d.votes || {})[id] }, x));
    },
    async vote(sid, on) {
      d.votes = d.votes || {}; const x = d.suggestions[sid];
      if (!!d.votes[sid] === on) return;
      if (on) d.votes[sid] = true; else delete d.votes[sid];
      x.votes = (x.votes || 0) + (on ? 1 : -1); write(d);
    },
    async saveSuggestion(sid, patch) { d.suggestions[sid] = Object.assign({}, d.suggestions[sid], patch); write(d); },
    async addSuggestion(x) { const sid = "s" + Date.now().toString(36); d.suggestions[sid] = Object.assign({ votes: 0, reply: "", created: Date.now() }, x); write(d); return sid; },
    async deleteSuggestion(sid) { delete d.suggestions[sid]; write(d); }
  };
}
const DEMO_IDEAS = () => ({
  d1: { title: "Ritmedictee voor drums", body: "Een maat horen en dan het ritme kiezen of meetikken.", instrument: "drums", status: "planned", approved: true, votes: 7, reply: "Komt na de piano.", created: 1 },
  d2: { title: "Vingerzetting bij piano-toonladders", body: "Vingernummers voor beide handen bij elke toonladder.", instrument: "piano", status: "open", approved: true, votes: 4, reply: "", created: 2 },
  d3: { title: "Bereik van je stem meten", body: "Zo laag en zo hoog mogelijk zingen, en dan weet de app je stemsoort.", instrument: "voice", status: "open", approved: true, votes: 3, reply: "", created: 3 },
  d4: { title: "Snelheidstraining in de Drumsheet-oefeningen", body: "Het tempo vanzelf laten oplopen, ook bij grooves en rudimenten.", instrument: "drums", status: "done", approved: true, votes: 5, reply: "Staat erin!", created: 4 }
});
// Data lives in gitaar/<uid> (one folder per person; meta = the folder doc, plus songs/ and files/).
// Who may use the app: the teacher, and everyone with a doc gitaarAccess/<e-mail> (the teacher adds them in 👥 Delen).
// Before the new rules are published, the teacher's data is still read from the old place private/_gitaar.
const OWNER = "drumhof.gent@gmail.com";
const LEGACY = ["private", "_gitaar"];
const RULES_BLOCK = `    // Guitar app (drumhof.com/gitaar): everyone has their own folder.
    // Who may use it: the teacher, people the teacher added, and people who signed in via an invite link.
    function gitaarAllowed() {
      return request.auth != null && request.auth.token.email_verified == true
        && (isTeacher() || exists(/databases/$(database)/documents/gitaarAccess/$(request.auth.token.email.lower())));
    }
    match /gitaar/{uid}/{document=**} {
      allow read, write: if gitaarAllowed() && request.auth.uid == uid;
    }
    match /gitaarAccess/{email} {
      allow get: if request.auth != null && request.auth.token.email.lower() == email;
      // joining with an invite link: only for your own e-mail, and only with a link that still exists
      allow create: if request.auth != null && request.auth.token.email_verified == true
        && request.auth.token.email.lower() == email
        && request.resource.data.keys().hasOnly(["added", "invite"])
        && request.resource.data.invite is string
        && exists(/databases/$(database)/documents/gitaarInvites/$(request.resource.data.invite));
      allow read, write: if isTeacher();
    }
    match /gitaarInvites/{code} {
      allow read, write: if isTeacher();
    }`;
const inviteCode = (() => {
  const q = new URLSearchParams(location.search).get("invite");
  try { if (q) localStorage.setItem("gitaar-invite", q); return q || localStorage.getItem("gitaar-invite"); } catch (e) { return q; }
})();
const randomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, "0")).join("").slice(0, 20);
async function firebaseStore() {
  const { initializeApp } = await import(FB + "firebase-app.js");
  const A = await import(FB + "firebase-auth.js");
  const F = await import(FB + "firebase-firestore.js");
  const fbApp = initializeApp(firebaseConfig);
  const auth = A.getAuth(fbApp);
  // offline copy of songs and PDFs on this device, so practising works without internet too
  // After loading ever got stuck on this phone ("gitaar-nocache"), keep no offline copy: that copy is the usual culprit.
  let db, noCache = false;
  try { noCache = !!localStorage.getItem("gitaar-nocache"); } catch (e) {}
  try { db = noCache ? F.getFirestore(fbApp) : F.initializeFirestore(fbApp, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch (e) { db = F.getFirestore(fbApp); }
  // tests on this computer: ?emu talks to the Firebase emulators (Firestore :8080, Auth :9099) instead of the real project
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has("emu")) {
    F.connectFirestoreEmulator(db, "127.0.0.1", 8080);
    A.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  }
  const st = { auth, A, F, db, base: null, legacy: false };
  const metaRef = () => F.doc(db, ...st.base);
  const songs = () => F.collection(db, ...st.base, "songs");
  const fileRef = fid => F.doc(db, ...st.base, "files", fid);
  const chunkCol = fid => F.collection(db, ...st.base, "files", fid, "chunks");
  return Object.assign(st, {
    async load() {
      // Firebase normally answers in a second. If it doesn't (bad connection), use the copy on this phone.
      const server = Promise.all([F.getDoc(metaRef()), F.getDocs(songs())]);
      let res = await Promise.race([server, new Promise(r => setTimeout(() => r(null), 9000))]);
      if (!res) {
        window.__step = "offline kopie lezen";
        try { localStorage.setItem("gitaar-nocache", "1"); } catch (e) {}
        res = await Promise.all([F.getDocFromCache(metaRef()).catch(() => ({ exists: () => false })), F.getDocsFromCache(songs())]);
        setTimeout(() => toast("Geen verbinding met Firebase: je ziet de laatst opgeslagen versie.", 4000), 300);
        server.then(() => reload()).catch(() => {});     // refresh once Firebase answers after all
      }
      const [m, s] = res;
      return { meta: m.exists() ? m.data() : { days: [] }, songs: s.docs.map(x => Object.assign({ id: x.id }, x.data())) };
    },
    async saveSong(id, s) { await F.setDoc(F.doc(songs(), id), s, { merge: true }); },
    async patchSection(id, key, sec) { await F.updateDoc(F.doc(songs(), id), { ["sections." + key]: sec, updated: Date.now() }); },
    async deleteSong(id) { await F.deleteDoc(F.doc(songs(), id)); },
    async saveMeta(m) { await F.setDoc(metaRef(), m, { merge: true }); },
    // requests ("Mis je iets?") live in your own folder: gitaar/<uid>/requests/<id> (the existing rules cover it);
    // the agent (agent/, a GitHub Action with an admin key) reads the new ones and writes its answer back
    async listRequests() { const q = await F.getDocs(F.collection(db, ...st.base, "requests")); return q.docs.map(x => Object.assign({ id: x.id }, x.data())); },
    async saveRequest(id, r) { await F.setDoc(F.doc(db, ...st.base, "requests", id), r, { merge: true }); },
    // ideas board: suggestions/<id> (+ votes/<uid>), see firestore.rules. The rules only allow queries they can prove,
    // so: the approved ones + your own (two queries), or everything for the owner.
    isAdmin() { return (st.auth.currentUser && (st.auth.currentUser.email || "").toLowerCase()) === OWNER; },
    async listSuggestions() {
      const col = F.collection(db, "suggestions"), uid = st.auth.currentUser && st.auth.currentUser.uid;
      const snaps = this.isAdmin() ? [await F.getDocs(col)]
        : await Promise.all([F.getDocs(F.query(col, F.where("approved", "==", true))), F.getDocs(F.query(col, F.where("uid", "==", uid)))]);
      const byId = {};
      snaps.forEach(q => q.docs.forEach(x => { byId[x.id] = Object.assign({ id: x.id }, x.data()); }));
      const list = Object.values(byId);
      list.forEach(x => { if (x.created && x.created.toMillis) x.created = x.created.toMillis(); });
      // which ones you voted for: one small read per approved idea (the board is small)
      await Promise.all(list.filter(x => x.approved).map(async x => {
        try { x.voted = (await F.getDoc(F.doc(col, x.id, "votes", uid))).exists(); } catch (e) { x.voted = false; }
      }));
      return list;
    },
    async vote(sid, on) {
      const ref = F.doc(db, "suggestions", sid), v = F.doc(db, "suggestions", sid, "votes", st.auth.currentUser.uid), b = F.writeBatch(db);
      if (on) b.set(v, { created: Date.now() }); else b.delete(v);
      b.update(ref, { votes: F.increment(on ? 1 : -1) });
      await b.commit();
    },
    async saveSuggestion(sid, patch) { await F.updateDoc(F.doc(db, "suggestions", sid), patch); },
    async addSuggestion(x) {
      const ref = await F.addDoc(F.collection(db, "suggestions"), Object.assign({ votes: 0, reply: "", uid: st.auth.currentUser.uid, created: F.serverTimestamp() }, x));
      return ref.id;
    },
    async deleteSuggestion(sid) { await F.deleteDoc(F.doc(db, "suggestions", sid)); },
    async putFile(fid, meta, b64, onProgress) {
      const n = Math.ceil(b64.length / CHUNK);
      for (let i = 0; i < n; i++) {
        await F.setDoc(F.doc(chunkCol(fid), String(i)), { d: b64.slice(i * CHUNK, (i + 1) * CHUNK) });
        onProgress && onProgress((i + 1) / n);
      }
      await F.setDoc(fileRef(fid), Object.assign({ chunks: n, at: Date.now() }, meta));   // last: only complete files count
    },
    async getFile(fid) {
      const m = await F.getDoc(fileRef(fid));
      if (!m.exists()) return null;
      const cs = await F.getDocs(chunkCol(fid));
      const parts = cs.docs.sort((a, b) => +a.id - +b.id).map(c => c.data().d);
      return Object.assign({ data: parts.join("") }, m.data());
    },
    async deleteFile(fid) {
      const cs = await F.getDocs(chunkCol(fid));
      await Promise.all(cs.docs.map(c => F.deleteDoc(c.ref)));
      await F.deleteDoc(fileRef(fid));
    },
    // Pick the folder for this account: "ok" | "rules" (teacher, new rules not published yet) | "denied"
    async open(u, joined) {
      const mine = ["gitaar", u.uid];
      try { await F.getDoc(F.doc(db, ...mine)); st.base = mine; st.legacy = false; }
      catch (e) {
        if (e.code !== "permission-denied") throw e;
        try { await F.getDoc(F.doc(db, ...LEGACY)); st.base = LEGACY; st.legacy = true; return "rules"; }
        catch (e2) { if (e2.code !== "permission-denied") throw e2; }
        // no access yet: came in with an invite link? then join with it
        if (inviteCode && !joined) {
          try {
            await F.setDoc(F.doc(db, "gitaarAccess", (u.email || "").toLowerCase()), { added: Date.now(), invite: inviteCode });
            try { localStorage.removeItem("gitaar-invite"); } catch (e3) {}
            st.joined = true;
            return this.open(u, true);
          } catch (e3) { st.badInvite = true; }
        }
        return "denied";
      }
      if (inviteCode) { try { localStorage.removeItem("gitaar-invite"); } catch (e) {} }
      if (/[?&]invite=/.test(location.search)) history.replaceState(history.state, "", location.pathname + location.hash);
      // the teacher's data still in the old place? move it once (copy, check, then remove the old copy)
      try { await migrateLegacy(st, mine); } catch (e) { if (e.code !== "permission-denied") console.warn("verhuizen:", e); }
      return "ok";
    }
  });
}
async function migrateLegacy(st, to) {
  const { F, db } = st;
  const old = await F.getDocs(F.collection(db, ...LEGACY, "songs"));
  const oldMeta = await F.getDoc(F.doc(db, ...LEGACY));
  if (!old.docs.length && !oldMeta.exists()) return;
  const t = toast("Je gitaardata verhuizen naar de nieuwe plek…", 60000);
  const oldFiles = await F.getDocs(F.collection(db, ...LEGACY, "files"));
  // 1. copy
  await F.setDoc(F.doc(db, ...to), Object.assign({}, oldMeta.exists() ? oldMeta.data() : {}, { movedAt: Date.now() }), { merge: true });
  for (const d of old.docs) await F.setDoc(F.doc(db, ...to, "songs", d.id), d.data());
  for (const fdoc of oldFiles.docs) {
    const ch = await F.getDocs(F.collection(db, ...LEGACY, "files", fdoc.id, "chunks"));
    for (const c of ch.docs) await F.setDoc(F.doc(db, ...to, "files", fdoc.id, "chunks", c.id), c.data());
    await F.setDoc(F.doc(db, ...to, "files", fdoc.id), fdoc.data());
  }
  // 2. check: everything is there
  const nowSongs = await F.getDocs(F.collection(db, ...to, "songs"));
  const nowFiles = await F.getDocs(F.collection(db, ...to, "files"));
  const ids = new Set(nowSongs.docs.map(d => d.id)), fids = new Set(nowFiles.docs.map(d => d.id));
  if (!old.docs.every(d => ids.has(d.id)) || !oldFiles.docs.every(d => fids.has(d.id))) { t.remove(); toast("Verhuizen niet volledig gelukt; je oude data blijft staan.", 5000); return; }
  // 3. remove the old copy
  for (const fdoc of oldFiles.docs) {
    const ch = await F.getDocs(F.collection(db, ...LEGACY, "files", fdoc.id, "chunks"));
    for (const c of ch.docs) await F.deleteDoc(c.ref);
    await F.deleteDoc(fdoc.ref);
  }
  for (const d of old.docs) await F.deleteDoc(d.ref);
  if (oldMeta.exists()) await F.deleteDoc(F.doc(db, ...LEGACY));
  t.remove(); toast("✓ Je gitaardata staat nu op de nieuwe plek.", 3500);
}
// 👥 Delen: an invite link (anyone who opens it and signs in gets their own app) + who has access (only the teacher sees this)
async function shareScreen() {
  const { F, db } = store;
  const linkBox = el("div"), list = el("div");
  const input = el("input", { type: "email", placeholder: "naam@gmail.com" });
  const linkFor = code => new URL("./?invite=" + code, location.href).href;
  const send = async url => {
    const msg = "Probeer mijn oefenapp (" + APP_NAME + "): " + url + " – log in met je Google-account, dan krijg je je eigen versie.";
    if (navigator.share) { try { await navigator.share({ title: APP_NAME, text: msg }); return; } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(msg); toast("Bericht met link gekopieerd: plak het in WhatsApp of een mail"); } catch (e) { prompt("Kopieer dit bericht:", msg); }
  };
  const newLink = async (old) => {
    if (old && !confirm("Een nieuwe link maken? De huidige link werkt dan niet meer (wie al binnen is, blijft binnen).")) return;
    try {
      for (const d of old || []) await F.deleteDoc(d.ref);
      await F.setDoc(F.doc(db, "gitaarInvites", randomCode()), { created: Date.now() });
      drawLink();
    } catch (e) { toast("Link maken mislukt: " + (e.code || e.message), 4000); }
  };
  async function drawLink() {
    linkBox.textContent = "";
    let inv = [];
    try { inv = (await F.getDocs(F.collection(db, "gitaarInvites"))).docs; }
    catch (e) { linkBox.append(el("p", { class: "hint" }, "Laden lukt niet (" + (e.code || e.message) + "). Zijn de nieuwe Firebase-regels gepubliceerd?")); return; }
    if (!inv.length) {
      linkBox.append(el("p", { class: "hint", style: "margin:0 0 8px" }, "Nog geen uitnodigingslink."),
        el("button", { class: "primary", onclick: () => newLink() }, "🔗 Uitnodigingslink maken"));
      return;
    }
    const url = linkFor(inv[0].id);
    linkBox.append(el("div", { class: "invite" }, url),
      el("div", { class: "row" }, el("button", { class: "primary", onclick: () => send(url) }, "📤 Link versturen"),
        el("button", { class: "small ghost", onclick: () => newLink(inv) }, "Nieuwe link maken")));
  }
  async function drawPeople() {
    list.textContent = "";
    let docs = [];
    try { docs = (await F.getDocs(F.collection(db, "gitaarAccess"))).docs; } catch (e) { return; }
    if (!docs.length) list.append(el("p", { class: "hint", style: "margin:0" }, "Nog niemand."));
    docs.forEach(d => list.append(el("div", { class: "pdrow" },
      el("div", { class: "grow" }, d.id, el("div", { class: "hint", style: "margin:0" }, (d.data().invite ? "via de link" : "toegevoegd") + (d.data().added ? " · " + new Date(d.data().added).toLocaleDateString("nl-BE") : ""))),
      el("button", { class: "small ghost", onclick: async () => {
        if (!confirm(d.id + " geen toegang meer geven? (De liedjes blijven bewaard.)")) return;
        await F.deleteDoc(F.doc(db, "gitaarAccess", d.id)); drawPeople();
      } }, "✕"))));
  }
  const add = async () => {
    const em = input.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return toast("Dat lijkt geen e-mailadres");
    try { await F.setDoc(F.doc(db, "gitaarAccess", em), { added: Date.now() }); input.value = ""; drawPeople(); toast("✓ " + em + " mag de app gebruiken"); }
    catch (e) { toast("Toevoegen mislukt: " + (e.code || e.message), 4000); }
  };
  const ov = overlay("👥 Delen",
    el("p", { class: "hint", style: "margin-top:0" }, "Stuur deze link naar je broer of vrienden. Wie hem opent en inlogt met Google, krijgt een eigen, lege app. " +
      "Jij ziet hun liedjes niet, zij de jouwe niet. Zonder de link komt niemand binnen."),
    linkBox,
    el("p", { class: "label" }, "Wie heeft toegang"), list,
    el("details", { style: "margin-top:12px" }, el("summary", { class: "hint", style: "cursor:pointer" }, "Of iemand toevoegen met e-mailadres"),
      el("div", { class: "row", style: "flex-wrap:nowrap" }, input, el("button", { class: "small primary", onclick: add }, "+"))),
    el("p", { class: "label" }, "Leraren"), teachersBox(),
    el("div", { class: "row" }, el("a", { class: "btn", href: "#/pilot", onclick: () => ov.remove() }, "📊 Pilotcijfers"),
      el("button", { onclick: () => ov.remove() }, "Sluiten")));
  drawLink(); drawPeople();
}
// shown to the teacher while the new rules aren't published yet
function rulesCard() {
  const box = el("textarea", { class: "rules", readonly: true }); box.value = RULES_BLOCK;
  return el("section", { class: "card", style: "border:2px solid var(--pin)" },
    el("p", { class: "label", style: "margin-top:0;color:#a33b1c" }, "Nog één stap: Firebase-regels"),
    el("p", { style: "margin:0 0 8px" }, "Om de app te kunnen delen, krijgt elke gebruiker een eigen map. Plak dit blok in Firebase → Firestore → Rules, " +
      "net vóór de laatste twee }, en druk op Publish. Daarna verhuist je data vanzelf."),
    box,
    el("div", { class: "row" }, el("button", { class: "small", onclick: async () => { try { await navigator.clipboard.writeText(RULES_BLOCK); toast("Gekopieerd"); } catch (e) { box.select(); } } }, "📋 Kopiëren"),
      el("button", { class: "small", onclick: () => location.reload() }, "Gedaan, opnieuw laden")));
}

// file <-> base64; photos are shrunk to max 1800 px JPEG first (a phone photo is often 4+ MB)
const readB64 = blob => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1]); r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
async function shrinkImage(file) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return file;
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b || file), "image/jpeg", 0.85));
}
const fileCache = {};
async function fileBytes(fid) {
  if (!fileCache[fid]) fileCache[fid] = store.getFile(fid).then(f => {
    if (!f) throw new Error("bestand niet gevonden");
    const bin = atob(f.data), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return { mime: f.mime, bytes: u };
  });
  try { return await fileCache[fid]; } catch (e) { delete fileCache[fid]; throw e; }
}


export function setStore(v) { return (store = v); }
export function setUser(v) { return (user = v); }

export { CHUNK, FB, LEGACY, OWNER, RULES_BLOCK, demoStore, fileBytes, fileCache, firebaseStore, idb, idbDo, inviteCode, migrateLegacy, randomCode, readB64, rulesCard, shareScreen, shrinkImage, store, user };
