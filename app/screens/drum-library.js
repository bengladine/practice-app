import { app, el, toast } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { practiceHref, secState, setSec } from "../core/state.js";
import { byBest, isHidden, libraryVisible, myUid } from "../core/library.js";
import { grooveCardPreview } from "../modules/groove.js";
import { drillForm, moduleOf } from "../modules/index.js";
import { indepQuery } from "../modules/independence-data.js";
import { polyQuery } from "../modules/polyrhythm-data.js";
import { randomBars, readingQuery } from "../modules/reading-data.js";
import { RUDIMENTS, rudimentQuery } from "../modules/rudiment-data.js";
import { stickingView } from "../modules/rudiment.js";
import { addPreset, makeItem, ownPreset, presetGroups } from "../modules/presets.js";
import { PAGE, card, libraryList, moreButton } from "./library.js";

// ================= the library for drums: built-in categories =================
// On top of the library (when it shows drums): Grooves, Rudimenten, Polyritmes, Onafhankelijkheid and Lezen, each
// its own page (#/bibliotheek/soort/<kind>) with what the app can make by itself: a preview (drawn by Drumsheet when
// it scrolls into view), the target tempo, and "Oefenen", which makes it yours and opens it. What other drummers
// shared stays below, on the library's own page.

// Grooves and Routines also hold what other drummers shared (your own are in Mijn bibliotheek); their count comes in
// once the library list is there
const CATS = [
  ["groove", "Grooves", "drum", () => "Schrijven of plakken"],
  ["rudiment", "Rudimenten", "sticks", n => n + " rudimenten"],
  ["polyritme", "Polyritmes", "shuffle", n => n + " verhoudingen"],
  ["onafhankelijkheid", "Onafhankelijkheid", "puzzle", n => n + " oefeningen"],
  ["lezen", "Lezen", "book", n => n + " niveaus"],
  ["routines", "Routines", "routine", () => libraryVisible() ? "Van andere drummers" : "Binnenkort"]
];
const SHARED = { groove: [n => n === 1 ? "groove" : "grooves", x => x.type === "item" && x.kind === "groove"], routines: [n => n === 1 ? "routine" : "routines", x => x.type === "routine"] };
// what other drummers shared of this kind, best first
const othersOf = (all, kind) => all.filter(x => x.instrument === "drums" && SHARED[kind][1](x) && x.uid !== myUid() && !isHidden(x)).sort(byBest);
const countOf = kind => (presetGroups("drums").find(g => g.kind === kind) || { items: [] }).items.length;

// the tiles on the library's first page
function drumCategories() {
  const subs = {};
  const box = el("div", { class: "dl-cats" }, CATS.map(([kind, name, ic, sub]) =>
    el("a", { class: "card dl-cat", href: "#/bibliotheek/soort/" + kind },
      el("span", { class: "dl-cat-ic" }, icon(ic, 20)), el("span", { class: "dl-cat-t" }, name), subs[kind] = el("span", { class: "hint dl-cat-s" }, sub(countOf(kind))))));
  if (libraryVisible()) libraryList().then(all => {
    for (const k in SHARED) { const n = othersOf(all, k).length; if (n) { subs[k].textContent = ""; subs[k].append(el("span", { "data-notr": "" }, String(n) + " "), el("span", null, SHARED[k][0](n))); } }
  }).catch(() => {});
  return box;
}

// make it yours (or take the one you have), put it on "Nu oefenen" and open it
async function practise(data, btn) {
  if (!data) return;
  if (btn) btn.classList.add("busy");
  try {
    const { item, part } = await addPreset(data, true);
    if (!secState(item, part).pin) await setSec(item, part, { pin: true, done: false }, true);
    location.hash = practiceHref(item, { key: part });
  } catch (e) { if (btn) btn.classList.remove("busy"); toast("Lukt niet: " + (e.code || e.message)); }
}
const goBtn = data => {
  const b = el("button", { type: "button", class: "primary small dl-go", onclick: () => practise(data, b) }, ownPreset(data) ? "Verder oefenen" : "Oefenen");
  return b;
};
const tempoTag = d => d && d.bpm ? el("span", { class: "hint dl-tempo" }, "doel " + d.bpm + " bpm") : null;
const preview = (q, key) => q ? grooveCardPreview(q, "dl-" + key) : null;

