import { ask, showCopy } from "../core/ask.js";
import { APP_NAME } from "../core/brand.js";
import { el, toast } from "../core/dom.js";
import { randomCode, store } from "../core/store.js";

// ================= teacher links =================
// The owner makes a teacher out of someone with a link (⚙︎ → Delen → Leraren): teacherInvites/<code> {created, name}.
// The link is the normal invite link plus &teacher=<code>, so someone new gets into the app and becomes a teacher in
// one go. On sign-in the app writes teachers/<uid> {name, email, invite, added} and deletes the invite in the same
// batch: the rules allow that once, for your own account, within 14 days (firestore.rules). Taking it back = deleting
// teachers/<uid> (✕ in the list); students they already have stay theirs, they just can't add new ones.
// Teachers can also sign up themselves (screens/teacher-signup.js, self: true). The list below shows everyone, newest
// first, with Aan / Uit: Uit writes teacherOff/<uid> (the rules then treat them as no teacher; they can't undo it).
const KEY = "pa-teacher-invite", DAYS = 14;
const teacherCode = (() => {
  const q = new URLSearchParams(location.search).get("teacher");
  try { if (q) localStorage.setItem(KEY, q); return q || localStorage.getItem(KEY); } catch (e) { return q; }
})();
function forget() {
  try { localStorage.removeItem(KEY); } catch (e) {}
  if (/[?&]teacher=/.test(location.search)) {
    const u = new URL(location.href);
    u.searchParams.delete("teacher");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  }
}

// after signing in (main.js): "ok" = you're a teacher now, "bad" = the link doesn't work (anymore), null = no link
async function redeemTeacherLink(u) {
  if (!teacherCode || !store || !store.F) return null;
  const { F, db } = store;
  try {
    if ((await F.getDoc(F.doc(db, "teachers", u.uid))).exists()) { forget(); return null; }
    const inv = await F.getDoc(F.doc(db, "teacherInvites", teacherCode));
    if (!inv.exists()) { forget(); return "bad"; }
    const b = F.writeBatch(db);
    b.set(F.doc(db, "teachers", u.uid), { name: String(inv.data().name || u.displayName || "").slice(0, 80), email: (u.email || "").toLowerCase(), invite: teacherCode, added: Date.now() });
    b.delete(inv.ref);
    await b.commit();
    forget();
    return "ok";
  } catch (e) { console.warn("leraarlink:", e); forget(); return "bad"; }
}

