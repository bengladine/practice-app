// ================= the public exercise library (practime.app/library/) =================
// Read-only, no sign-in: everything not hidden once the owner opened the library, Bewezen first, with its 👍/👎.
// ?id=<id> = one item.
// It is the app's own code (the same cards, previews and notation as #/bibliotheek, screens/library.js); main.js sees
// window.__publicPage and skips signing in. "Toevoegen aan mijn oefenlijst" opens the item in the app
// (#/bibliotheek/<id>), where you sign in and get your copy (and can vote). The rules allow exactly this query:
// hidden == false.
import { showCopy } from "../core/ask.js";
import "../main.js";
import { APP_NAME } from "../core/brand.js";
import { app, el, put, toast } from "../core/dom.js";
import { INSTRUMENTS, instrumentLabel } from "../core/instruments.js";
import { langReady } from "../core/i18n.js";
import { LEVELS, LEVEL_NAMES, byBest, isProven, levelOf, localized } from "../core/library.js";
import { FB } from "../core/store.js";
import { firebaseConfig } from "../firebase-config.js";
import { hasPage } from "./pages.js";
import { MODULES, instrumentsOf, moduleOf } from "../modules/index.js";
import { PAGE, backToCard, body, card, instrumentName, isRiff, kindLabel, moreButton, publicLink } from "../screens/library.js";

