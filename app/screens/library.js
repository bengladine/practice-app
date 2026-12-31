import { ask, showCopy } from "../core/ask.js";
import { DEMO, app, el, put, rid, slug, toast } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { INSTRUMENTS, currentTab, instrumentButton, instrumentOf, instrumentsChosen, myInstruments, newItemInstrument, setTab } from "../core/instruments.js";
import { dateLabel, isHwId, teacherOk } from "../core/homework.js";
import { FIT_NAMES, HIDE_AT, SHARES_A_DAY, LEVELS, LEVEL_NAMES, PROVEN_AT, byBest, isCurator, isHidden, isOwnerUser, isProven, levelOf, lib, libraryOpenNow, localized, libraryVisible, loadOpen, myUid, openKnown, scoreOf, setOpenState } from "../core/library.js";
const shareFailed = e => e && e.code === "limit"
  ? "Je deelde vandaag al " + SHARES_A_DAY + " dingen in de bibliotheek. Morgen kan je weer delen."
  : "Delen mislukt: " + ((e && (e.code || e.message)) || "");
import { meta, practiceHref, reload, secState, setSec, songs } from "../core/state.js";
import { addPreset } from "../modules/presets.js";
import { store, user } from "../core/store.js";
import { sheet } from "../piano/abc.js";
import { MODULES, drillForm, instrumentsOf, isDrill, jamOn, moduleOf } from "../modules/index.js";
import { DRUMSHEET, grooveCardPreview, grooveQuery } from "../modules/groove.js";
import { jamItem } from "../modules/jam.js";
import { readBeat } from "../modules/beat-data.js";
import { drumCategories } from "./drum-library.js";
import { route } from "../router.js";
import { field, overlay } from "./forms.js";
import { riffOk, riffTab } from "../modules/riff-data.js";
import { aboutLine, allRiffs, playBtn } from "./riffs.js";
import { routinesOf, stepTarget, stepTitle } from "./routine.js";

// ================= exercise library (#/bibliotheek, #/bibliotheek/<id>) =================
// Everyone can share, but only what the app can build: a module item (a scale, a rudiment, a groove of a few bars…),
// a routine of those (free steps keep their label; songs and homework stay home) or a short theory card (a few
// paragraphs, maybe a small notation example in abc). No PDFs, photos, tabs or songs: the format keeps them out.
// One list: Bewezen first (a curator put it there, or its score 👍 − 👎 reached PROVEN_AT), then the best score; or the
// newest first. Everything not hidden is public, the votes show what others thought of it. Levels move with
// what people answer after practising; reports hide an item until the owner looks. Data and rules: core/library.js.
// "Toevoegen aan mijn oefenlijst" copies it into your own list (fromLib = the library id); later edits by the author
// don't change your copy. A shared item of your own remembers where it went (libId), so you can update it.
let cache = null, loading = null;
const seen = {};                                  // items opened (or listed), to draw at once while refreshing
const filters = { tab: "online", sort: "best", ins: null, kind: "", level: "", q: "", tag: "", list: false };
// The list is kept for FRESH_MS (also on this device, per account): opening the library again draws it at once and
// reads Firestore only when it's older. Sharing, editing and removing set cache = null, which loads it again.
const FRESH_MS = 5 * 60 * 1000, DEVICE_KEY = "libList";
let loadedAt = 0, loadedFor = null;
const whoami = () => DEMO ? "demo" : myUid();
function fromDevice() {
  try {
    const c = JSON.parse(localStorage.getItem(DEVICE_KEY) || "null");
    if (c && c.uid === whoami() && Array.isArray(c.items)) { cache = c.items.filter(forMe); loadedAt = c.at || 0; loadedFor = c.uid; cache.forEach(x => { seen[x.id] = x; }); }
  } catch (e) { /* none, or damaged: load as usual */ }
}
function toDevice() {
  try { if (cache && !DEMO) localStorage.setItem(DEVICE_KEY, JSON.stringify({ uid: loadedFor, at: loadedAt, items: cache })); }
  catch (e) { /* too big or not allowed: it loads again next time */ }
}
// votes and edits change the list in place: keep that on the device when leaving the screen or the page
addEventListener("pagehide", () => toDevice());
addEventListener("hashchange", () => toDevice());
const fresh = () => cache && loadedFor === whoami() && Date.now() - loadedAt < FRESH_MS;
// after sharing: load again (also not from this device's copy, which doesn't have it yet)
function forgetList() { cache = null; loadedAt = 0; try { localStorage.removeItem(DEVICE_KEY); } catch (e) { /* none */ } }

// riffs (kind "riff": { ins, bars, count, unit, notes, tuning? }, modules/riff-data.js) are library items without a module:
// they play along with an exercise. For everyone who drums (riffs go with drum exercises), and the owner
const isRiff = x => x.type === "item" && x.kind === "riff" && !!x.item;
const withRiffs = () => jamOn() || myInstruments().includes("drums");
const forMe = x => !isRiff(x) || withRiffs();
// a library item as a riff to add to an exercise (null: damaged, or from a newer app)
function riffOf(x) {
  const { kind, ...c } = x.item, r = Object.assign({}, c, { id: "lib-" + x.id, name: x.title, fromLib: x.id });
  return !r.fid && riffOk(r) ? r : null;
}

async function loadList() {
  try { cache = (await lib().list()).filter(forMe); cache.forEach(x => { seen[x.id] = x; }); loadedAt = Date.now(); loadedFor = whoami(); toDevice(); }
  catch (e) { console.warn("library:", e); cache = cache || []; throw e; }
  return cache;
}
// rows drawn at a time; "Meer tonen" adds the next ones
export const PAGE = 60;
export function moreButton(left, onclick) {
  return el("button", { type: "button", class: "btn ghost lib-more", onclick }, "Meer tonen (" + left + ")");
}

// ---- what may be shared ----
// fields of an item that are yours, not the exercise: progress, files, your notes, where it came from
// (due…: your own end date and practice days; goal, focus, tempos, verdict, carried: what a teacher adds to an exercise in homework, for that student)
const DROP = new Set(["id", "sections", "created", "updated", "files", "libId", "fromLib", "title", "hw", "notes", "tab", "lyrics", "video", "ug", "artwork", "noTempos",
  "goal", "focus", "tempos", "verdict", "carried", "riffs", "riffAnyway", "due", "dueFrom", "dueDays"]);
