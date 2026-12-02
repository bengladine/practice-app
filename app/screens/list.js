import { APP_NAME } from "../core/brand.js";
import { DEMO, addDays, app, el, put, toast, today, todayKey, ymd } from "../core/dom.js";
import { installButton } from "../core/install.js";
import { INSTRUMENTS, currentTab, instrumentOf, instrumentsCard, myInstruments, setTab, settingsForm, shows, showsInstrument } from "../core/instruments.js";
import { videoBlock } from "../core/media.js";
import { kicker, meta, openSongs, pinnedParts, practiceHref, secState, setSec, songs, temposOf } from "../core/state.js";
import { rulesCard, shareScreen, store } from "../core/store.js";
import { findLyricsFor, hasInlineChords, keyLabel, lyricsCard, pdLibrary, sheetText, sheetTools, tabLinks, ytSearch } from "../guitar/sheets.js";
import { partsOf } from "../guitar/tab.js";
import { isOwner, needsRules } from "../main.js";
import { MODULES, drillForm, drillView, instrumentsOf, isDrill, moduleOf, unitOf } from "../modules/index.js";
import { route } from "../router.js";
import { overlay, songForm } from "./forms.js";
import { requestsSection } from "./requests.js";
import { routinesSection } from "./routine.js";
import { accountButton } from "./account.js";
import { reminderRow } from "../core/remind.js";
import { teacherOk, teacherUnread } from "../core/homework.js";
import { homeworkSection } from "./homework.js";

// ================= list screen =================
function songView(song) {
  const body = el("div", { class: "song-body" });
  // tuning, capo, UG and chord tools only for guitar; the key for every instrument but drums; no tab sites for voice
  const ins = instrumentOf(song), gtr = ins === "guitar", tonal = ins !== "drums";
  const chips = [gtr ? song.tuning : null, gtr && song.capo ? "Capo " + song.capo : null, tonal && (!gtr || !hasInlineChords(song.tab)) ? keyLabel(song.key, gtr ? song.capo : 0) : null, song.bpm ? song.bpm + " bpm" : null, song.maat && song.maat !== "4/4" ? song.maat + "-maat" : null,
                 (song.files || []).length ? "📄 " + song.files.length : null].filter(Boolean);
  put(body,
    song.artwork || song.album ? el("div", { class: "albumline" }, song.artwork ? el("img", { src: song.artwork, alt: "" }) : null,
      el("span", null, [song.album, song.year].filter(Boolean).join(" · "))) : null,
    chips.length ? el("div", { class: "chips", style: "margin:0" }, chips.map(c => el("span", { class: "chip" }, c))) : null,
    song.notes ? el("p", { class: "note" }, song.notes) : null,
    el("div", { class: "row", style: "margin-bottom:8px" },
      gtr && song.ug && !/search\.php/.test(song.ug) ? el("a", { class: "btn small", href: song.ug, target: "_blank", rel: "noopener" }, "📖 Ultimate Guitar ↗") : null,
      !song.pd && song.title && song.kind !== "oefening" && ins !== "voice" ? tabLinks(() => song).filter(x => gtr ? !(song.ug && !/search\.php/.test(song.ug) && /UG/.test(x.textContent)) : !x.classList.contains("gtr-only")) : null,
      !song.video && !song.pd && song.title && song.kind !== "oefening" ? el("a", { class: "btn small", href: ytSearch(song.artist, song.title, instrumentOf(song)), target: "_blank", rel: "noopener" }, "🔎 YouTube ↗") : null,
      videoBlock(song, 0, "Video"),
      !song.lyrics && !song.pd && song.title ? el("button", { class: "small", onclick: async () => { if (await findLyricsFor(song)) route(); } }, "🔎 Tekst zoeken") : null,
      el("button", { class: "small", onclick: () => songForm(song) }, "✏️ Bewerken")),
    gtr ? sheetTools(song, song.tab, () => route()) : null,
    lyricsCard(song));

  const parts = partsOf(song);
  if (!parts.length) body.append(el("p", { class: "empty" }, "Nog geen tab of blad. Tik op ✏️ Bewerken om er een toe te voegen."));
  parts.forEach(sec => {
    const st = secState(song, sec.key);
    body.append(put(el("div", { class: "sec" + (st.pin ? " pinned" : "") + (st.done ? " done" : "") }),
      el("div", { class: "sec-head" },
        el("span", { class: "sec-title" }, sec.title, st.done ? " ✓" : ""),
        el("button", { class: "small" + (st.pin ? " pin-on" : ""), title: st.pin ? "Uit ‘Nu oefenen’ halen" : "Bij ‘Nu oefenen’ zetten",
          onclick: () => setSec(song, sec.key, { pin: !st.pin, done: st.pin ? st.done : false }) }, st.pin ? "📌" : "📌 Vastzetten"),
        el("a", { class: "btn small primary", href: practiceHref(song, sec) }, "▶ Oefen")),
      sec.text ? el("pre", { class: "tab" + (hasInlineChords(sec.text) ? " sheet" : "") }, sheetText(song, sec.text)) : null));
  });
  return body;
}