let kickOn = false;   // Rudimenten: "Bass drum op elke tel"

function rudiments(box) {
  const draw = () => {
    box.textContent = "";
    const sw = el("input", { type: "checkbox", role: "switch", class: "mtr-sw", checked: kickOn, onchange: () => { kickOn = sw.checked; draw(); } });
    box.append(el("label", { class: "card set-row dl-switch" }, el("span", { class: "grow" }, "Bass drum op elke tel"), sw));
    [...new Set(RUDIMENTS.filter(r => r.id !== "eigen").map(r => r.group))].forEach(g => {
      box.append(el("p", { class: "add-lbl dl-group" }, g));
      RUDIMENTS.filter(r => r.group === g && r.id !== "eigen").forEach(r => {
        const d = makeItem("rudiment", kickOn ? { rud: r.id, kick: true } : { rud: r.id }, "drums");
        if (!d) return;
        box.append(el("div", { class: "card dl-item" },
          el("div", { class: "dl-row" }, el("b", { class: "grow" }, r.name), tempoTag(d)),
          el("div", { "data-notr": true }, stickingView(r)),
          el("div", { class: "dl-row" }, preview(rudimentQuery(d), d.title), el("span", { class: "grow" }), goBtn(d))));
      });
    });
    // your own sticking
    const own = el("input", { placeholder: ">RLRR >LRLL", "aria-label": "Eigen sticking", autocapitalize: "characters", "data-notr": true });
    const go = el("button", { type: "button", class: "primary small", onclick: () => {
      const d = own.value.trim() && makeItem("rudiment", { rud: "eigen", own: own.value.trim(), kick: kickOn }, "drums");
      if (!d) { own.focus(); return toast(moduleOf("rudiment").emptyMessage || "Typ een sticking, bv. RLRR LRLL"); }
      practise(d, go);
    } }, "Oefenen");
    box.append(el("div", { class: "card dl-item" }, el("b", null, "Eigen sticking"),
      el("div", { class: "dl-row", style: "margin-top:8px" }, own, go),
      el("p", { class: "hint", style: "margin:6px 0 0" }, "R en L, > voor een accent, - voor een rust.")));
  };
  draw();
}

