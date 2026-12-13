import { app, el, toast } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { practiceHref, secState, setSec } from "../core/state.js";
import { libraryVisible } from "../core/library.js";
import { grooveCardPreview } from "../modules/groove.js";
import { drillForm, moduleOf } from "../modules/index.js";
import { indepQuery } from "../modules/independence-data.js";
import { polyQuery } from "../modules/polyrhythm-data.js";
import { randomBars, readingQuery } from "../modules/reading-data.js";
import { RUDIMENTS, rudimentQuery } from "../modules/rudiment-data.js";
import { stickingView } from "../modules/rudiment.js";
import { addPreset, makeItem, ownPreset, presetGroups } from "../modules/presets.js";
import { card, libraryList } from "./library.js";

// ================= the library for drums: built-in categories =================
// On top of the library (when it shows drums): Grooves, Rudimenten, Polyritmes, Onafhankelijkheid and Lezen, each
// its own page (#/bibliotheek/soort/<kind>) with what the app can make by itself: a preview (drawn by Drumsheet when
// it scrolls into view), the target tempo, and "Oefenen", which makes it yours and opens it. What other drummers
// shared stays below, on the library's own page.

const CATS = [
  ["groove", "Grooves", "drum", () => "Schrijven of plakken"],
  ["rudiment", "Rudimenten", "sticks", n => n + " rudimenten"],
  ["polyritme", "Polyritmes", "shuffle", n => n + " verhoudingen"],
  ["onafhankelijkheid", "Onafhankelijkheid", "puzzle", n => n + " oefeningen"],
  ["lezen", "Lezen", "book", n => n + " niveaus"]
];
const countOf = kind => (presetGroups("drums").find(g => g.kind === kind) || { items: [] }).items.length;

// the tiles on the library's first page
function drumCategories() {
  return el("div", { class: "dl-cats" }, CATS.map(([kind, name, ic, sub]) =>
    el("a", { class: "card dl-cat", href: "#/bibliotheek/soort/" + kind },
      el("span", { class: "dl-cat-ic" }, icon(ic, 20)), el("span", { class: "dl-cat-t" }, name), el("span", { class: "hint dl-cat-s" }, sub(countOf(kind))))));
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
  if (!libraryVisible()) return;
  const shared = el("div");
  box.append(el("p", { class: "add-lbl dl-group" }, "Van andere drummers"), shared);
  shared.append(el("p", { class: "hint" }, "Laden…"));
  libraryList().then(all => {
    shared.textContent = "";
    const gs = all.filter(x => x.type === "item" && x.kind === "groove" && x.instrument === "drums").slice(0, 30);
    if (!gs.length) shared.append(el("p", { class: "hint" }, "Nog geen gedeelde grooves."));
    gs.forEach(x => shared.append(card(x)));
  }).catch(() => { shared.textContent = ""; });
}
// a quiet card that opens the full form of the module (the builder)
function advanced(title, sub, open) {
  return el("button", { type: "button", class: "card set-row dl-adv", onclick: open },
    el("span", { class: "grow" }, el("span", { class: "add-t" }, title), el("span", { class: "add-s" }, sub)), icon("right", 18));
}

const PAGES = { groove: grooves, rudiment: rudiments, polyritme: polyrhythms, onafhankelijkheid: independence, lezen: reading };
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