function streakCard() {
  const days = new Set(meta.days || []);
  let d = days.has(todayKey) ? today : addDays(today, -1), n = 0;
  while (days.has(ymd(d))) { n++; d = addDays(d, -1); }
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const week = el("div", { class: "week" });
  ["ma", "di", "wo", "do", "vr", "za", "zo"].forEach((nm, i) => {
    const day = addDays(monday, i), key = ymd(day), on = days.has(key);
    week.append(el("button", { class: "day" + (on ? " on" : "") + (key === todayKey ? " today" : ""),
      disabled: day > today, onclick: async () => {
        const list = (meta.days || []).filter(x => x !== key);
        if (!on) list.push(key);
        meta.days = list.filter(x => x >= ymd(addDays(today, -400))); route();
        try { await store.saveMeta({ days: meta.days }); } catch (e) { toast("Opslaan mislukt"); }
      } }, nm, el("b", null, on ? "✓" : String(day.getDate()))));
  });
  return el("section", { class: "card streak-card" },
    el("div", { class: "streak" }, el("span", { class: "streak-num" }, "🔥 " + n),
      el("span", { class: "streak-txt" }, n === 1 ? "dag op rij geoefend" : "dagen op rij geoefend")), week, reminderRow());
}

function itemRow(s) {
  const parts = partsOf(s);
  const done = parts.filter(p => secState(s, p.key).done).length;
  const pins = parts.filter(p => secState(s, p.key).pin).length;
  const d = el("details", { class: "song", open: openSongs.has(s.id) },
    el("summary", null,
      el("span", { class: "mark" }, done && done === parts.length ? "✓" : s.kind === "oefening" ? "•" : moduleOf(s.kind) ? moduleOf(s.kind).icon : "♪"),
      el("span", null, el("div", { class: "kicker", "data-notr": !isDrill(s) }, isDrill(s) ? kicker(s) : (s.artist || "")),
        el("div", { style: "font-weight:700", "data-notr": !isDrill(s) }, s.title)),
      el("span", { class: "sum-right" }, pins ? el("div", { class: "chip pin" }, "📌 " + pins) : null,
        parts.length > 1 ? el("div", null, done + "/" + parts.length + " kan ik") : null)));
  const view = () => isDrill(s) ? drillView(s) : songView(s);
  let built = false;
  d.addEventListener("toggle", () => {
    if (d.open) { openSongs.add(s.id); if (!built) { d.append(view()); built = true; } }
    else openSongs.delete(s.id);
  });
  if (d.open) { d.append(view()); built = true; }
  return d;
}

