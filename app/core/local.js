// ================= without an account =================
// A first visitor (never signed in on this browser, no student or teacher link) goes straight into the app without
// an account (main.js); "Inloggen" (the note on the list, Account) goes to the sign-in screen, which also offers
// "Probeer zonder account". pa-local: the app then runs on the demo store (core/store.js),
// with everything in this browser (localStorage "gitaar-demo", files in IndexedDB "gitaar-demo").
// Signing in later moves that into the account (offerMove, after store.open in main.js).
// Safari wipes a site's storage after about 7 days without a visit, so the list keeps a gentle "log in" note.
import { ask } from "./ask.js";
import { overlay } from "../screens/forms.js";
import { LOCAL, el, prefs, rid, savePrefs, toast } from "./dom.js";
import { lang } from "./i18n.js";
import { songs } from "./state.js";
import { idbDo, store } from "./store.js";

const K = "gitaar-demo";
const SEEDED = ["voorbeeld", "am-pent", "g-c-d"];   // what the demo store starts with: not "your" data
const isSeed = id => SEEDED.includes(id) || id.startsWith("start-");   // + the starters per instrument (seedStarters)
// pa-had-account: this browser signed in once. ?inloggen in the address: "Inloggen" was just tapped (only that page
// load). The sign-in screen shows for ?inloggen, or for someone who signed in here before and made nothing without an
// account since; anyone else who isn't signed in goes straight to their list (main.js), so a student who tapped
// "Inloggen" and later comes back to practime.app finds their exercises, not a sign-in wall.
const hadAccount = () => { try { return localStorage.getItem("pa-had-account") === "1"; } catch (e) { return true; } };
const wantsSignIn = () => /[?&]inloggen\b/.test(location.search);
function markAccount() {
  try { localStorage.setItem("pa-had-account", "1"); sessionStorage.removeItem("pa-signin"); } catch (e) {}
  if (wantsSignIn()) { const u = new URL(location.href); u.searchParams.delete("inloggen"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); }
}

function startLocal() {
  try { localStorage.setItem("pa-local", "1"); } catch (e) { return toast("Deze browser bewaart niets (privévenster?)."); }
  // ask the browser not to clear it when space runs low (Chrome, Firefox; Safari decides for itself)
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  location.replace(location.pathname + "?gast" + location.hash);
}
// to the sign-in screen; what's here stays, and is offered to the account once you're in. A normal navigation, so
// the browser's back button returns to the list
function leaveLocal() {
  try { localStorage.removeItem("pa-local"); } catch (e) {}
  location.assign(location.pathname + "?inloggen");
}

function localData() { try { return JSON.parse(localStorage.getItem(K)) || null; } catch (e) { return null; } }
// what you made yourself: songs and exercises, practice days, routines, goals
function localContent(d = localData()) {
  if (!d) return null;
  const own = Object.entries(d.songs || {}).filter(([id]) => !isSeed(id));
  const m = d.meta || {};
  const n = own.length + (m.days || []).length + (m.routines || []).length + (m.goals || []).length;
  return n ? { d, own, songs: own.length, days: (m.days || []).length } : null;
}

// after signing in (main.js): "Je hebt al iets gemaakt zonder account. Naar je account verplaatsen?"
function offerMove(done) {
  const c = localContent();
  if (!c) return;
  const ov = overlay("Je werk zonder account",
    el("p", { style: "margin-top:0" }, "Op dit toestel staat werk van zonder account: " + c.songs + " oefeningen en liedjes, " + c.days + " oefendagen."),
    el("p", { class: "hint" }, "Verplaatsen zet het in je account, zodat je het op elk toestel terugvindt."),
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: async ev => {
        const b = ev.currentTarget; b.disabled = true; b.textContent = "Verplaatsen…";
        try { await moveIntoAccount(c.d); ov.remove(); toast("Verplaatst naar je account"); await done(); }
        catch (e) { b.disabled = false; b.textContent = "Opnieuw proberen"; toast("Verplaatsen lukte niet (" + (e.code || e.message) + ")."); }
      } }, "Verplaatsen"),
      el("button", { onclick: () => ov.remove() }, "Niet nu"),
      el("button", { class: "ghost", style: "color:#b3261e", onclick: async () => {
        if (!(await ask("Het werk van zonder account op dit toestel wissen?", { yes: "Wissen", danger: true }))) return;
        await clearLocal(); ov.remove(); toast("Gewist");
      } }, "Wissen")));
}

async function moveIntoAccount(d) {
  const taken = new Set((songs || []).map(s => s.id));
  for (const [oldId, s] of Object.entries(d.songs || {})) {
    if (isSeed(oldId)) continue;
    const id = taken.has(oldId) ? oldId + "-" + rid() : oldId;   // never overwrite a song that's already in the account
    taken.add(id);
    for (const f of s.files || []) {
      const x = await idbDo("readonly", st => st.get(f.id)).catch(() => null);
      if (!x || !x.data) continue;
      const { data, ...fm } = x;
      await store.putFile(f.id, Object.assign(fm, { item: id }), data);
    }
    await store.saveSong(id, s);
  }
  // meta: practice days together, routines and goals added (once), instruments added
  const m = d.meta || {}, cur = (await store.load()).meta || {};
  const add = (a, b) => (a || []).concat((b || []).filter(x => !(a || []).some(y => y.id === x.id)));
  const patch = { days: [...new Set([...(cur.days || []), ...(m.days || [])])].sort() };
  if ((m.routines || []).length) patch.routines = add(cur.routines, m.routines);
  if ((m.goals || []).length) patch.goals = add(cur.goals, m.goals);
  if ((m.instruments || []).length) patch.instruments = [...new Set([...(cur.instruments || []), ...m.instruments])];
  await store.saveMeta(patch);
  await clearLocal();
}