const params = new URLSearchParams(location.search);
// one item: ?id=<id> (older links), or its own page /library/<id>/ (/en/library/<id>/ …, tools/build-pages.mjs)
const ID = params.get("id") || (location.pathname.match(/\/library\/([\w-]+)\/?$/) || [])[1] || null;
// the built site has a page per item; locally (app/ as it is) only ?id= exists
const BUILT = !!document.querySelector('link[rel="alternate"][hreflang]');
const libRoot = () => location.pathname.replace(/library\/.*$/, "library/");
const inApp = id => "./" + (id ? "#/bibliotheek/" + encodeURIComponent(id) : "");
// (in a language the item isn't translated into: its page as written; the app around it stays in your language)
const PATH_LANG = (location.pathname.match(/\/([a-z]{2})\/library\//) || [])[1] || "nl";
const here = x => BUILT ? (hasPage(x, PATH_LANG) ? libRoot() : libRoot().replace(/[a-z]{2}\/library\/$/, "library/")) + x.id + "/" : "library/?id=" + encodeURIComponent(x.id) + (params.has("emu") ? "&emu" : "");

async function database() {
  const { initializeApp } = await import(FB + "firebase-app.js");
  const F = await import(FB + "firebase-firestore.js");
  const db = F.getFirestore(initializeApp(firebaseConfig));
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && params.has("emu")) F.connectFirestoreEmulator(db, "127.0.0.1", 8080);
  return { F, db };
}

function header() {
  return el("div", { class: "top" },
    el("a", { class: "grow app-name pub-brand", href: ID ? (BUILT ? libRoot() : "library/" + (params.has("emu") ? "?emu" : "")) : "./" }, APP_NAME, el("span", null, " · Bibliotheek")),
    el("a", { class: "btn small primary", href: "./" }, "Open de app"));
}
const footer = () => el("p", { class: "hint pub-foot" }, "Gedeeld door muzikanten in " + APP_NAME + ". Alleen wat de app zelf kan maken: geen liedjes of materiaal van anderen. Iets mis? Meld het in de app.");

async function start() {
  await langReady();
  app.textContent = "";
  app.append(header());
  const box = el("div", null, el("p", { class: "hint" }, "Laden…"));
  app.append(box, footer());
  let F, db;
  try {
    ({ F, db } = await database());
    const cfg = await F.getDoc(F.doc(db, "libraryConfig", "main"));
    if (!cfg.exists() || !cfg.data().open) { box.textContent = ""; box.append(el("p", { class: "empty" }, "De bibliotheek is nog niet open. Binnenkort!")); return; }
    if (ID) {
      const d = await F.getDoc(F.doc(db, "library", ID));
      return showItem(box, localized(Object.assign({ id: d.id }, d.data())));
    }
    const q = await F.getDocs(F.query(F.collection(db, "library"), F.where("hidden", "==", false)));
    // riffs: only in the app, and only for the owner for now (screens/library.js forMe)
    showList(box, q.docs.map(d => localized(Object.assign({ id: d.id }, d.data()))).filter(x => !isRiff(x)));
  } catch (e) {
    box.textContent = "";
    // a link to something not (or no longer) public: it may still be in the app for people with access
    box.append(el("p", { class: "empty" }, e.code === "permission-denied" ? "Dit staat niet (meer) in de openbare bibliotheek." : "Laden mislukt: " + (e.code || e.message)),
      ID && e.code === "permission-denied" ? el("a", { class: "btn", href: inApp(ID) }, "Openen in de app") : null);
  }
}

const filters = { ins: "", kind: "", level: "", q: "" };
function showList(box, all) {
  document.title = "Bibliotheek – " + APP_NAME;
  box.textContent = "";
  const ins = el("select", { "aria-label": "Instrument" }), kind = el("select", { "aria-label": "Soort" }), level = el("select", { "aria-label": "Niveau" });
  const q = el("input", { type: "search", placeholder: "Zoeken of tag", "aria-label": "Zoeken" });
  const list = el("div");
  // only the instruments and kinds that are in it
  ins.append(el("option", { value: "" }, "Alle instrumenten"));
  Object.entries(INSTRUMENTS).filter(([k]) => all.some(x => x.instrument === k)).forEach(([k, v]) => ins.append(el("option", { value: k }, v.name)));
  const fillKinds = () => {
    kind.textContent = "";
    kind.append(el("option", { value: "" }, "Alles"));
    if (all.some(x => x.type === "routine")) kind.append(el("option", { value: "routine" }, "Routines"));
    if (all.some(x => x.type === "theory")) kind.append(el("option", { value: "theory" }, "Theorie"));
    MODULES.filter(m => (!filters.ins || instrumentsOf(m).includes(filters.ins)) && all.some(x => x.type === "item" && moduleOf(x.kind) === m))
      .forEach(m => kind.append(el("option", { value: m.kind, selected: filters.kind === m.kind }, m.addLabel.replace(/^\S+\s+/, ""))));
  };
  fillKinds();
  level.append(el("option", { value: "" }, "Elk niveau"));
  LEVELS.forEach(k => level.append(el("option", { value: k }, LEVEL_NAMES[k])));
  // back from an item page (the browser's ←): the same choices, cards and place (kept for this tab)
  let limit = PAGE, back = null;
  try {
    const nav = performance.getEntriesByType("navigation")[0];
    if (nav && nav.type === "back_forward") back = JSON.parse(sessionStorage.getItem("libPublicReturn") || "null");
  } catch (e) { /* none */ }
  if (back) {
    history.scrollRestoration = "manual";   // the list comes after loading: we put you back ourselves
    Object.assign(filters, back.filters); limit = back.limit || PAGE;
    ins.value = filters.ins; fillKinds(); kind.value = filters.kind; level.value = filters.level; q.value = filters.q;
  }
  list.addEventListener("click", e => {
    const a = e.target.closest("a");
    if (!a) return;
    const at = { y: window.scrollY, limit, filters, href: a.getAttribute("href"), top: a.getBoundingClientRect().top };
    try { sessionStorage.setItem("libPublicReturn", JSON.stringify(at)); } catch (err) { /* private mode */ }
  });
  const again = () => { limit = PAGE; draw(); };
  const draw = () => {
    list.textContent = "";
    const words = filters.q.trim().toLowerCase();
    const shown = all.filter(x => (!filters.ins || x.instrument === filters.ins)
      && (!filters.kind || (filters.kind === "routine" || filters.kind === "theory" ? x.type === filters.kind : x.type === "item" && moduleOf(x.kind) === moduleOf(filters.kind)))
      && (!filters.level || levelOf(x) === filters.level)
      && (!words || (x.title + " " + (x.tags || []).join(" ") + " " + (x.desc || "")).toLowerCase().includes(words)))
      .sort(byBest);
    if (!shown.length) list.append(el("p", { class: "empty" }, all.length ? "Niets voor deze keuze." : "Nog leeg. Binnenkort!"));
    shown.slice(0, limit).forEach(x => list.append(card(x, here(x))));
    if (shown.length > limit) list.append(moreButton(shown.length - limit, () => { limit += PAGE; draw(); }));
  };
  ins.onchange = () => { filters.ins = ins.value; fillKinds(); again(); };
  kind.onchange = () => { filters.kind = kind.value; again(); };
  level.onchange = () => { filters.level = level.value; again(); };
  q.oninput = () => { filters.q = q.value; again(); };
  put(box,
    el("h1", { class: "pub-title" }, "Oefenbibliotheek"),
    el("p", { class: "hint", style: "margin-top:0" }, "Oefeningen, routines en theorie gedeeld door muzikanten. Bewezen staat eerst; 👍 en 👎 tonen wat anderen ervan vonden. Neem mee wat je helpt: in de app wordt het je eigen kopie."),
    el("div", { class: "lib-filters" }, el("div", { class: "lib-selects" }, ins, kind, level), q),
    list);
  draw();
  if (back) backToCard(list, back.href, back.top, back.y || 0);
}

function showItem(box, x) {
  document.title = x.title + " – " + APP_NAME;
  box.textContent = "";
  put(box,
    el("a", { class: "btn small", href: BUILT ? libRoot() : "library/" + (params.has("emu") ? "?emu" : "") }, "← Bibliotheek"),
    el("div", { class: "kicker", style: "margin-top:14px" }, kindLabel(x) + (x.type === "item" ? "" : " · " + instrumentName(x.instrument))),
    el("h1", { class: "lib-title", "data-notr": "" }, x.title),
    el("div", { class: "lib-meta" },
      x.type === "item" && INSTRUMENTS[x.instrument] ? el("span", { class: "chip" }, instrumentLabel(x.instrument)) : null,
      isProven(x) ? el("span", { class: "chip ok" }, "Bewezen") : null,
      el("span", { class: "chip" }, LEVEL_NAMES[levelOf(x)]),
      x.helped || x.down ? el("span", { class: "hint", style: "margin:0" }, "👍 " + (x.helped || 0) + " · 👎 " + (x.down || 0)) : null,
      x.author ? el("span", { class: "hint", style: "margin:0" }, "Gedeeld door ", el("span", { "data-notr": "" }, x.author)) : null),
    (x.tags || []).length ? el("p", { class: "hint", "data-notr": "" }, x.tags.map(t => "#" + t).join(" ")) : null,
    x.desc ? el("p", { class: "lib-desc", "data-notr": "" }, x.desc) : null,
    body(x),
    el("div", { class: "row lib-actions" },
      el("a", { class: "btn primary", href: inApp(x.id) }, "➕ Toevoegen aan mijn oefenlijst"),
      // a groove: also in Drumsheet, to change or print it
      x.type === "item" && x.item && x.item.groove ? el("a", { class: "btn small", href: "https://drumsheet.app/?" + String(x.item.groove).replace(/^\?/, ""), target: "_blank", rel: "noopener" }, "Open in Drumsheet ↗") : null,
      el("button", { class: "small", onclick: async () => {
        const url = publicLink(x.id);
        if (navigator.share) { try { await navigator.share({ title: x.title, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
        try { await navigator.clipboard.writeText(url); toast("Link gekopieerd"); } catch (e) { showCopy("Kopieer de link:", url); }
      } }, "🔗 Link")),
    el("p", { class: "hint" }, "Je opent " + APP_NAME + " en logt in; de oefening komt dan in je eigen lijst. Inloggen is gratis; zonder account kan je de app ook eerst proberen."));
}

start();