function cleanConfig(s) {
  const o = {};
  for (const [k, v] of Object.entries(s)) if (!DROP.has(k) && !k.startsWith("_") && v !== undefined && typeof v !== "function") o[k] = v;
  return JSON.parse(JSON.stringify(o));
}
// only what a module builds, small, and a groove of at most 32 bars (as in Drumsheet)
function configOk(c) {
  if (!c || !moduleOf(c.kind) || Object.keys(c).length > 40 || JSON.stringify(c).length > 4000) return false;
  const bars = String(c.groove || c.beat || "").match(/(?:^|&)Measures=(\d+)/);
  return !bars || +bars[1] <= 32;
}
// (one you took from the library too: changed, it is shared as a variation of it; unchanged, shareItem says so)
const shareable = s => isDrill(s) && !isHwId(s.id);
// a routine's steps for the library: module items go along, free steps keep their label; the rest is left out
function routineSteps(r) {
  const steps = [], left = [];
  r.steps.forEach(st => {
    if (!st.song) return steps.push({ label: String(st.label || "").slice(0, 80), min: +st.min || 5 });
    const t = stepTarget(st);
    if (t && isDrill(t[0]) && !isHwId(t[0].id) && configOk(cleanConfig(t[0]))) steps.push({ item: cleanConfig(t[0]), min: +st.min || 5 });
    else left.push(stepTitle(st));
  });
  return { steps, left };
}
const tagsFrom = text => [...new Set(String(text || "").split(/[,;\n]+/).map(t => t.trim().toLowerCase().replace(/^#/, "").slice(0, 24)).filter(Boolean))].slice(0, 6);
const firstName = () => DEMO ? "" : String((user && user.displayName) || "").split(" ")[0].slice(0, 40);
// on Bewezen in an open library: the public page (practime.app/library/?id=…, readable without signing in);
// otherwise the item in the app (only people with access open it)
const appRoot = () => location.origin + location.pathname.replace(/[^/]*$/, "");
// an item's own public page (tools/build-pages.mjs writes one per item; older ?id= links keep working)
const publicLink = id => appRoot() + "library/" + encodeURIComponent(id) + "/";
const linkTo = x => !DEMO && libraryOpenNow() && !isHidden(x) ? publicLink(x.id)
  : appRoot() + (DEMO ? location.search : "") + "#/bibliotheek/" + encodeURIComponent(x.id);

// a groove item's Drumsheet link (Drumsheet shows the same library: drum grooves and fills shared there land here too)
const grooveOf = x => x.type === "item" && x.item && typeof x.item.groove === "string" && grooveQuery(x.item.groove);

// what kind of thing it is: the module's name, "Routine" or "Theorie"
const kindLabel = x => x.type === "routine" ? "Routine" : x.type === "theory" ? "Theorie"
  : isRiff(x) ? (x.item.ins === "bass" ? "Riff · bas" : "Riff · gitaar") : (moduleOf(x.kind) ? moduleOf(x.kind).kicker(Object.assign({}, x.item)) : x.kind);
const instrumentName = k => INSTRUMENTS[k] ? INSTRUMENTS[k].name : "";
const asItem = (x, c) => Object.assign({ id: "lib-" + x.id, title: x.title, sections: {} }, c);

// ---- the list ----
// back from an item to the list: where you were (the router keeps y), the card you opened and where it was on the
// screen, and how many cards were shown
const libReturn = { y: 0, limit: 0, href: null, top: 0 };
// Put the card with this link back at `top` px from the top of the screen, and keep it there for 2 s while the page
// settles (notation from Drumsheet comes in and makes cards above it taller); stops as soon as you scroll yourself.
// Without the card: scroll to y.
export function backToCard(listEl, href, top, y) {
  let stop = false;
  const quit = () => { stop = true; };
  ["wheel", "touchstart", "keydown", "mousedown"].forEach(t => window.addEventListener(t, quit, { once: true, passive: true }));
  const t0 = Date.now();
  const go = () => {
    if (stop) return;
    const card = href && [...listEl.querySelectorAll("a")].find(a => a.getAttribute("href") === href);
    if (card) window.scrollBy(0, card.getBoundingClientRect().top - top); else window.scrollTo(0, y);
    if (Date.now() - t0 < 2000) setTimeout(go, 100);
  };
  go();
}
// the top of the library: ← Terug · Bibliotheek · Mijn bibliotheek (what you shared, and sharing itself, are there)
function libHead(title, back, right, under) {
  return el("div", { class: "lib-head" },
    el("a", { class: "lib-back", href: back }, icon("left", 18), back === "#/" ? "Terug" : "Bibliotheek"),
    el("div", { class: "lib-title" }, el("h1", null, title), under || null), right || el("span", { class: "lib-head-pad" }));
}
// what can be filtered on (also in the Filter sheet): the instrument, the kind of thing, the level
// (all instruments: the kinds of the ones you play, each name once)
const kindsFor = ins => {
  const out = [["", "Alles"], ["routine", "Routines"], ["theory", "Theorie"]], names = new Set();
  if (withRiffs() && (!ins || ins === "guitar" || ins === "bass")) out.push(["riff", "Riffs"]);
  MODULES.filter(m => m.kind !== "timing" && (ins ? instrumentsOf(m).includes(ins) : instrumentsOf(m).some(k => myInstruments().includes(k)))).forEach(m => {
    const t = ((ins && m.labels && m.labels[ins]) || m.addLabel).replace(/^\S+\s+/, "").replace(/\s*\(.*\)$/, "");
    if (!names.has(t)) { names.add(t); out.push([m.kind, t]); }
  });
  return out;
};
// the other instruments: a tile per exercise kind (Toonladders, Akkoorden, …), like the drum categories; a tap makes
// one of your own (the kind's form). With every instrument on screen: the kinds of all the ones you play.
function kindTiles(ins) {
  const list = ins ? [ins] : myInstruments().filter(k => k !== "drums");
  const seen = new Set(), tiles = [];
  MODULES.filter(m => m.kind !== "timing").forEach(m => {
    const k = list.find(x => instrumentsOf(m).includes(x));
    if (!k) return;
    const t = ((m.labels && m.labels[k]) || m.addLabel).replace(/^\S+\s+/, "").replace(/\s*\(.*\)$/, "");
    if (seen.has(t)) return;
    seen.add(t);
    tiles.push(el("button", { type: "button", class: "card dl-cat", onclick: () => drillForm(m.kind, null, k) },
      el("span", { class: "dl-cat-ic", "aria-hidden": "true" }, m.icon || "•"), el("span", { class: "dl-cat-t" }, t), el("span", { class: "hint dl-cat-s" }, "Zelf samenstellen")));
  });
  return tiles.length ? el("div", { class: "dl-cats" }, tiles) : null;
}
const activeFilters = () => !!(filters.kind || filters.level || filters.sort === "new" || filters.list);

function libraryScreen(returning) {
  app.className = "";
  // the instrument is the app's (the same "🥁 Drums ▾" as on the start screen); another one starts with a clean filter
  const ins = currentTab() === "all" ? "" : currentTab();
  if (filters.ins !== ins) Object.assign(filters, { ins, kind: "", tag: "", list: false });
  const visible = libraryVisible();
  app.append(libHead("Bibliotheek", "#/", visible ? el("a", { class: "lib-mine-link", href: "#/bibliotheek/mijn" }, icon("user", 18), "Mijn bibliotheek") : null,
    instrumentButton("Welke bibliotheek?")));
  // drums: the built-in categories first (screens/drum-library.js), what others shared below
  const drums = filters.ins === "drums";
  if (drums) app.append(drumCategories());
  else { const t = kindTiles(filters.ins); if (t) app.append(t); }
  if (!visible) {
    // not open yet (and you're not a curator); first ask once whether it is
    if (openKnown()) app.append(el("p", { class: "hint" }, drums ? "Wat andere drummers delen, komt hier binnenkort." : "Wat anderen delen, komt hier binnenkort."));
    else { const wait = el("p", { class: "hint" }, "Laden…"); app.append(wait); loadOpen().then(() => { if (wait.isConnected) route(); }); }
    return;
  }
  if (DEMO) app.append(el("p", { class: "hint" }, "Demo: voorbeelden, en wat je doet blijft in deze browser."));
  const curator = isCurator();
  const admin = curator ? el("div") : null;
  if (admin) app.append(admin);
  const bar = el("div", { class: "lib-filters" }), list = el("div");
  app.append(bar, list);

  // one search field; sorting, kind, level (and the instrument, if you play several) are behind the filter icon
  const q = el("input", { type: "search", placeholder: "Zoek of kies een tag", value: filters.q, "aria-label": "Zoeken" });
  const filterBtn = el("button", { type: "button", class: "lib-filter-btn", "aria-label": "Filter", onclick: () => filterSheet() }, icon("filter", 20));
  let limit = returning && libReturn.limit || PAGE;       // back to the first PAGE rows when the choice changes
  const again = () => { limit = PAGE; draw(); };
  q.oninput = () => { filters.q = q.value; again(); };
  // the tags used most for this instrument (and kind): one tap filters on it; the row scrolls sideways
  const tagRow = el("div", { class: "lib-chips", role: "group", "aria-label": "Tags" });
  put(bar, el("div", { class: "lib-find" }, el("span", { class: "lib-find-ic" }, icon("search", 18)), q, filterBtn), el("div", { class: "lib-chips-wrap" }, tagRow));

  const words = () => filters.q.trim().toLowerCase().replace(/^#/, "");
  const base = x => (!isHidden(x) || x.uid === myUid()) && (!filters.ins || x.instrument === filters.ins)
    && (!filters.kind || (filters.kind === "routine" || filters.kind === "theory" ? x.type === filters.kind : filters.kind === "riff" ? isRiff(x) : x.type === "item" && moduleOf(x.kind) === moduleOf(filters.kind)));
  const match = x => base(x)
    && (!filters.level || levelOf(x) === filters.level)
    && (!filters.tag || (x.tags || []).includes(filters.tag))
    && (!words() || (x.title + " " + (x.tags || []).join(" ") + " " + (x.desc || "")).toLowerCase().includes(words()));
  const shownNow = () => (cache || []).filter(match).sort(filters.sort === "new" ? (a, b) => (b.created || 0) - (a.created || 0) : byBest);

  function filterSheet() {
    const box = el("div");
    const count = el("button", { class: "primary lib-show", onclick: () => { filters.list = true; ov.remove(); again(); bar.scrollIntoView({ block: "start" }); } });
    const group = (label, opts, cur, set) => el("div", null, el("p", { class: "label lib-fl" }, label),
      el("div", { class: "fp-chips", role: "group", "aria-label": label }, opts.map(([k, t]) => el("button", { type: "button", "aria-pressed": String(cur === k),
        onclick: () => { set(k); again(); fill(); } }, t))));
    const fill = () => {
      box.textContent = "";
      box.append(group("Sorteren", [["best", "Beste eerst"], ["new", "Nieuwste eerst"]], filters.sort, k => { filters.sort = k; }),
        group("Soort", kindsFor(filters.ins), filters.kind, k => { filters.kind = k; }),
        group("Niveau", [["", "Alle"], ...LEVELS.map(k => [k, LEVEL_NAMES[k]])], filters.level, k => { filters.level = k; }));
      const n = shownNow().length;
      count.textContent = "";
      put(count, n === 1 ? "Toon 1 resultaat" : el("span", null, "Toon " + n + " resultaten"));
    };
    const ov = overlay("Filter", box, count,
      el("p", { class: "lib-clear" }, el("button", { type: "button", class: "linkish", onclick: () => {
        filters.kind = ""; filters.level = ""; filters.sort = "best"; filters.tag = ""; filters.list = false; ov.remove(); again(); } }, "Filters wissen")));
    ov.canClose = () => true;
    fill();
  }

  function draw() {
    list.textContent = "";
    tagRow.textContent = "";
    filterBtn.classList.toggle("on", activeFilters());
    const all = cache || [];
    const shown = shownNow();
    const counts = new Map();
    all.filter(base).forEach(x => (x.tags || []).forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
    const top = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 12).map(([t]) => t);
    if (filters.tag && !top.includes(filters.tag)) top.unshift(filters.tag);
    top.forEach(t => { const on = filters.tag === t; tagRow.append(el("button", { type: "button", class: "lib-chip" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false",
      "data-notr": "", onclick: () => { filters.tag = on ? "" : t; again(); } }, "#" + t)); });
    tagRow.parentNode.hidden = !top.length;
    // nothing chosen yet: a few recommended ones (drums: the rest is behind the tiles; others: a shelf per kind)
    const browsing = !filters.kind && !filters.level && !filters.tag && !words() && !filters.list;
    if (!cache) list.append(el("p", { class: "hint" }, "Laden…"));
    else if (!shown.length) list.append(el("p", { class: "empty" }, "Nog niets voor deze keuze."));
    else if (browsing && (drums || shown.length > 8)) drawShelves(shown);
    else {
      // a mixed list: each card says what it is, and Bewezen
      if (!browsing) list.append(el("p", { class: "hint lib-count-line" }, el("span", { "data-notr": "" }, shown.length + " "), el("span", null, shown.length === 1 ? "resultaat" : "resultaten"),
        el("span", { "data-notr": "" }, " · "), el("span", null, filters.sort === "new" ? "Nieuwste eerst" : "Beste eerst"),
        filters.list && !filters.kind && !filters.level && !filters.tag && !words()
          ? el("button", { type: "button", class: "linkish lib-back-ov", onclick: () => { filters.list = false; again(); } }, "Overzicht") : null));
      shown.slice(0, limit).forEach(x => list.append(card(x)));
      if (shown.length > limit) list.append(moreButton(shown.length - limit, () => { limit += PAGE; draw(); }));
    }
    libReturn.limit = limit;
    if (shown.length && DEMO) list.append(el("p", { class: "hint" }, "Dit zijn voorbeelden. Met een account zie je de echte bibliotheek: wat leraren kozen en wat anderen hielp komt eerst."));
    if (admin) drawAdmin(admin, all, draw);
  }
  // the overview: "Aanbevolen" (the best ones you don't have yet), then (not drums) per kind its first few
  function drawShelves(shown) {
    const have = new Set(songs.map(s => s.fromLib).filter(Boolean));
    const picks = shown.filter(x => !have.has(x.id) && x.uid !== myUid()).slice(0, 3);
    const picked = new Set(picks.map(x => x.id));
    if (picks.length) {
      const help = el("p", { class: "hint lib-help", hidden: true }, "Wat leraren kozen of wat anderen hielp (" + PROVEN_AT + " keer meer duimpjes omhoog dan omlaag), en wat je nog niet hebt. Neem over wat je helpt: het wordt jouw eigen kopie.");
      list.append(el("div", { class: "lib-shelf" }, icon("star", 20), el("h2", { class: "grow" }, filters.sort === "new" ? "Net gedeeld" : "Aanbevolen"),
        el("button", { type: "button", class: "lib-info", "aria-label": "Uitleg", "aria-expanded": "false", onclick: e => {
          help.hidden = !help.hidden; e.currentTarget.setAttribute("aria-expanded", String(!help.hidden)); } }, icon("info", 18))), help);
      picks.forEach(x => list.append(card(x, null, { bare: true })));
    }
    const everything = el("button", { type: "button", class: "lib-everything", onclick: () => { filters.list = true; again(); bar.scrollIntoView({ block: "start" }); } },
      "Alles bekijken", el("span", { class: "lib-count", "data-notr": "" }, " · " + shown.length), icon("right", 18));
    if (drums) return list.append(everything);
    const groups = new Map();
    shown.forEach(x => {
      const k = x.type === "item" ? (moduleOf(x.kind) || {}).kind || x.kind : x.type;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    });
    [...groups].sort((a, b) => b[1].length - a[1].length).forEach(([k, xs]) => {
      const m = moduleOf(k);
      const name = k === "routine" ? "Routines" : k === "theory" ? "Theorie" : k === "riff" ? "Riffs" : m ? ((m.labels && m.labels[filters.ins]) || m.addLabel).replace(/^\S+\s+/, "") : k;
      const rest = xs.filter(x => !picked.has(x.id)).slice(0, 2);
      if (!rest.length) return;
      const all = () => { filters.kind = m ? m.kind : k; again(); bar.scrollIntoView({ block: "start" }); };
      list.append(el("div", { class: "lib-shelf" },
        el("h2", { class: "grow" }, name, el("span", { class: "lib-count", "data-notr": "" }, " · " + xs.length)),
        xs.length > rest.length ? el("button", { type: "button", class: "linkish lib-all", onclick: all }, "Alles →") : null));
      rest.forEach(x => list.append(card(x, null, { bare: true, noKind: true })));
    });
    list.append(everything);
  }
  // back from an item: to where you were, once the cards are there
  const restore = () => {
    if (!returning) return;
    returning = false;
    backToCard(list, libReturn.href, libReturn.top, libReturn.y);
  };
  // the card you open: remembered for the way back
  list.addEventListener("click", e => {
    const a = e.target.closest("a");
    if (a) { libReturn.href = a.getAttribute("href"); libReturn.top = a.getBoundingClientRect().top; }
  });
  if (!cache) fromDevice();
  draw();
  if (cache) restore();
  if (fresh()) return;
  loadList().then(() => { if (list.isConnected) { const y = window.scrollY; draw(); window.scrollTo(0, y); restore(); } }).catch(e => { if (list.isConnected) { list.textContent = ""; list.append(el("p", { class: "error" }, "Laden mislukt: " + (e.code || e.message))); } });
}
// #/bibliotheek/mijn: what you shared (a teacher: also lessons and homework), and sharing something
function libraryMineScreen() {
  app.className = "";
  app.append(libHead("Mijn bibliotheek", "#/bibliotheek"),
    el("button", { class: "primary lib-share", onclick: sharePicker }, icon("share", 18), "Iets delen"),
    el("p", { class: "hint", style: "margin:8px 4px 0" }, "Een oefening, routine of theorie: anderen kunnen het nemen als eigen kopie."));
  mineScreen();
}

// ---- "Van de week": one exercise of the library, quietly at the bottom of the main screen ----
// For the instrument on screen, one you don't have yet, from Bewezen when there is any; the same for everyone all week.
// ✕ hides it until next week. The list comes from this device's copy; it is fetched again at most once a day for this.
const weekNo = () => Math.floor((Date.now() / 86400000 + 3) / 7);   // weeks since 1 Jan 1970, starting on Monday
function weekCard() {
  const box = el("div"), wk = weekNo();
  try { if (+localStorage.getItem("weekHide") === wk) return box; } catch (e) { /* no storage: show it */ }
  const fill = () => {
    box.textContent = "";
    if (!libraryVisible() || !cache) return;
    const k = currentTab() === "all" ? myInstruments()[0] : currentTab();
    const have = new Set(songs.map(s => s.fromLib).filter(Boolean));
    const pool = cache.filter(x => x.type === "item" && moduleOf(x.kind) && !isHidden(x) && (!k || x.instrument === k) && !have.has(x.id) && x.uid !== myUid());
    const proven = pool.filter(isProven), list = (proven.length ? proven : pool).sort((a, b) => a.id < b.id ? -1 : 1);
    if (!list.length) return;
    const x = list[wk % list.length];
    box.append(el("section", { class: "week-card" },
      el("div", { class: "row", style: "margin:0 0 6px;align-items:center" },
        el("p", { class: "label grow", style: "margin:0" }, "⭐ Van de week uit de bibliotheek"),
        el("button", { class: "small ghost", title: "Verbergen tot volgende week", "aria-label": "Verbergen tot volgende week",
          onclick: () => { try { localStorage.setItem("weekHide", String(wk)); } catch (e) {} box.remove(); } }, "✕")),
      card(x)));
  };
  if (!cache) fromDevice();
  fill();
  loadOpen().then(() => {
    if (box.isConnected) fill();
    if (libraryVisible() && (!cache || Date.now() - loadedAt > 24 * 3600 * 1000)) loadList().then(() => { if (box.isConnected) fill(); }).catch(() => {});
  }).catch(() => {});
  return box;
}

// ---- "Mijn bibliotheek": what you shared, and (a teacher) everything you gave as homework ----
// One search for both parts (kept while you open an item and come back).
let mineQ = "";
function mineScreen() {
  const shared = el("div"), given = el("div");
  const q = el("input", { type: "search", placeholder: "Zoeken in mijn bibliotheek", "aria-label": "Zoeken", class: "pick-q", value: mineQ });
  app.append(q, el("h2", { class: "label lib-h" }, "Gedeeld door mij"), shared);
  const words = () => mineQ.trim().toLowerCase().replace(/^#/, "");
  const drawShared = () => {
    shared.textContent = "";
    if (!cache) return shared.append(el("p", { class: "hint" }, "Laden…"));
    const mine = cache.filter(x => x.uid === myUid()).sort((a, b) => (b.created || 0) - (a.created || 0));
    const w = words(), hits = mine.filter(x => !w || (x.title + " " + (x.tags || []).join(" ") + " " + (x.desc || "") + " " + kindLabel(x)).toLowerCase().includes(w));
    if (!mine.length) shared.append(el("p", { class: "empty" }, "Je deelde nog niets. Met Iets delen hierboven komt een oefening hier en in de bibliotheek."));
    else if (!hits.length) shared.append(el("p", { class: "empty" }, "Niets gevonden."));
    hits.forEach(x => shared.append(card(x)));
  };
  let drawGiven = () => {};
  q.oninput = () => { mineQ = q.value; drawShared(); drawGiven(); };
  if (!cache) fromDevice();
  drawShared();
  if (!fresh()) loadList().then(() => { if (shared.isConnected) drawShared(); }).catch(() => {});
  if (!teacherOk) return;
  const sets = el("div");
  app.append(el("h2", { class: "label lib-h" }, "Lessets"), sets, el("h2", { class: "label lib-h" }, "Gegeven als huiswerk"), given);
  given.append(el("p", { class: "hint" }, "Laden…"));
  import("./teacher.js").then(t => {
    const drawSets = () => {
      sets.textContent = "";
      const w = words(), list = t.setsOf().filter(st => !w || (st.title + " " + (st.exercises || []).map(x => x.title).join(" ")).toLowerCase().includes(w))
        .sort((a, b) => a.title.localeCompare(b.title));
      if (!t.setsOf().length) sets.append(el("p", { class: "empty" }, "Nog geen lessets. Maak er een met 💾 Bewaar als lesset in het huiswerkformulier."));
      else if (!list.length) sets.append(el("p", { class: "empty" }, "Niets gevonden."));
      list.forEach(st => sets.append(el("div", { class: "lib-card given-card" },
        el("div", { class: "kicker" }, "📦 Lesset · " + (st.exercises || []).length + " oefeningen"),
        el("div", { class: "t", "data-notr": "" }, st.title),
        el("div", { class: "hint", style: "margin:0", "data-notr": "" }, (st.exercises || []).map(x => x.title).join(" · ")),
        el("div", { class: "row", style: "margin-top:8px" },
          el("button", { class: "small primary", onclick: () => t.giveSet(st) }, "📝 Geef als huiswerk"),
          el("button", { class: "small ghost", onclick: async () => { try { if (await t.deleteSet(st)) drawSets(); } catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); } } }, "🗑")))));
    };
    const old = drawGiven;
    drawGiven = () => { drawSets(); old(); };
    drawSets();
    return t;
  }).then(t => t.givenList().then(all => {
    let limit = PAGE;
    const draw = () => {
      given.textContent = "";
      const w = words();
      const hits = all.filter(({ x, who }) => { const m = moduleOf(x.kind);
        return !w || ((x.title || "") + " " + (x.type || "") + " " + (x.goal || "") + " " + (x.text || "") + " " + (who || "") + " " + (m ? m.kicker(x) : "")).toLowerCase().includes(w); });
      if (!hits.length) given.append(el("p", { class: "empty" }, all.length ? "Niets gevonden." : "Je gaf nog geen huiswerk."));
      hits.slice(0, limit).forEach((g, i) => {
        const m = moduleOf(g.x.kind), gq = g.x.kind === "groove" && typeof g.x.groove === "string" && grooveQuery(g.x.groove);
        given.append(el("div", { class: "lib-card given-card" },
          el("div", { class: "kicker" }, m ? m.icon + " " + m.kicker(g.x) : "📝 " + (g.x.type || "Oefening")),
          el("div", { class: "t", "data-notr": "" }, g.x.title),
          gq ? grooveCardPreview(gq, "given-" + i) : null,
          el("div", { class: "hint", style: "margin:4px 0 0" }, el("span", { "data-notr": "" }, g.who), " · " + dateLabel(g.at) + (g.n > 1 ? " · " + g.n + "×" : "")),
          el("div", { class: "row", style: "margin-top:8px" },
            el("button", { class: "small primary", onclick: () => t.giveAsHomework(g.x) }, "📝 Geef als huiswerk"),
            m ? el("button", { class: "small", onclick: () => shareExercise(g.x) }, "📤 Delen") : null)));
      });
      if (hits.length > limit) given.append(moreButton(hits.length - limit, () => { limit += PAGE; draw(); }));
    };
    const alsoSets = drawGiven;
    drawGiven = () => { alsoSets(); limit = PAGE; draw(); };
    draw();
  })).catch(e => { given.textContent = ""; given.append(el("p", { class: "error" }, "Laden mislukt: " + (e.code || e.message))); });
}

// A card. In a list of one kind or Aanbevolen ({bare: true}): no Bewezen (they all are, or it says so above), and the
// kind without the instrument when you play one. Votes only from VOTES_SHOWN on, as icons.
function card(x, href, o = {}) {
  return el("a", { class: "lib-card" + (isHidden(x) ? " hidden-item" : ""), href: href || "#/bibliotheek/" + encodeURIComponent(x.id) },
    o.noKind ? null : el("div", { class: "kicker" }, kindText(x)),
    el("div", { class: "t", "data-notr": "" }, x.title),
    grooveOf(x) ? grooveCardPreview(grooveOf(x), x.id) : null,
    el("div", { class: "lib-meta" },
      example(x) ? el("span", { class: "chip" }, "Voorbeeld") : isProven(x) && !o.bare ? el("span", { class: "chip ok" }, "Bewezen") : null,
      el("span", { class: "chip" }, LEVEL_NAMES[levelOf(x)]),
      votesEl(x),
      (x.tags || []).length ? el("span", { class: "hint lib-tags", style: "margin:0", "data-notr": "" }, x.tags.map(t => "#" + t).join(" ")) : null,
      isHidden(x) ? el("span", { class: "chip warn" }, "Verborgen na meldingen") : x.reports && isOwnerUser() ? el("span", { class: "chip warn" }, x.reports + " gemeld") : null));
}

// without an account (demo) the library holds a few examples of ours: no made-up votes or "Bewezen" on those,
// they're labelled as examples
const example = x => DEMO && x.uid === "ben";
// 👍 3 · 👎 1 (nothing when nobody voted yet)
const votesText = x => !example(x) && (x.helped || x.down) ? "👍 " + (x.helped || 0) + " · 👎 " + (x.down || 0) : "";
const VOTES_SHOWN = 3;
const votesEl = x => !votesText(x) || (x.helped || 0) + (x.down || 0) < VOTES_SHOWN ? null
  : el("span", { class: "lib-votes", "data-notr": "" }, icon("thumb", 14), String(x.helped || 0), x.down ? [icon("thumbdown", 14), String(x.down)] : null);
// "Groove", "Routine · drums"; the instrument only when you play more than one
// the instrument only when the list mixes them (you play several and chose "Alles")
const kindText = x => {
  const k = kindLabel(x) + (x.type === "item" ? "" : " · " + instrumentName(x.instrument).toLowerCase()), tail = " · " + instrumentName(x.instrument).toLowerCase();
  return (myInstruments().length === 1 || filters.ins) && k.endsWith(tail) ? k.slice(0, -tail.length) : k;
};

// ---- curators: open the library, look at reports, put your own material on the shelf ----
function drawAdmin(box, all, redraw) {
  box.textContent = "";
  const owner = isOwnerUser();
  const reported = owner ? all.filter(x => x.reports > 0).sort((a, b) => b.reports - a.reports) : [];
  const d = el("details", { class: "card lib-admin", open: reported.some(isHidden) }, el("summary", { class: "hint", style: "cursor:pointer;margin:0" },
    "⚙︎ Beheren" + (reported.length ? " · " + reported.length + " gemeld" : "")));
  if (owner) {
    const state = el("span", { class: "hint", style: "margin:0" }, "…");
    const btn = el("button", { class: "small" });
    const show = open => { state.textContent = open ? "Iedereen met de app ziet de bibliotheek." : "Alleen jij en je leraren zien de bibliotheek. Vul hem eerst."; btn.textContent = open ? "Sluiten voor iedereen" : "Openen voor iedereen"; };
    lib().isOpen().then(open => { show(open); btn.onclick = async () => {
      try { await lib().setOpen(!open); open = !open; setOpenState(open); show(open); toast(open ? "De bibliotheek is open" : "Gesloten"); }
      catch (e) { toast("Bewaren mislukt: " + (e.code || e.message)); }
    }; });
    d.append(el("div", { class: "row", style: "align-items:center" }, state, btn));
    if (reported.length) {
      d.append(el("p", { class: "label" }, "Gemeld"));
      reported.forEach(x => d.append(el("a", { class: "lib-mini", href: "#/bibliotheek/" + encodeURIComponent(x.id) },
        el("span", { class: "grow", "data-notr": "" }, x.title), el("span", { class: "chip warn" }, x.reports + "×" + (isHidden(x) ? " · verborgen" : "")))));
    }
  }
  d.append(el("p", { class: "label" }, "Jouw materiaal delen"), seedPanel(redraw));
  box.append(d);
}
// your own exercises and routines that aren't in the library yet, ticked and shared at once, straight on Bewezen
function seedPanel(redraw) {
  const wrap = el("div");
  const rows = [];
  const items = songs.filter(s => shareable(s) && !s.libId && configOk(cleanConfig(s)))
    .sort((a, b) => myInstruments().indexOf(instrumentOf(a)) - myInstruments().indexOf(instrumentOf(b)) || a.title.localeCompare(b.title));
  const routines = routinesOf().filter(r => !r.libId && routineSteps(r).steps.some(st => st.item));
  if (!items.length && !routines.length) { wrap.append(el("p", { class: "hint" }, "Alles uit je lijst staat erin.")); return wrap; }
  wrap.append(el("p", { class: "hint", style: "margin-top:0" }, "Vink aan wat erin mag, kies het niveau, en deel het in één keer op Bewezen."));
  const row = (title, sub, what) => {
    const box = el("input", { type: "checkbox" });
    const lv = el("select", { "aria-label": "Niveau" });
    LEVELS.forEach(k => lv.append(el("option", { value: k, selected: k === "medium" }, LEVEL_NAMES[k])));
    rows.push({ box, lv, what });
    return el("label", { class: "lib-seed" }, box, el("span", { class: "grow" }, el("span", { "data-notr": what.routine ? "" : null }, title), el("span", { class: "hint", style: "margin:0;display:block" }, sub)), lv);
  };
  items.forEach(s => wrap.append(row(s.title, instrumentName(instrumentOf(s)), { song: s })));
  routines.forEach(r => wrap.append(row(r.title, "Routine · " + r.steps.length + " stappen", { routine: r })));
  const go = el("button", { class: "small primary", onclick: async () => {
    const todo = rows.filter(r => r.box.checked);
    if (!todo.length) return toast("Vink eerst iets aan");
    go.disabled = true;
    let n = 0;
    try {
      for (const r of todo) {
        const x = r.what.song ? recordForItem(r.what.song) : recordForRoutine(r.what.routine);
        Object.assign(x, { level: r.lv.value, shelf: "proven", author: firstName() });
        const id = await lib().add(x);
        await remember(r.what, id);
        n++;
      }
      toast(n + (n === 1 ? " oefening gedeeld" : " oefeningen gedeeld"));
    } catch (e) { toast(shareFailed(e)); }
    go.disabled = false;
    await reload();
    await loadList().catch(() => {});
    redraw();
  } }, "Delen op Bewezen");
  wrap.append(el("div", { class: "row" }, go));
  return wrap;
}

// ---- one item ----
// variations: "Gebaseerd op" the item it was made from, and the variations others made of this one (from the list
// on this device; the original is fetched when it isn't there)
function family(x) {
  const box = el("div", { class: "lib-family" });
  const kids = (cache || []).filter(y => y.basedOn === x.id && !isHidden(y));
  const show = orig => {
    box.textContent = "";
    if (orig) box.append(el("p", { class: "hint", style: "margin:8px 0" }, "Gebaseerd op ",
      el("a", { href: "#/bibliotheek/" + encodeURIComponent(orig.id), "data-notr": "" }, orig.title)));
    if (kids.length) {
      box.append(el("p", { class: "label", style: "margin:12px 0 6px" }, kids.length === 1 ? "1 variatie" : kids.length + " variaties"));
      kids.forEach(y => box.append(card(y)));
    }
  };
  const known = x.basedOn && ((cache || []).find(y => y.id === x.basedOn) || seen[x.basedOn]);
  show(known || null);
  if (x.basedOn && !known) lib().get(x.basedOn).then(o => { if (o && !isHidden(o)) show(o); }).catch(() => {});
  return box;
}
// "Jam hierover" on a drum groove: an exercise of yours where the app plays that groove and you play over it, on the
// instrument you play (only the owner for now; not for someone who only drums: for them the groove itself is the exercise)
function jamBtn(x) {
  const q = grooveOf(x), mine = myInstruments(), ins = [currentTab(), ...mine].find(k => k !== "drums" && mine.includes(k));
  if (!jamOn() || !q || !ins || !readBeat(q).length) return null;
  const b = el("button", { onclick: async () => {
    b.disabled = true;
    try {
      const { item, part } = await addPreset(jamItem(q, x.title, ins, +x.item.bpm), true);
      if (!secState(item, part).pin) await setSec(item, part, { pin: true, done: false }, true);
      location.hash = practiceHref(item, { key: part });
    } catch (e) { b.disabled = false; toast("Lukt niet: " + (e.code || e.message)); }
  } }, icon("note", 18), "Jam hierover");
  return b;
}
function libraryItemScreen(id) {
  app.className = "";
  const box = el("div");
  app.append(el("div", { class: "row", style: "margin:4px 0 12px" }, el("a", { class: "btn small", href: "#/bibliotheek" }, "← Bibliotheek")), box);
  let mine = { vote: null, fit: null, reported: false };
  const draw = x => {
    box.textContent = "";
    if (!x) return box.append(el("p", { class: "error" }, "Dit staat niet (meer) in de bibliotheek."));
    seen[id] = x;
    const own = x.uid === myUid(), owner = isOwnerUser();
    const added = songs.some(s => s.fromLib === id || s.libId === id) || routinesOf().some(r => r.fromLib === id || r.libId === id);
    put(box,
      el("div", { class: "kicker" }, kindLabel(x) + (x.type === "item" ? "" : " · " + instrumentName(x.instrument).toLowerCase())),
      el("h1", { class: "lib-title", "data-notr": "" }, x.title),
      el("div", { class: "lib-meta" },
        el("span", { class: "chip" }, LEVEL_NAMES[levelOf(x)]),
        example(x) ? el("span", { class: "chip" }, "Voorbeeld") : el("span", { class: "chip" + (isProven(x) ? " ok" : "") }, isProven(x) ? "Bewezen" : "Nieuw"),
        x.author ? el("span", { class: "hint", style: "margin:0" }, "Gedeeld door ", el("span", { "data-notr": "" }, x.author)) : null),
      (x.tags || []).length ? el("div", { class: "lib-meta" }, x.tags.map(t => el("a", { class: "hint lib-tag", href: "#/bibliotheek", "data-notr": "",
        onclick: () => { filters.q = t; } }, "#" + t))) : null,
      isHidden(x) ? el("p", { class: "note warn" }, own && !owner ? "Verborgen: een paar mensen hebben dit gemeld. De eigenaar kijkt ernaar." : "Verborgen na " + x.reports + " meldingen.") : null,
      x.desc ? el("p", { class: "lib-desc", "data-notr": "" }, x.desc) : null,
      body(x),
      family(x),
      el("div", { class: "row lib-actions" },
        isRiff(x) ? el("p", { class: "hint", style: "margin:0;flex-basis:100%" }, "Kies hem bij een oefening: Wat speelt mee → Riff → Riff kiezen.")
          : added ? el("span", { class: "chip ok" }, icon("check", 14), " Staat in je lijst")
          : el("button", { class: "primary", onclick: () => addToMine(x) }, "➕ Toevoegen aan mijn oefenlijst"),
        jamBtn(x),
        own ? null : thumbs(x),
        el("button", { class: "small", onclick: () => shareLink(x) }, "🔗 Link"),
        grooveOf(x) ? el("a", { class: "btn small", href: DRUMSHEET + "/?" + grooveOf(x), target: "_blank", rel: "noopener" }, "🥁 Openen in Drumsheet") : null,
        // a teacher: straight into a student's homework
        teacherOk && x.type === "item" && x.item && moduleOf(x.kind) ? el("button", { class: "small", onclick: () =>
          import("./teacher.js").then(t => t.giveAsHomework(Object.assign({}, x.item, { title: (x.orig || x).title }))) }, "📝 Geef als huiswerk") : null),
      own ? null : fitBlock(x),
      own || owner ? authorTools(x) : null,
      isCurator() && !own ? shelfTools(x, draw) : null,
      owner && !example(x) ? el("button", { class: "small ghost", onclick: () => translateForm(x, draw) }, "🌐 Vertalingen") : null,
      owner && x.reports > 0 ? reportTools(x) : null,
      own || mine.reported ? (mine.reported ? el("p", { class: "hint" }, "Je hebt dit gemeld. Bedankt.") : null)
        : el("button", { class: "small ghost lib-report", onclick: () => reportForm(x, () => { mine.reported = true; x.reports = (x.reports || 0) + 1; x.hidden = x.reports >= HIDE_AT; draw(x); }) }, "Melden"));
  };
  // 👍 / 👎: tap again to take it back; switching moves your vote
  let voting = false;
  const thumbs = x => el("span", { class: "seg lib-thumbs", style: "margin:0" }, [["up", "👍", "Goed"], ["down", "👎", "Niet goed"]].map(([v, sym, label]) => {
    const on = mine.vote === v;
    return el("button", { type: "button", class: on ? "on" : "", "aria-pressed": on ? "true" : "false", title: label, onclick: async () => {
      if (voting) return;                                  // a vote on its way: a second tap waits for it
      voting = true;
      const prev = mine.vote, next = on ? null : v, before = { helped: x.helped || 0, down: x.down || 0, shelf: x.shelf };
      mine.vote = next;
      x.helped = before.helped + (next === "up") - (prev === "up"); x.down = before.down + (next === "down") - (prev === "down");
      draw(x);
      try { const { vote, ...now } = await lib().vote(id, next); mine.vote = vote; Object.assign(x, now); if (box.isConnected) draw(x); }
      catch (e) { mine.vote = prev; Object.assign(x, before); draw(x); toast("Stemmen mislukt: " + (e.code || e.message)); }
      finally { voting = false; }
    } }, example(x) ? sym : sym + " " + (v === "up" ? x.helped || 0 : x.down || 0));
  }));
  // after practising: too easy / just right / too hard (changing your answer is fine)
  const fitBlock = x => el("div", { class: "lib-fit" },
    el("span", { class: "hint", style: "margin:0" }, "Geoefend? Hoe was het?"),
    el("div", { class: "seg", style: "margin:0" }, ["easy", "right", "hard"].map(v => el("button", { type: "button", class: mine.fit === v ? "on" : "", onclick: async () => {
      if (mine.fit === v) return;
      const prev = mine.fit;
      x.fit = Object.assign({ easy: 0, right: 0, hard: 0 }, x.fit); x.fit[v]++; if (prev) x.fit[prev]--;
      mine.fit = v; draw(x);
      try { await lib().fit(id, v, prev); toast("Bedankt! Zo vindt iedereen het juiste niveau."); }
      catch (e) { x.fit[v]--; if (prev) x.fit[prev]++; mine.fit = prev; draw(x); toast("Bewaren mislukt: " + (e.code || e.message)); }
    } }, FIT_NAMES[v]))));
  const show = () => draw(seen[id] || null);
  if (seen[id]) show(); else box.append(el("p", { class: "hint" }, "Laden…"));
  Promise.all([lib().get(id), lib().mine(id)]).then(([x, m]) => { mine = m; if (box.isConnected) draw(x); })
    .catch(e => { if (box.isConnected) { box.textContent = ""; box.append(el("p", { class: "error" }, e.code === "permission-denied" ? "Dit kan je (nog) niet openen." : "Laden mislukt: " + (e.code || e.message))); } });
}

// what it is: the module's own preview, a routine's steps, or the theory text with its notation
function riffCard(x) {
  const r = riffOf(x);
  return r && el("section", { class: "card" }, el("div", { class: "riff-item" }, playBtn(r, () => null), el("div", { class: "grow" }, aboutLine(r))), el("pre", { class: "tab" + (r.bars > 8 ? " long" : ""), "data-notr": "" }, riffTab(r, innerWidth > 700 ? 2 : 1)));
}
function body(x) {
  if (isRiff(x) && riffOf(x)) return riffCard(x);
  if (x.type === "item") {
    const m = moduleOf(x.kind);
    if (!m) return el("p", { class: "hint" }, "Dit soort oefening kent deze versie van de app nog niet.");
    let prev = null;
    try { prev = m.preview(asItem(x, x.item)); } catch (e) { console.warn(e); }
    return prev ? el("section", { class: "card" }, el("div", { class: "fb-wrap" }, prev)) : null;
  }
  if (x.type === "routine") {
    const steps = (x.routine && x.routine.steps) || [];
    const min = steps.reduce((a, s) => a + (+s.min || 0), 0);
    return el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, steps.length + (steps.length === 1 ? " stap" : " stappen") + " · " + min + " min"),
      steps.map((st, i) => {
        const m = st.item && moduleOf(st.item.kind);
        const t = m ? m.title(st.item) : st.label || "Vrij oefenen";
        const row = el("details", { class: "lib-step" }, el("summary", null, el("span", { class: "rnum" }, String(i + 1)),
          el("span", { class: "grow", "data-notr": m ? null : "" }, t), el("span", { class: "hint", style: "margin:0" }, st.min + " min")));
        if (m) row.addEventListener("toggle", () => { if (row.open && row.children.length === 1) { try { row.append(el("div", { class: "fb-wrap" }, m.preview(asItem(x, Object.assign({ title: t }, st.item))))); } catch (e) {} } }, { once: false });
        return row;
      }));
  }
  const th = x.theory || {};
  return el("section", { class: "card lib-theory" },
    String(th.text || "").split(/\n{2,}/).map(p => el("p", { "data-notr": "" }, p)),
    th.abc ? sheet(th.abc) : null);
}

// ---- add a copy to your own list ----
async function ensureInstrument(k) {
  if (instrumentsChosen() && !meta.instruments.includes(k)) {
    meta.instruments = meta.instruments.concat(k);
    await store.saveMeta({ instruments: meta.instruments });
  }
}
// title: the library item's own title (one exercise); a step of a routine gets the module's title
async function newItem(config, x, pin, title) {
  const m = moduleOf(config.kind);
  const data = Object.assign({}, config, { created: Date.now(), updated: Date.now(), sections: { main: pin ? { pin: true } : {} }, fromLib: x.id });
  data.title = String(title || "").trim().slice(0, 120) || m.title(data);
  const id = slug(data.title).slice(0, 40) + "-" + rid().slice(0, 4);
  await store.saveSong(id, data);
  return id;
}
// a teacher: an exercise from a student's homework into your own list, as your own (so you can share it later too).
// A free exercise keeps its text, video and PDFs (those stay with the student; you can read them as their teacher).
async function addExerciseToMine(ex) {
  try {
    const m = moduleOf(ex.kind), now = Date.now();
    let data;
    if (m) {
      data = Object.assign(cleanConfig(ex), { created: now, updated: now, sections: { main: { pin: true } } });
      data.title = m.title(data);
    } else {
      data = { kind: "oefening", title: ex.title || "Oefening", artist: ex.type || "", notes: ex.text || "", files: ex.files || [],
        instrument: newItemInstrument(), created: now, updated: now, sections: { geheel: { pin: true } } };
      if (ex.video) data.video = ex.video;
    }
    await store.saveSong(slug(data.title).slice(0, 40) + "-" + rid().slice(0, 4), data);
    const k = m ? instrumentOf(data) : data.instrument;
    await ensureInstrument(k);
    await reload();
    toast("Toegevoegd aan ‘Nu oefenen’");
  } catch (e) { toast("Toevoegen mislukt: " + (e.code || e.message)); }
}
async function addToMine(x) {
  try {
    let k = x.instrument;
    if (x.type === "item") {
      if (!configOk(x.item)) return toast("Dit soort oefening kent de app (nog) niet");
      await newItem(x.item, x, true, x.title);
      k = instrumentOf(x.item);
    } else if (x.type === "routine") {
      const steps = [];
      for (const st of (x.routine && x.routine.steps) || []) {
        if (st.item) { if (!configOk(st.item)) continue; steps.push({ song: await newItem(st.item, x, false), part: "main", min: Math.max(1, Math.min(120, +st.min || 5)) }); }
        else steps.push({ label: String(st.label || "").slice(0, 80), min: Math.max(1, Math.min(120, +st.min || 5)) });
      }
      if (!steps.length) return toast("Deze routine heeft niets dat de app kan maken");
      meta.routines = routinesOf().concat([{ id: rid(), title: x.title.slice(0, 60), steps, fromLib: x.id }]);
      await store.saveMeta({ routines: meta.routines });
    } else {
      // a theory card: an exercise with the text (and the notation) on its practice screen
      const th = x.theory || {};
      await store.saveSong(slug(x.title).slice(0, 40) + "-" + rid().slice(0, 4), { kind: "oefening", title: x.title, artist: "Theorie",
        notes: String(th.text || ""), abc: th.abc || "", instrument: x.instrument, files: [], created: Date.now(), updated: Date.now(),
        sections: { geheel: { pin: true } }, fromLib: x.id });
    }
    await ensureInstrument(k);
    if (currentTab() !== "all" && currentTab() !== k && myInstruments().includes(k)) setTab(k);
    await reload();
    toast(x.type === "routine" ? "Routine toegevoegd" : "Toegevoegd aan ‘Nu oefenen’");
  } catch (e) { toast("Toevoegen mislukt: " + (e.code || e.message)); }
}

async function shareLink(x) {
  const url = linkTo(x);
  if (navigator.share) { try { await navigator.share({ title: x.title, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(url); toast("Link gekopieerd"); } catch (e) { showCopy("Kopieer de link:", url); }
}

const WHY = [["copy", "Een liedje of materiaal van iemand anders"], ["wrong", "Klopt niet"], ["rude", "Ongepast"], ["other", "Iets anders"]];
function reportForm(x, done) {
  const why = WHY;
  let pick = "copy";
  const text = el("textarea", { rows: 2, maxlength: 250, placeholder: "Wat is er mis? (mag leeg)" });
  const opts = el("div", { class: "lib-why" }, why.map(([k, t], i) => el("label", { class: "check" },
    el("input", { type: "radio", name: "why", checked: i === 0, onchange: () => { pick = k; } }), el("span", null, t))));
  const send = async () => {
    try { await lib().report(x.id, (pick + ": " + text.value.trim()).slice(0, 300)); ov.remove(); done(); toast("Gemeld. Bedankt, we kijken ernaar."); }
    catch (e) { toast("Melden mislukt: " + (e.code || e.message)); }
  };
  const ov = overlay("Melden",
    el("p", { class: "hint", style: "margin-top:0" }, "Na een paar meldingen verdwijnt het uit de bibliotheek tot de eigenaar ernaar gekeken heeft."),
    opts, field("Uitleg", text),
    el("div", { class: "row" }, el("button", { class: "primary", onclick: send }, "Melden"), el("button", { onclick: () => ov.remove() }, "Annuleren")));
}

// the owner: the title and description in other languages (stored as i18n.<lang>; shown to people who use the app in
// that language, also on the public pages). Empty = as written.
function translateForm(x, redraw, why) {
  const own = x.orig || x, now = x.i18n || {};
  const rows = Object.keys(LANGS).map(l => {
    const t = el("input", { maxlength: 80, value: (now[l] || {}).title || "", placeholder: own.title }),
      d = el("textarea", { rows: 2, maxlength: 1000, placeholder: own.desc || "" }, (now[l] || {}).desc || "");
    return { l, t, d, box: el("fieldset", { class: "lib-tr" }, el("legend", { "data-notr": "" }, LANGS[l]), field("Titel", t), field("Uitleg", d)) };
  });
  const save = async () => {
    const i18n = {};
    rows.forEach(({ l, t, d }) => { const title = t.value.trim(), desc = d.value.trim(); if (title || desc) i18n[l] = Object.assign(title ? { title } : {}, desc ? { desc } : {}); });
    try {
      await lib().setI18n(x.id, i18n);
      const base = Object.assign({}, x, x.orig || {}, { i18n }); delete base.orig;
      const fresh = localized(base);
      if (cache) cache = cache.map(y => y.id === x.id ? fresh : y);
      ov.remove(); toast("Bewaard"); redraw(fresh);
    } catch (e) { toast("Bewaren mislukt: " + (e.code || e.message)); }
  };
  const ov = overlay("Vertalingen",
    why ? el("p", { class: "note", style: "margin-top:0" }, why) : null,
    el("p", { class: "hint", style: "margin-top:0" }, "Leeg laten = zoals het geschreven is. Past de maker het later aan, kijk dan ook hier even."),
    ...rows.map(r => r.box),
    el("div", { class: "row" }, el("button", { class: "primary", onclick: save }, "Bewaren"), el("button", { onclick: () => ov.remove() }, "Annuleren")));
}

// the owner, on a reported item: why, and keep it or delete it
function reportTools(x) {
  const reasons = el("div", { class: "hint" }, "…");
  lib().reasons(x.id).then(list => { reasons.textContent = ""; list.forEach(r => {
    // stored as "<key>: <their words>"
    const m = String(r.reason || "").match(/^(\w+): ?([\s\S]*)$/), w = m && WHY.find(([k]) => k === m[1]);
    reasons.append(el("p", { class: "note" }, el("b", null, w ? w[1] : "Iets anders"), m && m[2] ? el("span", { "data-notr": "" }, " · " + m[2]) : null));
  }); }).catch(() => { reasons.textContent = ""; });
  return el("section", { class: "card", style: "border:2px solid var(--pin)" },
    el("p", { class: "label", style: "margin-top:0" }, x.reports + " keer gemeld"), reasons,
    el("div", { class: "row" },
      el("button", { class: "small primary", onclick: async () => {
        try { await lib().clearReports(x.id); x.reports = 0; x.hidden = false; toast("Staat er weer voor iedereen"); route(); } catch (e) { toast("Bewaren mislukt: " + (e.code || e.message)); }
      } }, "Bekeken, mag blijven"),
      el("button", { class: "small ghost danger", onclick: () => removeItem(x) }, "🗑 Verwijderen")));
}
function shelfTools(x, draw) {
  const to = x.shelf === "proven" ? "new" : "proven";
  if (to === "new" && scoreOf(x) >= PROVEN_AT) return null;      // proven by votes: stays
  return el("div", { class: "row" }, el("button", { class: "small", onclick: async () => {
    try { await lib().setShelf(x.id, to); x.shelf = to; draw(x); toast(to === "proven" ? "Staat nu bij Bewezen" : "Terug bij Nieuw"); }
    catch (e) { toast("Bewaren mislukt: " + (e.code || e.message)); }
  } }, to === "proven" ? "✓ Naar Bewezen" : "Terug naar Nieuw"));
}
async function removeItem(x) {
  if (!(await ask("‘" + x.title + "’ uit de bibliotheek halen? Wie het al toevoegde, houdt zijn kopie.", { yes: "Verwijderen", danger: true }))) return;
  try {
    await lib().remove(x.id);
    const src = songs.find(s => s.libId === x.id);
    if (src) await store.saveSong(src.id, { libId: null });
    const r = routinesOf().find(y => y.libId === x.id);
    if (r) { delete r.libId; await store.saveMeta({ routines: meta.routines }); }
    // a riff of yours that was shared: it can be shared again
    if (isRiff(x)) for (const s of songs) for (const [k, sec] of Object.entries(s.sections || {})) {
      if (sec && (sec.riffs || []).some(q => q.libId === x.id)) await setSec(s, k, { riffs: sec.riffs.map(q => { if (q.libId !== x.id) return q; const { libId, ...rest } = q; return rest; }) }, true);
    }
    if (cache) cache = cache.filter(y => y.id !== x.id);
    delete seen[x.id];
    toast("Verwijderd");
    location.hash = "#/bibliotheek";
  } catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); }
}

// the author: edit the text, update the exercise from your own (changed) version, or take it out
function authorTools(x) {
  const src = x.type === "item" ? songs.find(s => s.libId === x.id) : x.type === "routine" ? routinesOf().find(r => r.libId === x.id) : null, riff = isRiff(x) ? allRiffs().find(r => r.libId === x.id) : null;
  return el("div", { class: "row" },
    el("button", { class: "small", onclick: () => shareForm(x, { edit: true, src: src || riff }) }, "✏️ Bewerken"),
    el("button", { class: "small ghost danger", onclick: () => removeItem(x) }, "🗑 Uit de bibliotheek"));
}

// ---- sharing ----
function recordForItem(s) {
  const c = cleanConfig(s);
  return { type: "item", kind: moduleOf(s.kind).kind, item: c, instrument: instrumentOf(s), title: s.title.slice(0, 80), desc: "", tags: [], level: "medium", author: "" };
}
function recordForRoutine(r) {
  const { steps } = routineSteps(r);
  const first = steps.find(st => st.item);
  return { type: "routine", kind: null, routine: { steps }, instrument: first ? instrumentOf(first.item) : newItemInstrument(), title: r.title.slice(0, 80), desc: "", tags: [], level: "medium", author: "" };
}
function recordForRiff(r) {
  const item = { kind: "riff", ins: r.ins, bars: r.bars, count: r.count, unit: r.unit, notes: r.notes };
  if (r.tuning) item.tuning = r.tuning;
  if (r.sound) item.sound = r.sound;
  return { type: "item", kind: "riff", item, instrument: r.ins, title: r.name.slice(0, 80), desc: "", tags: [], level: "medium", author: "" };
}
// share a written riff (screens/riffs.js); done(id): it is in the library now. A recording isn't shared: too big, and it's you
async function shareRiff(r, done) {
  if (r.fid || !riffOk(r)) return;
  const rec = recordForRiff(r), all = (await libraryList().catch(() => [])).filter(isRiff);
  if ((r.libId && all.some(x => x.id === r.libId)) || all.some(x => sig(x.item) === sig(rec.item))) return toast("Dit staat al in de bibliotheek", 3500);
  const orig = r.fromLib && all.find(x => x.id === r.fromLib);
  if (orig) Object.assign(rec, { basedOn: orig.id, level: orig.level || rec.level, tags: (orig.tags || []).slice(0, 6) });
  shareForm(rec, { stay: true, what: { done } });
}
// after sharing: your own item / routine remembers its library id
async function remember(what, id) {
  if (what.song) { what.song.libId = id; await store.saveSong(what.song.id, { libId: id }); }
  else if (what.routine) { what.routine.libId = id; await store.saveMeta({ routines: meta.routines }); }
  else if (what.done) what.done(id);
}

// in the ⋯ menu of an exercise: its link, and (when it isn't there yet) putting it in the library
const shareMenu = s => !shareable(s) || !libraryVisible() ? [] : [
  ["link", "Link sturen", () => sendLink(s)],
  s.libId ? null : ["library", "Delen in de bibliotheek", () => shareItem(s)]];
// a link shows an item of the library: yours there, or the one you took it from (unchanged). Not there yet: first the
// form to share it, which then sends the link right away
async function sendLink(s) {
  const id = s.libId || s.fromLib;
  if (id) {
    let x;
    try { x = await lib().get(id); }
    catch (e) { if (e.code !== "permission-denied") return toast("Laden mislukt: " + (e.code || e.message)); }
    if (x && (s.libId || (x.item && sig(x.item) === sig(cleanConfig(s))))) return shareLink(x);
  }
  return shareItem(s, { link: true });
}

async function shareItem(s, { link = false } = {}) {
  if (!shareable(s)) return toast("Alleen oefeningen die de app zelf maakt kunnen gedeeld worden");
  if (s.libId && (await lib().get(s.libId).catch(() => null))) { location.hash = "#/bibliotheek/" + encodeURIComponent(s.libId); return toast("Dit staat al in de bibliotheek"); }
  if (!configOk(cleanConfig(s))) return toast("Te groot om te delen: een groove mag hoogstens 32 maten zijn");
  const rec = recordForItem(s);
  // taken from the library: the same as there, or your variation of it
  if (s.fromLib) {
    const orig = await lib().get(s.fromLib).catch(() => null);
    if (orig && orig.item && sig(orig.item) === sig(rec.item))
      return toast("Dit komt al uit de bibliotheek. Verander er iets aan, dan kan je het delen als variatie.", 4500);
    if (orig) { rec.basedOn = s.fromLib; Object.assign(rec, { level: orig.level || rec.level, tags: (orig.tags || []).slice(0, 6) }); }
  }
  shareForm(rec, { what: { song: s }, link });
}
async function shareRoutine(r) {
  if (r.fromLib) return toast("Dit komt al uit de bibliotheek");
  if (r.libId && (await lib().get(r.libId).catch(() => null))) { location.hash = "#/bibliotheek/" + encodeURIComponent(r.libId); return toast("Dit staat al in de bibliotheek"); }
  const { steps, left } = routineSteps(r);
  if (!steps.some(st => st.item)) return toast("Een routine deel je met minstens één oefening die de app maakt");
  shareForm(recordForRoutine(r), { what: { routine: r }, left });
}

// title, a few words on why it works, level, tags, your name; theory: the text and notation too
function shareForm(x, opts = {}) {
  const edit = !!opts.edit, theory = x.type === "theory";
  if (edit) opts.was = { title: (x.orig || x).title, desc: (x.orig || x).desc || "" };
  const own = x.orig || x;   // the words as written, not a translation (core/library.js localized)
  const title = el("input", { value: own.title || "", maxlength: 80, placeholder: theory ? "bv. Waarom een majeurtoonladder zo klinkt" : "" });
  const desc = el("textarea", { rows: 3, maxlength: 1000, placeholder: "Waarvoor is het goed? Een tip om het te oefenen? (mag leeg)" }, own.desc || "");
  const tags = el("input", { value: (x.tags || []).join(", "), placeholder: "bv. rudiment, opwarmen, blues" });
  const author = el("input", { value: edit ? x.author || "" : firstName(), maxlength: 40, placeholder: "Je naam (mag leeg)" });
  let level = x.level || "medium";
  const lv = el("div", { class: "seg", style: "margin:0" });
  const drawLv = () => { lv.textContent = ""; LEVELS.forEach(k => lv.append(el("button", { type: "button", class: level === k ? "on" : "", onclick: () => { level = k; drawLv(); } }, LEVEL_NAMES[k]))); };
  drawLv();
  // theory: the text, an instrument, and maybe a small example in abc notation (shown as you type)
  let text = null, abc = null, ins = null;
  const abcView = el("div");
  if (theory) {
    text = el("textarea", { rows: 8, maxlength: 3000, placeholder: "Een paar alinea's. Een lege regel begint een nieuwe alinea." }, (x.theory || {}).text || "");
    abc = el("textarea", { rows: 3, maxlength: 600, placeholder: "X:1\nK:C\nC D E F | G A B c |]" }, (x.theory || {}).abc || "");
    ins = el("select");
    Object.entries(INSTRUMENTS).forEach(([k, v]) => ins.append(el("option", { value: k, selected: k === (x.instrument || newItemInstrument()) }, v.name)));
    let t = null;
    const showAbc = () => { abcView.textContent = ""; if (abc.value.trim()) abcView.append(sheet(abc.value.trim())); };
    abc.oninput = () => { clearTimeout(t); t = setTimeout(showAbc, 400); };
    showAbc();
  }
  const proven = !edit && isCurator() ? el("input", { type: "checkbox", checked: true }) : null;
  const src = opts.src;
  const refresh = edit && src ? el("input", { type: "checkbox" }) : null;
  // a drum groove: change the notes too, in the Drumsheet editor (modules/groove.js form, without its own name field)
  const grooveEdit = edit && x.type === "item" && x.item && x.item.groove && moduleOf(x.kind) && moduleOf(x.kind).form
    ? moduleOf(x.kind).form(x.item, el("div", { class: "fb-wrap" })) : null;
  const save = async () => {
    const t = title.value.trim();
    if (t.length < 3) return toast("Een titel van minstens 3 letters");
    const rec = { title: t.slice(0, 80), desc: desc.value.trim().slice(0, 1000), tags: tagsFrom(tags.value), level, author: author.value.trim().slice(0, 40) };
    if (theory) {
      if (text.value.trim().length < 20) return toast("Schrijf wat meer uitleg");
      rec.theory = { text: text.value.trim().slice(0, 3000) };
      if (abc.value.trim()) rec.theory.abc = abc.value.trim().slice(0, 600);
      rec.instrument = ins.value;
    }
    if (grooveEdit) {
      const g = grooveEdit.read();
      if (g && (g.groove !== x.item.groove || g.bpm !== x.item.bpm || (g.apart || false) !== (x.item.apart || false))) {
        const item = Object.assign({}, x.item, { groove: g.groove, bpm: g.bpm }, "apart" in g ? { apart: g.apart } : {});
        if (!configOk(item)) return toast("Deze groove kan niet in de bibliotheek (hoogstens 32 maten)");
        rec.item = item;
      }
    }
    if (refresh && refresh.checked) {
      const fresh = src.steps ? recordForRoutine(src) : isRiff(x) ? recordForRiff(src) : recordForItem(src);
      if (src.steps ? !fresh.routine.steps.length : !isRiff(x) && !configOk(fresh.item)) return toast("Je versie kan niet gedeeld worden");
      Object.assign(rec, src.steps ? { routine: fresh.routine } : { item: fresh.item, kind: fresh.kind }, { instrument: fresh.instrument });
    }
    try {
      if (edit) {
        await lib().edit(x.id, rec);
        // the item as stored (the words as written, its translations) and as shown in this language
        const stored = Object.assign({}, x, x.orig || {}, rec); delete stored.orig;
        const fresh = localized(stored);
        Object.assign(x, fresh);
        if (cache) cache = cache.map(y => y.id === x.id ? fresh : y);
        ov.remove(); toast("Bewaard"); route();
        // title or explanation changed and it has translations: they follow (the owner's 🌐 Vertalingen)
        const changed = rec.title !== opts.was.title || rec.desc !== opts.was.desc;
        if (changed && isOwnerUser() && stored.i18n && Object.keys(stored.i18n).length)
          setTimeout(() => translateForm(fresh, () => route(), "Je titel of uitleg veranderde. Pas de vertalingen mee aan (of maak ze leeg)."), 300);
        return;
      }
      const id = await lib().add(Object.assign({}, x, rec, { shelf: proven && proven.checked ? "proven" : "new" }));
      if (opts.what) await remember(opts.what, id);
      forgetList();
      ov.remove();
      // it was for the link: send that, and stay where you are
      if (opts.link) return shareLink(Object.assign({}, x, rec, { id }));
      // shared from a form that is still open (homework): stay there
      if (opts.stay) return toast("Gedeeld! Het staat nu in de bibliotheek.", 3500);
      toast("Gedeeld! Dank je.");
      location.hash = "#/bibliotheek/" + encodeURIComponent(id);
    } catch (e) { toast(shareFailed(e)); }
  };
  const ov = overlay(edit ? "Bewerken" : theory ? "Theorie delen" : "Delen in de bibliotheek",
    opts.link ? el("p", { class: "note", style: "margin-top:0" }, "Een link opent een oefening uit de bibliotheek. Deel ze daar eerst, dan kan je de link meteen sturen.") : null,
    edit ? null : el("p", { class: "hint", style: "margin-top:0" }, "Iedereen met de app kan dit zien en overnemen. Alleen wat je zelf maakte: geen liedjes of materiaal van anderen."),
    !edit && !theory ? el("p", { class: "label", style: "margin-top:0" }, kindLabel(x)) : null,
    !edit && x.type === "item" && moduleOf(x.kind) ? el("div", { class: "fb-wrap" }, (() => { try { return moduleOf(x.kind).preview(asItem({ id: "new", title: x.title }, x.item)); } catch (e) { return null; } })()) : null,
    !edit && isRiff(x) ? riffCard(Object.assign({ id: "new" }, x)) : null,
    !edit && x.basedOn ? el("p", { class: "note" }, "Je deelt dit als variatie: het origineel en jouw versie verwijzen naar elkaar.") : null,
    opts.left && opts.left.length ? el("p", { class: "note" }, "Gaat niet mee (liedjes en huiswerk blijven bij jou): ", el("span", { "data-notr": "" }, opts.left.join(", "))) : null,
    field("Titel", title),
    theory ? field("Voor", ins) : null,
    theory ? field("Uitleg", text) : null,
    theory ? field("Notenvoorbeeld (abc, mag leeg)", abc) : null, theory ? abcView : null,
    theory ? null : field("Waarom het werkt", desc),
    el("p", { class: "label", style: "margin:4px 0 6px" }, "Niveau"), lv,
    field("Tags", tags, "Met komma's ertussen, hoogstens 6."),
    field("Gedeeld door", author),
    grooveEdit ? el("p", { class: "label", style: "margin:8px 0 6px" }, "De groove") : null,
    ...(grooveEdit ? grooveEdit.content.slice(1, -1) : []),   // not its name field, nor its hint about the tempo ladder
    refresh ? el("label", { class: "check" }, refresh, el("span", null, "Ook de oefening zelf bijwerken met mijn versie")) : null,
    proven ? el("label", { class: "check" }, proven, el("span", null, "Meteen bij Bewezen")) : null,
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: save }, edit ? "Opslaan" : "📤 Delen"),
      el("button", { onclick: () => ov.remove() }, "Annuleren")));
  title.focus();
}
function theoryForm() {
  shareForm({ type: "theory", kind: null, title: "", desc: "", tags: [], level: "easy", instrument: newItemInstrument(), theory: { text: "" } });
}

