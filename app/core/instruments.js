import { instrumentsOf, moduleOf } from "../modules/index.js";
import { route } from "../router.js";
import { overlay } from "../screens/forms.js";
import { LOCAL, el, prefs, savePrefs, toast } from "./dom.js";
import { LANGS, lang, setLang } from "./i18n.js";
import { meta, reload, songs } from "./state.js";
import { store } from "./store.js";
import { reminderRow } from "./remind.js";
import { icon, setTheme, theme } from "./icons.js";

// ================= instruments =================
// What you play (meta.instruments, chosen on the list or with ⚙︎) and which one the list shows now (prefs.tab:
// an instrument id or "all", remembered on this device). This is a filter, not a wall: routines can mix
// instruments, and an item without an instrument (older songs) counts as guitar.
// An item's instrument: its module's instrument (scale → guitar, groove → drums); for a module shared by several
// instruments the item's own `instrument` (or an old alias kind's), else the module's first; songs: item.instrument.
// (the order is the order on screen: drums and guitar, the best tested, first)
const INSTRUMENTS = {
  drums: { name: "Drums", icon: "🥁", ic: "i-drums", modules: "Grooves, rudimenten, polyritmes, onafhankelijkheid & lezen" },
  guitar: { name: "Gitaar", icon: "🎸", ic: "i-guitar", modules: "Toonladders, akkoorden, noten & gehoor" },
  bass: { name: "Bas", icon: "🎸", ic: "i-bass", modules: "Baslijnen, toonladders, noten & gehoor" },
  ukulele: { name: "Ukulele", icon: "🎸", ic: "i-ukulele", modules: "Akkoorden, toonladders, noten & gehoor" },
  piano: { name: "Piano", icon: "🎹", ic: "i-piano", modules: "Toonladders, akkoorden, bladmuziek & gehoor" },
  organ: { name: "Orgel", icon: "⛪", ic: "i-organ", modules: "Toonladders, akkoorden, bladmuziek, pedaal & gehoor" },
  cello: { name: "Cello", icon: "🎻", ic: "i-cello", modules: "Toonladders, zuiver spelen, strijken & gehoor" },
  voice: { name: "Zang", icon: "🎤", ic: "i-voice", modules: "Inzingen, toon raken & gehoor" }
};
// Instruments that aren't fully tested yet carry a small "beta" label (the picker here; the landing pages and
// /leraren/ read the same flags through tools/build-pages.mjs). Set one to false (or delete it) once it's tested.
const BETA = { bass: true, ukulele: true, piano: true, organ: true, cello: true, voice: true };
const betaTag = k => BETA[k] ? el("span", { class: "beta-tag", title: "Nog in test" }, "beta") : null;
// an instrument on a button or label: its icon + name (selects can't hold icons: they show the name only)
const instrumentLabel = k => [icon(INSTRUMENTS[k].ic, 21), " " + INSTRUMENTS[k].name];
function instrumentOf(item) {
  const m = moduleOf(item.kind);
  if (!m) return INSTRUMENTS[item.instrument] ? item.instrument : "guitar";
  const list = instrumentsOf(m);
  if (list.includes(item.instrument)) return item.instrument;
  return (m.aliases && m.aliases[item.kind]) || list[0];
}
const instrumentsChosen = () => Array.isArray(meta.instruments) && meta.instruments.some(k => INSTRUMENTS[k]);
// until you choose: the instruments of the items you have, else guitar. A first visit without an account (only the
// demo's own examples) starts on drums (core/local.js seeds a groove, a rudiment and an independence exercise)
const DEMO_SEEDS = ["voorbeeld", "am-pent", "g-c-d"];
const ownItems = () => (songs || []).filter(s => !DEMO_SEEDS.includes(s.id) && !String(s.id).startsWith("start-"));
function myInstruments() {
  if (!instrumentsChosen() && LOCAL && !ownItems().length) return ["drums"];
  const list = instrumentsChosen() ? meta.instruments : [...new Set((songs || []).map(instrumentOf))];
  const ok = Object.keys(INSTRUMENTS).filter(k => list.includes(k));
  return ok.length ? ok : ["guitar"];
}
function currentTab() {
  const mine = myInstruments();
  if (mine.length === 1) return mine[0];
  return prefs.tab === "all" || mine.includes(prefs.tab) ? prefs.tab : "all";
}
const showsInstrument = k => currentTab() === "all" ? myInstruments().includes(k) : currentTab() === k;
const shows = item => showsInstrument(instrumentOf(item));
// the instrument a new song/exercise gets
const newItemInstrument = () => currentTab() === "all" ? myInstruments()[0] : currentTab();

async function setInstruments(list) {
  meta.instruments = Object.keys(INSTRUMENTS).filter(k => list.includes(k));
  route();
  try { await store.saveMeta({ instruments: meta.instruments }); } catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
  // without an account: a few exercises to start with for each instrument (core/local.js)
  if (LOCAL) { const { seedStarters } = await import("./local.js"); if (await seedStarters(meta.instruments)) await reload(); }
}
function setTab(k) { prefs.tab = k; savePrefs(); route(); }

