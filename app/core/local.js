// ================= without an account =================
// "Probeer zonder account" on the start screen sets pa-local: the app then runs on the demo store (core/store.js),
// with everything in this browser (localStorage "gitaar-demo", files in IndexedDB "gitaar-demo").
// Signing in later moves that into the account (offerMove, after store.open in main.js).
// Safari wipes a site's storage after about 7 days without a visit, so the list keeps a gentle "log in" note.
import { overlay } from "../screens/forms.js";
import { LOCAL, el, rid, toast } from "./dom.js";
import { songs } from "./state.js";
import { idbDo, store } from "./store.js";

const K = "gitaar-demo";
const SEEDED = ["voorbeeld", "am-pent", "g-c-d"];   // what the demo store starts with: not "your" data

function startLocal() {
  try { localStorage.setItem("pa-local", "1"); } catch (e) { return toast("Deze browser bewaart niets (privévenster?)."); }
  // ask the browser not to clear it when space runs low (Chrome, Firefox; Safari decides for itself)
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  location.replace(location.pathname + location.hash);
}
// to the sign-in screen; what's here stays, and is offered to the account once you're in
function leaveLocal() {
  try { localStorage.removeItem("pa-local"); } catch (e) {}
  location.replace(location.pathname);
}

function localData() { try { return JSON.parse(localStorage.getItem(K)) || null; } catch (e) { return null; } }
// what you made yourself: songs and exercises, practice days, routines, goals
function localContent(d = localData()) {
  if (!d) return null;
  const own = Object.entries(d.songs || {}).filter(([id]) => !SEEDED.includes(id));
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
        if (!confirm("Het werk van zonder account op dit toestel wissen?")) return;
        await clearLocal(); ov.remove(); toast("Gewist");
      } }, "Wissen")));
}

async function moveIntoAccount(d) {
  const taken = new Set((songs || []).map(s => s.id));
  for (const [oldId, s] of Object.entries(d.songs || {})) {
    if (SEEDED.includes(oldId)) continue;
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

// the note on the list (screens/list.js): gentle at first, a little firmer once there's something to lose
function localNote() {
  if (!LOCAL) return null;
  const c = localContent();
  return el("div", { class: "local-note" + (c && c.songs >= 3 ? " firm" : "") },
    el("span", null, c ? "Zonder account: alles staat alleen in deze browser. Log in om het te bewaren; je neemt het mee."
      : "Zonder account: alles staat alleen in deze browser."),
    el("button", { class: "small", onclick: leaveLocal }, "Inloggen"));
}

export { clearLocal, leaveLocal, localContent, localNote, offerMove, startLocal };