// the owner, in 👥 Delen: your teachers (✕ = no longer a teacher), open links, and a new link for someone
function teachersBox() {
  const { F, db } = store;
  const box = el("div");
  const name = el("input", { maxlength: 80, placeholder: "Naam, bv. Hessel" });
  const linkFor = async code => {
    // the app's invite link too, so someone without access gets in with the same link
    let inv = (await F.getDocs(F.collection(db, "gitaarInvites"))).docs[0];
    if (!inv) { const c = randomCode(); await F.setDoc(F.doc(db, "gitaarInvites", c), { created: Date.now() }); inv = { id: c }; }
    return new URL("./?invite=" + inv.id + "&teacher=" + code, location.href.split("#")[0].split("?")[0]).href;
  };
  const send = async (code, who) => {
    let url;
    try { url = await linkFor(code); } catch (e) { return toast("Link maken mislukt: " + (e.code || e.message), 4000); }
    const msg = (who ? who + ", " : "") + "word leraar in " + APP_NAME + ": " + url + " – log in met Google of met je e-mailadres. De link werkt één keer, " + DAYS + " dagen lang.";
    if (navigator.share) { try { await navigator.share({ title: APP_NAME, text: msg }); return; } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(msg); toast("Bericht met link gekopieerd: plak het in WhatsApp of een mail"); } catch (e) { showCopy("Kopieer dit bericht:", msg); }
  };
  async function draw() {
    box.textContent = "";
    let teachers = [], links = [], off = new Set();
    try {
      [teachers, links] = await Promise.all([F.getDocs(F.collection(db, "teachers")), F.getDocs(F.collection(db, "teacherInvites"))]).then(([a, b]) => [a.docs, b.docs]);
      off = new Set((await F.getDocs(F.collection(db, "teacherOff")).catch(() => ({ docs: [] }))).docs.map(d => d.id));
    } catch (e) { box.append(el("p", { class: "hint" }, "Laden lukt niet (" + (e.code || e.message) + "). Zijn de nieuwe Firebase-regels gepubliceerd?")); return; }
    if (!teachers.length) box.append(el("p", { class: "hint", style: "margin:0" }, "Nog geen leraren."));
    // newest first: who signed up lately is on top
    teachers.sort((a, b) => (b.data().added || 0) - (a.data().added || 0));
    teachers.forEach(d => box.append(el("div", { class: "pdrow" + (off.has(d.id) ? " teacher-off" : "") },
      el("div", { class: "grow" }, el("span", { "data-notr": "" }, d.data().name || d.data().email || d.id),
        el("div", { class: "hint", style: "margin:0", "data-notr": "" }, [d.data().name ? d.data().email : "", d.data().added > 1 ? new Date(d.data().added).toLocaleDateString() : ""].filter(Boolean).join(" · ")),
        el("div", { class: "hint", style: "margin:0" }, d.data().self ? "Zelf aangemeld" : "Met leraarlink", d.data().self && d.data().terms ? el("span", { "data-notr": "" }, " · " + d.data().terms) : null)),
      // on / off: off = can't add students or give new homework (their students stay); on again any time
      el("button", { type: "button", class: "small switch" + (off.has(d.id) ? "" : " on"), role: "switch", "aria-checked": String(!off.has(d.id)),
        title: off.has(d.id) ? "Staat uit: tik om aan te zetten" : "Staat aan: tik om uit te zetten", onclick: async () => {
          try {
            if (off.has(d.id)) await F.deleteDoc(F.doc(db, "teacherOff", d.id));
            else await F.setDoc(F.doc(db, "teacherOff", d.id), { at: Date.now() });
            draw();
          } catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
        } }, off.has(d.id) ? "Uit" : "Aan"),
      el("button", { class: "small ghost", title: "Geen leraar meer", "aria-label": "Geen leraar meer", onclick: async () => {
        if (!(await ask((d.data().name || d.data().email || "Deze leraar") + " geen leraar meer maken? Leerlingen die al bij hem of haar zijn, blijven.", { yes: "Verwijderen", danger: true }))) return;
        try { await F.deleteDoc(d.ref); draw(); } catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); }
      } }, "✕"))));
    const fresh = links.filter(d => (d.data().created || 0) > Date.now() - DAYS * 864e5);
    if (fresh.length) {
      box.append(el("p", { class: "hint", style: "margin:10px 0 4px" }, "Nog niet gebruikt"));
      fresh.forEach(d => box.append(el("div", { class: "pdrow" },
        el("div", { class: "grow" }, el("span", { "data-notr": "" }, d.data().name || "Leraarlink"),
          el("div", { class: "hint", style: "margin:0" }, "Werkt tot " + new Date(d.data().created + DAYS * 864e5).toLocaleDateString())),
        el("button", { class: "small", onclick: () => send(d.id, d.data().name) }, "📤"),
        el("button", { class: "small ghost", title: "Link intrekken", "aria-label": "Link intrekken", onclick: async () => {
          try { await F.deleteDoc(d.ref); draw(); } catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); }
        } }, "✕"))));
    }
    // old links nobody used: cleaned up quietly
    links.filter(d => !fresh.includes(d)).forEach(d => F.deleteDoc(d.ref).catch(() => {}));
  }
  const make = async () => {
    const who = name.value.trim().slice(0, 80);
    const code = randomCode();
    try { await F.setDoc(F.doc(db, "teacherInvites", code), { created: Date.now(), name: who }); }
    catch (e) { return toast("Link maken mislukt: " + (e.code || e.message), 4000); }
    name.value = "";
    draw();
    send(code, who);
  };
  draw();
  return el("div", null,
    el("p", { class: "hint", style: "margin:0 0 8px" }, "Een leraar krijgt leerlingen, huiswerk en berichten, en kan oefeningen meteen bij Bewezen zetten in de bibliotheek. Stuur een leraarlink: wie hem opent en inlogt, is leraar. Hij werkt één keer, " + DAYS + " dagen lang."),
    box,
    el("div", { class: "row teacher-add", style: "flex-wrap:nowrap;margin-top:8px" }, name, el("button", { class: "small primary", onclick: make }, "🔗 Leraarlink")));
}

export { redeemTeacherLink, teacherCode, teachersBox };