async function clearLocal() {
  try { localStorage.removeItem(K); localStorage.removeItem("pa-local"); } catch (e) {}
  await new Promise(res => { try { const r = indexedDB.deleteDatabase(K); r.onsuccess = r.onerror = r.onblocked = () => res(); } catch (e) { res(); } });
}

// A few exercises to start with for each instrument you choose (the guitar ones are in the demo store already), so a
// new visitor has something to play right away. Made with each module's own defaults (its form, read empty).
const STARTERS = {
  bass: [["baslijn"], ["toonladder", "bass"], ["noten", "bass"]],
  ukulele: [["ukeakkoorden"], ["strumpatroon", "ukulele"], ["toonladder", "ukulele"]],
  drums: [["groove"], ["rudiment"], ["onafhankelijkheid"]],
  piano: [["pianoladder", "piano"], ["pianoakkoorden", "piano"], ["bladlezen", "piano"]],
  organ: [["pianoladder", "organ"], ["pedaal"], ["pianoakkoorden", "organ"]],
  cello: [["celloladder"], ["strijken"], ["toonraken", "cello"]],
  voice: [["inzingen"], ["toonraken", "voice"], ["gehoor", "voice"]]
};
const ROCK = "TimeSig=4/4&Div=16&Tempo=80&Measures=1&H=|x-x-x-x-x-x-x-x-|&S=|----O-------O---|&K=|o-------o-o-----|";
async function seedStarters(instruments) {
  if (!LOCAL) return false;
  const { MODULES, drillTitle } = await import("../modules/index.js");
  const have = new Set((songs || []).map(s => s.id));
  let added = 0;
  for (const ins of instruments) for (const [kind, sub] of STARTERS[ins] || []) {
    const id = "start-" + kind + "-" + (sub || ins);
    if (have.has(id)) continue;
    const m = MODULES.find(x => x.kind === kind);
    let item;
    try {
      const cfg = kind === "groove" ? { groove: ROCK } : m.form({}, el("div")).read();
      if (!cfg) continue;
      item = Object.assign({ kind }, cfg, sub && m.instruments ? { instrument: sub } : {});
      item.title = kind === "groove" ? "Rockbeat" : drillTitle(item);
    } catch (e) { continue; }
    // the first one of each instrument under "Nu oefenen"
    const first = !(STARTERS[ins] || []).slice(0, (STARTERS[ins] || []).findIndex(x => x[0] === kind)).length;
    Object.assign(item, { created: Date.now() + added, updated: Date.now() + added, sections: { main: first ? { pin: true } : {} } });
    await store.saveSong(id, item);
    have.add(id); added++;
  }
  return added > 0;
}

// the note on the list (screens/list.js): a welcome at first, a firmer "log in to keep it" once there's something to
// lose (a practice day, or something of your own); with the link for teachers
function localNote() {
  if (!LOCAL) return null;
  const c = localContent();
  return el("div", { class: "local-note" + (c ? " firm" : "") },
    el("span", null, c ? "Zonder account staat alles alleen in deze browser. Log in om je oefeningen en je reeks te bewaren; je neemt alles mee."
      : "Welkom! Probeer alles meteen, zonder account. Log in wanneer je wil om je voortgang op elk toestel te bewaren.",
      c ? null : [" ", el("a", { href: "leraren/" }, "Geef je les?")]),
    el("button", { class: "small" + (c ? " primary" : ""), onclick: leaveLocal }, "Inloggen"));
}
// what Practime is, under the list (also for search engines, which see the app without an account): the text and the
// title of the page you came in on (tools/build-pages.mjs), when that page is in the language of the app
const intro = document.querySelector("body > .intro"), introTitle = document.title;
const introFits = () => LOCAL && !!intro && intro.lang === lang();
const homeTitle = () => introFits() ? introTitle : null;
// its language links: the app goes along (a page never changes a language you have already)
if (intro) intro.addEventListener("click", e => { const x = e.target.closest("a[hreflang]"); if (x) { prefs.lang = x.hreflang; savePrefs(); } });
// any other screen than the list without an account: not under it
const dropIntro = () => { if (intro) intro.remove(); };
function localAbout() {
  if (!LOCAL) return null;
  if (introFits()) return intro;
  return el("section", { class: "about", style: "padding-bottom:72px" },
    el("p", null, "Practime is een oefenapp voor gitaar, bas, ukelele, drums, piano, orgel, cello en zang: metronoom en tempo-ladder, toonladders en akkoorden, grooves en rudimenten, gehoortraining en bladlezen. Je leraar kan er huiswerk in zetten en ziet wat je oefent. Gratis voor leerlingen."),
    el("p", { class: "links" }, el("a", { href: "leraren/" }, "Voor leraren"), " · ", el("a", { href: "library/" }, "Bibliotheek"), " · ", el("a", { href: "privacy/" }, "Privacy")));
}

export { clearLocal, dropIntro, hadAccount, homeTitle, wantsSignIn, leaveLocal, localAbout, localContent, localNote, markAccount, offerMove, seedStarters, startLocal };
