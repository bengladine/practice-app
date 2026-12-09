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
const INSTRUMENTS = {
  guitar: { name: "Gitaar", icon: "🎸", ic: "i-guitar", modules: "Toonladders, akkoorden, noten & gehoor" },
  bass: { name: "Bas", icon: "🎸", ic: "i-bass", modules: "Baslijnen, toonladders, noten & gehoor" },
  ukulele: { name: "Ukulele", icon: "🎸", ic: "i-ukulele", modules: "Akkoorden, toonladders, noten & gehoor" },
  drums: { name: "Drums", icon: "🥁", ic: "i-drums", modules: "Grooves, rudimenten, polyritmes, onafhankelijkheid & lezen" },
  piano: { name: "Piano", icon: "🎹", ic: "i-piano", modules: "Toonladders, akkoorden, bladmuziek & gehoor" },
  organ: { name: "Orgel", icon: "⛪", ic: "i-organ", modules: "Toonladders, akkoorden, bladmuziek, pedaal & gehoor" },
  cello: { name: "Cello", icon: "🎻", ic: "i-cello", modules: "Toonladders, zuiver spelen, strijken & gehoor" },
  voice: { name: "Zang", icon: "🎤", ic: "i-voice", modules: "Inzingen, toon raken & gehoor" }
};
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
// until you choose: the instruments of the items you have, else guitar
function myInstruments() {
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

// toggle buttons for each instrument; onChange(list) after every tap
// labelledBy: the id of the visible question above it; the group gets that name, each button only its instrument's
function instrumentPicker(selected, onChange, labelledBy) {
  let picked = selected.slice();
  const box = el("div", { class: "chips instr-pick", role: "group", "aria-labelledby": labelledBy || null });
  const draw = () => {
    box.textContent = "";
    Object.entries(INSTRUMENTS).forEach(([k, v]) => box.append(el("button", { type: "button", class: picked.includes(k) ? "on" : "", "aria-pressed": picked.includes(k) ? "true" : "false",
      onclick: () => { picked = picked.includes(k) ? picked.filter(x => x !== k) : picked.concat(k); if (!picked.length) picked = [k]; draw(); onChange(picked); } },
      instrumentLabel(k))));
  };
  draw();
  return box;
}

// first time on the list: "Wat speel je?" (stays until you tap Klaar)
function instrumentsCard() {
  if (instrumentsChosen()) return null;
  let picked = myInstruments();
  return el("section", { class: "card onboard" },
    el("p", { class: "label", id: "instr-q-first" }, "Wat speel je?"),
    el("p", { class: "hint", style: "margin-top:0" }, "Je ziet dan alleen wat bij jouw instrument hoort. Speel je er meer, dan kies je bovenaan welk je nu oefent. Aanpassen kan later met ⚙︎."),
    instrumentPicker(picked, x => { picked = x; }, "instr-q-first"),
    el("div", { class: "row" }, el("button", { class: "primary", onclick: () => setInstruments(picked) }, "Klaar")));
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
    el("div", { class: "field" }, el("span", { id: "instr-q" }, "Wat speel je?"), instrumentPicker(picked, x => { picked = x; }, "instr-q")),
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

export { INSTRUMENTS, instrumentLabel, currentTab, instrumentOf, instrumentPicker, instrumentTabs, instrumentsCard, instrumentsChosen, myInstruments, newItemInstrument, setInstruments, setTab, settingsForm, shows, showsInstrument };