// the instruments as buttons: one at a time (a tap picks that one), or with "+ Nog een instrument" several (a tap
// switches one on or off); onChange(list) after every tap. labelledBy: the id of the visible question above it, which
// names the group (each button is named by its instrument only)
let multiPick = false;   // "+ Nog een instrument" was tapped (kept while the list redraws)
// always: every chip toggles (⚙︎ Instellingen, where you know what you play); otherwise one at a time until
// "+ Nog een instrument" (the first-time card: a newcomer tapping Gitaar, then Drums, means to switch)
function instrumentPicker(selected, onChange, labelledBy, always) {
  let picked = selected.slice(), multi = always || multiPick || picked.length > 1;
  const box = el("div", { class: "instr-pick-wrap" });
  const draw = () => {
    box.textContent = "";
    const chips = el("div", { class: "chips instr-pick", role: "group", "aria-labelledby": labelledBy || null });
    Object.keys(INSTRUMENTS).forEach(k => {
      const on = picked.includes(k);
      chips.append(el("button", { type: "button", class: on ? "on" : "", "aria-pressed": String(on), onclick: () => {
        if (!multi) picked = [k];
        else { picked = on ? picked.filter(x => x !== k) : picked.concat(k); if (!picked.length) picked = [k]; }
        draw(); onChange(picked);
      } }, instrumentLabel(k), betaTag(k)));
    });
    box.append(chips, always ? null : el("button", { type: "button", class: "small ghost instr-more", onclick: () => {
      multi = multiPick = !multi;
      if (!multi && picked.length > 1) { picked = [picked[0]]; onChange(picked); }
      draw();
    } }, multi ? "Maar één instrument" : "+ Nog een instrument"));
  };
  draw();
  return box;
}

// first time on the list: "Wat speel je?". A tap changes the list at once (drums → the drum exercises); the card
// stays until you tap Klaar, so you can still pick another one or add a second
let onboarding = false;
function instrumentsCard() {
  if (instrumentsChosen() && !onboarding) return null;
  onboarding = true;
  return el("section", { class: "card onboard" },
    el("p", { class: "label", id: "instr-q-first" }, "Wat speel je?"),
    el("p", { class: "hint", style: "margin-top:0" }, "Je ziet dan alleen wat bij jouw instrument hoort. Speel je er meer, dan kies je bovenaan welk je nu oefent. Aanpassen kan later met ⚙︎."),
    instrumentPicker(myInstruments(), x => setInstruments(x), "instr-q-first"),
    el("div", { class: "row" }, el("button", { class: "primary", onclick: () => { onboarding = false; setInstruments(myInstruments()); } }, "Klaar")));
}

// 🎸 Gitaar | 🥁 Drums | Alles, only when you play more than one
function instrumentTabs() {
  const mine = myInstruments();
  if (mine.length < 2) return null;
  const tab = currentTab();
  return el("div", { class: "seg instr-tabs" },
    mine.map(k => el("button", { type: "button", class: tab === k ? "on" : "", onclick: () => setTab(k) }, instrumentLabel(k))),
    el("button", { type: "button", class: tab === "all" ? "on" : "", onclick: () => setTab("all") }, "Alles"));
}

// share: the owner's "Delen" (who may use the app), shown as a button here
// light / dark / follow the phone (core/icons.js); changes right away, this device only
function themePicker() {
  const box = el("div", { class: "theme-pick" });
  const draw = () => { box.textContent = ""; [["auto", "Automatisch"], ["light", "Licht", "sun"], ["dark", "Donker", "moon"]].forEach(([k, label, ic]) =>
    box.append(el("button", { type: "button", class: "small" + (theme() === k ? " on" : ""), onclick: () => { setTheme(k); draw(); } }, ic ? icon(ic, 16) : null, label))); };
  draw();
  return box;
}
function settingsForm(share) {
  let picked = myInstruments();
  const langSel = el("select", { "data-notr": "" });
  Object.entries(LANGS).forEach(([k, v]) => langSel.append(el("option", { value: k, selected: k === lang() }, v)));
  const ov = overlay("Instellingen",
    // a <div>, not a <label>: a label around buttons names the first button with all of its text
    el("div", { class: "field" }, el("span", { id: "instr-q" }, "Wat speel je?"), instrumentPicker(picked, x => { picked = x; }, "instr-q", true)),
    el("p", { class: "hint" }, "Alleen wat bij deze instrumenten hoort komt op je lijst. Je liedjes en oefeningen blijven bewaard, ook als je een instrument uitzet."),
    el("label", { class: "field" }, "Taal", langSel),
    el("div", { class: "field" }, "Weergave", themePicker()),
    el("div", { class: "field" }, "Meldingen", reminderRow() || el("p", { class: "hint" }, "Meldingen werken niet in deze browser.")),
    typeof share === "function" ? el("div", { class: "field" }, "Wie mag de app gebruiken",
      el("div", { class: "row", style: "margin-top:4px" }, el("button", { type: "button", onclick: () => { ov.remove(); share(); } }, "👥 Delen"))) : null,
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: () => { ov.remove(); if (langSel.value !== lang()) { setLang(langSel.value); return; } setInstruments(picked); } }, "Opslaan"),
      el("button", { onclick: () => ov.remove() }, "Annuleren")));
}

export { BETA, betaTag, INSTRUMENTS, instrumentLabel, currentTab, instrumentOf, instrumentPicker, instrumentTabs, instrumentsCard, instrumentsChosen, myInstruments, newItemInstrument, setInstruments, setTab, settingsForm, shows, showsInstrument };
