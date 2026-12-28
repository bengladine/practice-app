import { instrumentsOf, moduleOf } from "../modules/index.js";
import { route } from "../router.js";
import { overlay } from "../screens/forms.js";
import { LOCAL, el, prefs, put, savePrefs, toast } from "./dom.js";
import { H_LANGS, LANGS, lang, noteStyle, setLang, setNotes, solfege, tr } from "./i18n.js";
import { kicker, meta, reload, songs } from "./state.js";
import { store } from "./store.js";
import { reminderSettings, reminderSummary } from "./remind.js";
import { applyTheme, icon, setTheme, theme } from "./icons.js";
import { wantXmas, xmasSeason, xmasWanted } from "./xmas.js";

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
  // (a jam the owner made for bass, cello…: modules/index.js jamOrImprovise)
  if (list.includes(item.instrument) || (item.kind === "improviseren" && INSTRUMENTS[item.instrument])) return item.instrument;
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
    put(box, chips, always ? null : el("button", { type: "button", class: "small ghost instr-more", onclick: () => {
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
    el("p", { class: "hint", style: "margin-top:0" }, "Je ziet dan alleen wat bij jouw instrument hoort. Speel je er meer, dan kies je bovenaan welk je nu oefent. Aanpassen kan later bij Account › Instellingen."),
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

// which instrument the list (and the library) shows: a small button at the top ("🥁 Drums ▾"), only when you play more than one
function instrumentButton(title = "Wat oefen je nu?") {
  const mine = myInstruments();
  if (mine.length < 2) return null;
  const tab = currentTab(), cur = tab === "all" ? "Alles" : instrumentLabel(tab);
  return el("button", { class: "small instr-btn", title: "Instrument", onclick: () => {
    const pick = k => () => { ov.remove(); setTab(k); };
    const ov = overlay(title,
      el("div", { class: "row", style: "margin:0" },
        mine.map(k => el("button", { class: tab === k ? "on" : "", onclick: pick(k) }, instrumentLabel(k))),
        el("button", { class: tab === "all" ? "on" : "", onclick: pick("all") }, "Alles")),
      el("div", { class: "row", style: "margin-top:18px" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
  } }, cur, icon("down", 14));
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
// the temporary Christmas theme on/off (core/xmas.js); only there while it's the season
function xmasRow() {
  if (!xmasSeason()) return null;
  const sw = el("input", { type: "checkbox", role: "switch", class: "mtr-sw", checked: xmasWanted() || null, onchange: () => { wantXmas(sw.checked); applyTheme(); } });
  return el("label", { class: "xmas-row" }, el("span", { class: "grow" }, el("b", null, "Kerstthema"),
    el("span", { class: "hint" }, "Tot en met 6 januari, daarna verdwijnt het vanzelf.")), sw);
}
// ⚙︎ Instellingen: a short list (what it is · its value ›); a tap opens that setting in the same window, ‹ goes back.
// Everything is saved the moment you change it, so there is no Opslaan / Annuleren.
// German books call B "H" (and Bb "B"): a choice when the app is in German
const NOTE_NAMES = () => ({ abc: "C D E F G A B", ...(H_LANGS.includes(lang()) ? { h: "C D E F G A H" } : {}), do: ["C", "D", "E", "F", "G", "A", "B"].map(solfege).join(" ") });
function settingsForm(start) {
  const ov = overlay("Instellingen");
  ov.canClose = () => true;                        // nothing to lose: every change is already saved
  const sheet = ov.querySelector(".sheet");
  // extra: a button next to the title (the ⓘ of Instrumenten)
  const page = (title, extra, ...content) => {
    sheet.replaceChildren(put(el("div", { class: "set-head" },
      title !== "Instellingen" ? el("button", { type: "button", class: "set-back", onclick: () => show("list") }, icon("left", 18), "Instellingen") : null,
      put(el("div", { class: "set-title" }, el("h2", null, title)), extra)), ...content.filter(Boolean)));
  };
  const row = (ic, label, value, go) => el("button", { type: "button", class: "set-row", onclick: go },
    icon(ic, 20), el("span", { class: "grow" }, label), value != null ? el("span", { class: "set-val" }, value) : null, icon("right", 18));
  const themeName = () => ({ auto: "Automatisch", light: "Licht", dark: "Donker" })[theme()] || "Automatisch";
  function show(what) {
    if (what === "list") return page("Instellingen", null,
      el("div", { class: "set-list" },
        row("drum", "Instrumenten", el("span", { "data-notr": "" }, myInstruments().map(k => tr(INSTRUMENTS[k].name)).join({ ar: "، ", ja: "、", zh: "、" }[lang()] || ", ")), () => show("instruments")),
        row("globe", "Taal", el("span", { "data-notr": "" }, LANGS[lang()]), () => show("lang")),
        row("note", "Nootnamen", el("span", { "data-notr": "" }, { do: NOTE_NAMES().do.split(" ").slice(0, 3).join(" "), h: "C D … A H" }[noteStyle()] || "C D E"), () => show("notes")),
        row("sun", "Weergave", themeName(), () => show("theme")),
        row("bell", "Meldingen", reminderSummary(), () => show("remind"))),
      el("p", { class: "hint set-foot" }, "Wijzigingen worden meteen bewaard."));
    if (what === "instruments") {
      const why = el("p", { class: "hint", hidden: true }, "Je lijst toont alleen wat bij deze instrumenten hoort. Zet je er een uit, dan blijven je oefeningen bewaard.");
      return page("Instrumenten",
        el("button", { type: "button", class: "set-info", title: "Uitleg", "aria-label": "Uitleg", "aria-expanded": "false", onclick: e => {
          why.hidden = !why.hidden; e.currentTarget.setAttribute("aria-expanded", String(!why.hidden)); } }, icon("info", 20)),
        why, instrumentChooser());
    }
    if (what === "lang") {
      const pick = el("div", { class: "set-list" });
      Object.entries(LANGS).forEach(([k, v]) => pick.append(el("button", { type: "button", class: "set-row", "aria-pressed": String(k === lang()), "data-notr": "",
        onclick: () => { if (k !== lang()) setLang(k).catch(() => toast("Deze taal laden lukt niet. Heb je internet?", 4000)); } }, el("span", { class: "grow" }, v), k === lang() ? icon("check", 18) : null)));
      return page("Taal", null, pick);
    }
    if (what === "notes") {
      const now = noteStyle(), pick = el("div", { class: "set-list" });
      Object.entries(NOTE_NAMES()).forEach(([k, v]) => pick.append(el("button", { type: "button", class: "set-row", "aria-pressed": String(k === now), "data-notr": "",
        onclick: () => { if (k !== now) setNotes(k); } }, el("span", { class: "grow" }, v), k === now ? icon("check", 18) : null)));
      return page("Nootnamen", null, pick, el("p", { class: "hint set-foot" }, "Voor noten, snaren en toonladders. Akkoorden (Am, G7) en tabs blijven letters."),
        H_LANGS.includes(lang()) ? el("p", { class: "hint set-foot", "data-notr": "" }, { de: "Mit H heißt der Ton B hier H, und Bb heißt B. In Akkorden und Tabs bleibt es beim internationalen B (= H).",
          pl: "Z H dźwięk B nazywa się tu H, a Bb nazywa się B. W akordach i tabulaturach zostaje międzynarodowe B (= H).",
          sv: "Med H heter tonen B här H, och Bb heter B. I ackord och tabbar gäller fortfarande det internationella B (= H).",
          da: "Med H hedder tonen B her H, og Bb hedder B. I akkorder og tabs gælder stadig det internationale B (= H).",
          no: "Med H heter tonen B her H, og Bb heter B. I akkorder og tabber gjelder fortsatt den internasjonale B (= H).",
          fi: "H-nimillä sävel B on tässä H ja Bb on B. Soinnuissa ja tabulatuureissa säilyy kansainvälinen B (= H).",
          cs: "Při volbě H se tón B jmenuje H a Bb se jmenuje B. V akordech a tabulaturách zůstává mezinárodní B (= H).",
          hu: "H-val a B hang neve itt H, a Bb neve pedig B. Az akkordokban és a tabokban marad a nemzetközi B (= H)." }[lang()]) : null);
    }
    if (what === "theme") return page("Weergave", null, themePicker(), xmasRow());
    if (what === "remind") return page("Meldingen", null, reminderSettings());
  }
  show(start || "list");
  return ov;
}
// your instruments: the ones you play as chips (a tap switches one off; the last one stays), and "+ Toevoegen"
// for the others, "beta" once over the ones still in test. Saved at once.
function instrumentChooser() {
  let open = false;
  const box = el("div");
  const draw = () => {
    const mine = myInstruments(), others = Object.keys(INSTRUMENTS).filter(k => !mine.includes(k));
    const set = list => { setInstruments(list); draw(); };
    const chip = k => el("button", { type: "button", onclick: () => { open = false; set(mine.concat(k)); } }, instrumentLabel(k));
    const ready = others.filter(k => !BETA[k]), beta = others.filter(k => BETA[k]);
    box.replaceChildren(...[
      el("div", { class: "chips instr-pick", role: "group", "aria-label": "Jouw instrumenten" },
        mine.map(k => el("button", { type: "button", class: "on", "aria-pressed": "true", title: mine.length > 1 ? "Uitzetten" : null,
          onclick: () => { if (mine.length > 1) set(mine.filter(x => x !== k)); } }, instrumentLabel(k), mine.length > 1 ? icon("x", 14) : null)),
        others.length ? el("button", { type: "button", "aria-expanded": String(open), onclick: () => { open = !open; draw(); } }, icon("plus", 16), "Toevoegen") : null),
      open ? el("div", { class: "card instr-more-box" },
        ready.length ? el("div", { class: "chips instr-pick" }, ready.map(chip)) : null,
        beta.length ? el("p", { class: "label instr-beta" }, "Nog in test ", betaTag(beta[0])) : null,
        beta.length ? el("div", { class: "chips instr-pick" }, beta.map(chip)) : null) : null].filter(Boolean));
  };
  draw();
  return box;
}

// the line above an item's title ("Groove · drums"), without the instrument when you play only one
function shortKicker(s) {
  const k = kicker(s), tail = " · " + INSTRUMENTS[instrumentOf(s)].name.toLowerCase();
  return myInstruments().length === 1 && k.endsWith(tail) ? k.slice(0, -tail.length) : k;
}
export { shortKicker, BETA, betaTag, INSTRUMENTS, instrumentButton, instrumentLabel, currentTab, instrumentOf, instrumentPicker, instrumentTabs, instrumentsCard, instrumentsChosen, myInstruments, newItemInstrument, setInstruments, setTab, settingsForm, shows, showsInstrument };