function polyDots(a, b) {
  const line = (n, cls) => el("span", { class: "dl-dots " + cls }, Array.from({ length: n }, () => el("i")));
  return el("span", { class: "dl-poly", "aria-hidden": "true" }, line(a, "a"), line(b, "b"));
}
function polyrhythms(box) {
  box.append(el("p", { class: "hint", style: "margin:-4px 4px 4px" }, "Koebel tegen bass drum, Drumsheet speelt mee."));
  presetGroups("drums").find(g => g.kind === "polyritme").items.forEach(d =>
    box.append(el("div", { class: "card dl-item dl-row" }, polyDots(+d.a, +d.b),
      el("span", { class: "grow" }, el("b", { class: "dl-ratio" }, d.a + ":" + d.b), el("br"), tempoTag(d)),
      preview(polyQuery(d), d.title), goBtn(d))));
  box.append(advanced("Geavanceerd", "Andere geluiden, een anker, wie speelt wat, sticking.", () => drillForm("polyritme", { _new: true }, "drums")));
}
function independence(box) {
  presetGroups("drums").find(g => g.kind === "onafhankelijkheid").items.forEach(d =>
    box.append(el("div", { class: "card dl-item" },
      el("div", { class: "dl-row" }, el("b", { class: "grow" }, d.title), tempoTag(d)),
      el("div", { class: "dl-row" }, preview(indepQuery(d, 0), d.title), el("span", { class: "grow" }), goBtn(d)))));
  box.append(advanced("Zelf samenstellen", "Kies het ostinato, de stem en welke variaties.", () => drillForm("onafhankelijkheid", { _new: true }, "drums")));
}
function reading(box) {
  const list = el("div", { class: "set-list" });
  presetGroups("drums").find(g => g.kind === "lezen").items.forEach((d, i) =>
    list.append(el("div", { class: "set-row dl-level" }, el("span", { class: "dl-num" }, String(i + 1)), el("span", { class: "grow" }, d.title.split(" · ")[0]),
      preview(readingQuery(d, randomBars(d)), d.title), goBtn(d))));
  box.append(list, el("p", { class: "hint", style: "margin:8px 4px 0" }, "Elke keer nieuwe maten op dit niveau. Snare en bass drum kies je bij het oefenen."));
}
function grooves(box) {
  box.append(el("div", { class: "dl-two" },
    el("button", { type: "button", onclick: () => drillForm("groove", { _new: true }, "drums") }, icon("edit", 18), "Schrijf er een"),
    el("button", { type: "button", onclick: () => drillForm("groove", { _new: true }, "drums") }, icon("link", 18), "Plak een link")));
  sharedList(box, "groove", "Nog geen gedeelde grooves.");
}
// what other drummers shared (grooves, routines): a search, best first, a page at a time
function sharedList(box, kind, none) {
  if (!libraryVisible()) return box.append(el("p", { class: "hint" }, "Wat andere drummers delen, komt hier binnenkort."));
  const q = el("input", { type: "search", placeholder: "Zoek of kies een tag", "aria-label": "Zoeken" });
  const head = el("h2", { class: "grow" }, "Van andere drummers"), list = el("div");
  const find = el("div", { class: "lib-find" }, el("span", { class: "lib-find-ic" }, icon("search", 18)), q);
  box.append(find,
    el("div", { class: "lib-shelf" }, icon("star", 20), head), list);
  list.append(el("p", { class: "hint" }, "Laden…"));
  let all = [], limit = PAGE;
  const draw = () => {
    list.textContent = "";
    const w = q.value.trim().toLowerCase().replace(/^#/, "");
    const hits = all.filter(x => !w || (x.title + " " + (x.tags || []).join(" ") + " " + (x.desc || "")).toLowerCase().includes(w));
    if (!all.length) list.append(el("p", { class: "hint" }, none));
    else if (!hits.length) list.append(el("p", { class: "empty" }, "Niets gevonden."));
    hits.slice(0, limit).forEach(x => list.append(card(x, null, { bare: true, noKind: true })));
    if (hits.length > limit) list.append(moreButton(hits.length - limit, () => { limit += PAGE; draw(); }));
  };
  q.oninput = () => { limit = PAGE; draw(); };
  libraryList().then(xs => {
    all = othersOf(xs, kind);
    // what you shared yourself lives in Mijn bibliotheek: say so, with the way there
    const mine = xs.filter(x => x.instrument === "drums" && SHARED[kind][1](x) && x.uid === myUid()).length;
    if (mine) box.insertBefore(el("a", { class: "lib-mine-note", href: "#/bibliotheek/mijn" }, icon("user", 18),
      el("span", { class: "grow" }, el("span", { "data-notr": "" }, mine + " "), el("span", null, "door jou gedeeld")), el("span", null, "Mijn bibliotheek"), icon("right", 16)), find);
    head.textContent = "";
    head.append("Van andere drummers", el("span", { class: "lib-count", "data-notr": "" }, " · " + all.length));
    draw();
  }).catch(() => { list.textContent = ""; });
}
function routines(box) {
  box.append(el("p", { class: "hint", style: "margin:0 4px 12px" }, "Routines die andere drummers deelden. Je eigen routines staan op je startscherm en in Mijn bibliotheek."));
  sharedList(box, "routines", "Nog geen gedeelde routines.");
}
// a quiet card that opens the full form of the module (the builder)
function advanced(title, sub, open) {
  return el("button", { type: "button", class: "card set-row dl-adv", onclick: open },
    el("span", { class: "grow" }, el("span", { class: "add-t" }, title), el("span", { class: "add-s" }, sub)), icon("right", 18));
}

const PAGES = { groove: grooves, rudiment: rudiments, polyritme: polyrhythms, onafhankelijkheid: independence, lezen: reading, routines };
function drumCategoryScreen(kind) {
  const cat = CATS.find(c => c[0] === kind);
  if (!cat) { location.hash = "#/bibliotheek"; return; }
  app.className = "";
  const box = el("div", { class: "dl-page" });
  app.append(el("a", { class: "set-back", href: "#/bibliotheek" }, icon("left", 18), "Bibliotheek"),
    el("h1", { class: "dl-h" }, cat[1]), box);
  PAGES[kind](box);
}

export { drumCategories, drumCategoryScreen };