// ---- teachers: an exercise from homework into the library, and one from the library into homework ----
// a row to tap in a picker (a div: the groove preview's ▶ is a button, which can't sit inside a button)
function pickRow(onpick, ...kids) {
  return el("div", { class: "rrow pick-row", role: "button", tabindex: "0", onclick: onpick,
    onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onpick(); } } }, el("div", { class: "grow" }, ...kids));
}
const sig = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
async function libraryList() { if (!fresh()) await loadList(); return cache || []; }
// 📤 on an exercise in the homework form (screens/teacher.js): only what the app makes, and not twice
async function shareExercise(ex) {
  if (!moduleOf(ex.kind)) return toast("Alleen oefeningen die de app zelf maakt kunnen gedeeld worden (geen PDF's, tekst of video)", 4500);
  const rec = recordForItem(ex);
  if (!configOk(rec.item)) return toast("Te groot om te delen: een groove mag hoogstens 32 maten zijn");
  const same = (await libraryList().catch(() => [])).find(y => y.type === "item" && y.item && sig(y.item) === sig(rec.item));
  if (same) return toast("Dit staat al in de bibliotheek", 3500);
  shareForm(rec, { stay: true });
}
// "📚 Uit de bibliotheek" in the homework form: an exercise of the library for this student's instrument; onPick gets
// it as an exercise (the teacher can still add a goal and tempos)
// only: just these ones (x => true / false; a groove to jam over)
async function pickFromLibrary(instrument, onPick, only) {
  const q = el("input", { type: "search", placeholder: "Zoeken of tag", class: "pick-q" });
  const list = el("div", { class: "hw-exlist pick-list" }, el("p", { class: "hint" }, "Laden…"));
  const ov = overlay("Uit de bibliotheek", q, list, el("div", { class: "row", style: "margin-top:12px" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
  const all = (await libraryList().catch(() => [])).filter(x => x.type === "item" && x.item && moduleOf(x.kind) && !isHidden(x) &&
    (!instrument || !x.instrument || x.instrument === instrument) && (!only || only(x))).sort(byBest);
  const draw = () => {
    const words = q.value.trim().toLowerCase().replace(/^#/, "");
    const hits = all.filter(x => !words || (x.title + " " + (x.desc || "") + " " + (x.tags || []).join(" ")).toLowerCase().includes(words)).slice(0, 80);
    list.textContent = "";
    if (!hits.length) list.append(el("p", { class: "empty" }, all.length ? "Niets gevonden." : "Nog niets in de bibliotheek voor dit instrument."));
    hits.forEach(x => list.append(pickRow(() => { ov.remove(); onPick(Object.assign({}, x.item, { title: (x.orig || x).title })); },
      el("div", { class: "kicker" }, kindLabel(x) + " · " + LEVEL_NAMES[levelOf(x)]), el("div", { class: "t", "data-notr": "" }, x.title),
      grooveOf(x) ? grooveCardPreview(grooveOf(x), "pick-" + x.id) : null)));
  };
  q.oninput = draw;
  draw();
  q.focus();
}

// "📤 Delen" on the library: pick one of your exercises or routines, or write a theory card
function sharePicker() {
  const items = songs.filter(s => shareable(s) && !s.libId);
  const routines = routinesOf().filter(r => !r.libId && !r.fromLib);
  const go = f => () => { ov.remove(); f(); };
  const pickItem = el("select", { "aria-label": "Oefening" });
  pickItem.append(el("option", { value: "" }, "Kies een oefening…"));
  items.forEach(s => pickItem.append(el("option", { value: s.id }, s.title)));
  const pickRoutine = el("select", { "aria-label": "Routine" });
  pickRoutine.append(el("option", { value: "" }, "Kies een routine…"));
  routines.forEach(r => pickRoutine.append(el("option", { value: r.id }, r.title)));
  pickItem.onchange = () => { const s = songs.find(y => y.id === pickItem.value); if (s) { ov.remove(); shareItem(s); } };
  pickRoutine.onchange = () => { const r = routinesOf().find(y => y.id === pickRoutine.value); if (r) { ov.remove(); shareRoutine(r); } };
  const ov = overlay("Wat wil je delen?",
    items.length ? field("Een oefening uit je lijst", pickItem) : el("p", { class: "hint" }, "Oefeningen die je met + maakt (een toonladder, een rudiment, een groove…) kan je hier delen."),
    routines.length ? field("Een routine", pickRoutine) : null,
    el("div", { class: "row" }, el("button", { onclick: go(theoryForm) }, "📖 Theorie schrijven")),
    el("div", { class: "row", style: "margin-top:18px" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
}

export { libraryMineScreen, libraryList, libReturn, weekCard, addExerciseToMine, body, card, configOk, pickFromLibrary, pickRow, riffOf, isRiff, shareExercise, shareRiff, instrumentName, kindLabel, libraryItemScreen, libraryScreen, publicLink, shareItem, shareMenu, shareRoutine, shareable };