// strip a leading emoji from a label ("🥁 Groove (drums)" → "Groove (drums)"): the list stays calm
const plain = t => String(t).replace(/^[^\p{L}\d(]+\s*/u, "");

// What you can add: your own song/exercise, every module of the instruments on screen, the song library.
// The right column on a wide screen; behind "+ Toevoegen" on a phone (addMenu).
function addList(done) {
  const tab = currentTab(), go = f => () => { if (done) done(); f(); };
  const mods = MODULES.filter(m => instrumentsOf(m).some(showsInstrument));
  return el("div", { class: "addlist" },
    el("button", { onclick: go(() => songForm(null)) }, "+ Liedje of eigen oefening"),
    showsInstrument("guitar") ? el("button", { onclick: go(() => pdLibrary()) }, "Liedjes kiezen uit de bibliotheek") : null,
    el("p", { class: "label" }, tab === "all" && myInstruments().length > 1 ? "Oefeningen" : INSTRUMENTS[myInstruments().length > 1 ? tab : myInstruments()[0]].modules),
    mods.map(m => el("button", { class: "linkbtn", onclick: go(() => drillForm(m.kind, null, tab)) }, plain(m.addLabel))));
}
function addMenu() {
  const ov = overlay("Toevoegen", addList(() => ov.remove()), el("div", { class: "row" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
}
// instruments as a menu: a column on the left on a wide screen, a row of tabs on a phone (CSS)
function instrumentNav() {
  const mine = myInstruments();
  if (mine.length < 2) return null;
  const tab = currentTab();
  return el("nav", { class: "instr-nav" },
    mine.map(k => el("button", { type: "button", class: tab === k ? "on" : "", onclick: () => setTab(k) }, INSTRUMENTS[k].name)),
    el("button", { type: "button", class: tab === "all" ? "on" : "", onclick: () => setTab("all") }, "Alles"));
}

function listScreen() {
  app.className = "home";
  app.append(el("header", { class: "top home-top" },
    el("h1", { class: "grow app-name" }, APP_NAME),
    installButton(),
    teacherOk ? el("a", { class: "btn small badge-host", title: "Leerlingen", href: "#/leraar" }, "Leerlingen",
      teacherUnread() ? el("span", { class: "badge", "aria-label": teacherUnread() + " nieuwe berichten" }, String(teacherUnread())) : null) : null,
    // sharing the app (owner only) is in the settings
    el("button", { class: "small", title: "Instellingen", onclick: () => settingsForm(isOwner() && !needsRules ? shareScreen : null) }, "⚙︎"),
    accountButton(),
    // on a phone: a round + at the bottom right (CSS), on a wider screen: the button in the header
    el("button", { class: "primary add-btn", "aria-label": "Toevoegen", onclick: addMenu }, el("span", { class: "add-plus" }, "+"), el("span", { class: "add-txt" }, " Toevoegen"))));
  const left = el("aside", { class: "home-left" }), mid = el("div", { class: "home-mid" }), right = el("aside", { class: "home-right" });
  app.append(el("div", { class: "home-grid" }, left, mid, right));
  put(left, instrumentNav());

  if (DEMO) mid.append(el("p", { class: "sub" }, "Demo: alles blijft in deze browser."));
  if (needsRules && isOwner()) mid.append(rulesCard());
  put(mid, instrumentsCard(), streakCard(), homeworkSection());

  const pins = pinnedParts().filter(([s]) => shows(s));
  mid.append(el("p", { class: "label" }, "Nu oefenen" + (pins.length ? " · " + pins.length : "")));
  if (!pins.length) mid.append(el("p", { class: "empty" },
    songs.length ? "Open een liedje of oefening hieronder en tik op Vastzetten bij wat je wil leren." : "Voeg een liedje of oefening toe met + Toevoegen."));
  pins.forEach(([s, sec]) => {
    const tempos = temposOf(s, sec.key), ticks = secState(s, sec.key).ticks || [];
    mid.append(el("a", { class: "prow", href: practiceHref(s, sec) },
      el("span", { class: "grow" },
        el("div", { class: "kicker", "data-notr": !isDrill(s) && s.kind !== "oefening" }, kicker(s)),
        el("div", { class: "t", "data-notr": !isDrill(s) }, sec.title),
        el("div", { class: "p" }, tempos.join(" · ") + (unitOf(s) === "s" ? " s" : " bpm"),
          el("span", { class: "dots" }, tempos.map(t => el("i", { class: ticks.includes(t) ? "f" : "" }))))),
      el("span", { class: "go" }, "›")));
  });
  mid.append(routinesSection());

  const mine = songs.filter(shows);
  const songsL = mine.filter(s => !s.kind || s.kind === "liedje"), exL = mine.filter(s => s.kind === "oefening");
  // pinned ones are already under "Nu oefenen"; here only the others (paused or learned), to pick up again
  const resting = mine.filter(isDrill).filter(s => !secState(s, "main").pin);
  if (resting.length) {
    const box = el("details", { class: "resting", open: openSongs.has("_resting") },
      el("summary", null, "Eerder geoefend · " + resting.length));
    box.addEventListener("toggle", () => { if (box.open) openSongs.add("_resting"); else openSongs.delete("_resting"); });
    resting.forEach(s => box.append(itemRow(s)));
    mid.append(box);
  }
  mid.append(el("p", { class: "label" }, "Liedjes"));
  if (!songsL.length) mid.append(el("p", { class: "empty" }, "Nog geen liedjes. Voeg er een toe met + Toevoegen."));
  songsL.forEach(s => mid.append(itemRow(s)));
  if (exL.length) { mid.append(el("p", { class: "label" }, "Oefeningen")); exL.forEach(s => mid.append(itemRow(s))); }

  right.append(el("p", { class: "label", style: "margin-top:0" }, "Toevoegen"), addList(), requestsSection());
}

export { itemRow, listScreen, songView, streakCard };
