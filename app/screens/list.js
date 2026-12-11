import { APP_NAME } from "../core/brand.js";
import { localAbout, localNote } from "../core/local.js";
import { MILESTONES, after, confetti, countUp, mark, pop, take, went } from "../core/fx.js";
import { icon, iconNameOf } from "../core/icons.js";
import { lang, locale } from "../core/i18n.js";
import { DEMO, LOCAL, addDays, app, el, put, toast, today, todayKey, ymd } from "../core/dom.js";
import { installButton } from "../core/install.js";
import { INSTRUMENTS, instrumentLabel, currentTab, instrumentOf, instrumentsCard, myInstruments, setTab, settingsForm, shows, showsInstrument } from "../core/instruments.js";
import { videoBlock } from "../core/media.js";
import { checkAnswer, deleteItem, dueChecks, kicker, meta, openSongs, pinnedParts, practiceHref, secState, setSec, songs, temposOf } from "../core/state.js";
import { rulesCard, shareScreen, store } from "../core/store.js";
import { findLyricsFor, hasInlineChords, keyLabel, lyricsCard, pdLibrary, sheetText, sheetTools, tabLinks, ytSearch } from "../guitar/sheets.js";
import { parseSections, partsOf } from "../guitar/tab.js";
import { isOwner, needsRules } from "../main.js";
import { MODULES, drillForm, drillView, instrumentsOf, isDrill, moduleOf, unitOf } from "../modules/index.js";
import { route } from "../router.js";
import { overlay, songForm } from "./forms.js";
import { requestForm, requestsSection } from "./requests.js";
import { routineForm, routinesSection } from "./routine.js";
import { shareItem, shareable, weekCard } from "./library.js";
import { libraryVisible, loadOpen } from "../core/library.js";
import { goalForm, goalsSection } from "./goals.js";
import { accountButton } from "./account.js";
import { reminderRow } from "../core/remind.js";
import { mine as myTeachers, studentUnread, teacherOk, teacherUnread } from "../core/homework.js";
import { homeworkEmpty, homeworkNow, homeworkOlder } from "./homework.js";
import { practised, showPending } from "./celebrate.js";
import { streakInfo } from "../core/streak.js";
import { PLAY_MIN } from "../core/playtime.js";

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
      (gtr || ins === "bass" || ins === "ukulele") && song.ug && !/search\.php/.test(song.ug) ? el("a", { class: "btn small", href: song.ug, target: "_blank", rel: "noopener" }, "📖 Ultimate Guitar ↗") : null,
      !song.pd && song.title && song.kind !== "oefening" && ins !== "voice" && ins !== "cello" ? tabLinks(() => song).filter(x => {
        // guitar: UG chords + tabs, bass: UG bass tabs, others: Songsterr only; your own UG link replaces the UG search
        const only = ["gtr-only", "bass-only", "uke-only"].find(c => x.classList.contains(c));
        if (only && only !== { guitar: "gtr-only", bass: "bass-only", ukulele: "uke-only" }[ins]) return false;
        return !(song.ug && !/search\.php/.test(song.ug) && /UG/.test(x.textContent));
      }) : null,
      !song.video && !song.pd && song.title && song.kind !== "oefening" ? el("a", { class: "btn small", href: ytSearch(song.artist, song.title, instrumentOf(song)), target: "_blank", rel: "noopener" }, "🔎 YouTube ↗") : null,
      videoBlock(song, 0, "Video"),
      !song.lyrics && !song.pd && song.title && song.kind !== "oefening" ? el("button", { class: "small", onclick: async () => { if (await findLyricsFor(song)) route(); } }, "🔎 Tekst zoeken") : null,
      el("button", { class: "small", onclick: () => songForm(song) }, "✏️ Bewerken"),
      el("button", { class: "small ghost del-btn", title: "Verwijderen", "aria-label": "Verwijderen", onclick: () => deleteItem(song) }, "🗑")),
    gtr ? sheetTools(song, song.tab, () => route()) : null,
    lyricsCard(song));

  const parts = partsOf(song);
  if (!parseSections(song.tab).length && !(song.files || []).length) body.append(el("p", { class: "empty" }, "Nog geen tab of blad. Tik op ✏️ Bewerken om er een toe te voegen."));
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

// the week the streak card shows: 0 = this week, -1 = last week, … (‹ › on the card)
let weekOffset = 0, lastStreak = null;
function streakCard() {
  const days = new Set(meta.days || []);
  // up to 2 days off in a row keep the streak (rest days, in blue): core/streak.js
  const info = streakInfo(meta.days), n = info.n;
  const monday = addDays(today, -((today.getDay() + 6) % 7) + 7 * weekOffset);
  const week = el("div", { class: "week" });
  ["ma", "di", "wo", "do", "vr", "za", "zo"].forEach((nm, i) => {
    const day = addDays(monday, i), key = ymd(day), on = days.has(key), rest = !on && info.rest.has(key);
    const b = el("button", { class: "day" + (on ? " on" : "") + (rest ? " rest" : "") + (key === todayKey ? " today" : ""),
      title: rest ? "Rustdag: telt niet tegen je reeks" : null,
      disabled: day > today, onclick: async () => {
        // ticking today yourself counts like practising: the moment, the streak
        if (key === todayKey && !on) { lastStreak = n + (info.todayDone ? 0 : 1); practised(); route(); return; }
        const list = (meta.days || []).filter(x => x !== key);
        if (!on) { list.push(key); mark("day:" + key); }
        meta.days = list.filter(x => x >= ymd(addDays(today, -400))); route();
        try { await store.saveMeta({ days: meta.days }, on ? { removeDay: key } : null); } catch (e) { toast("Opslaan mislukt"); }
      } }, nm, el("b", null, on ? icon("check", 16) : rest ? icon("moon", 14) : String(day.getDate())));
    // just ticked: the circle springs in and the tick draws itself
    if (on && take("day:" + key)) { b.classList.add("just"); after(() => pop(b.querySelector("b"))); }
    week.append(b);
  });
  // the streak went up: count up to it; a milestone (7, 30, 100…) gets confetti
  const num = el("span", { class: "streak-num" }, String(n));
  if (lastStreak != null && n > lastStreak) { const from = lastStreak; after(() => { countUp(num, from, n); if (MILESTONES.includes(n)) confetti(num, true); }); }
  lastStreak = n;
  return el("section", { class: "streak-card", "aria-label": "Deze week" },
    el("div", { class: "streak" }, num,
      el("span", { class: "streak-txt" }, n === 1 ? "dag op rij" : "dagen op rij")),
    // older weeks: ‹ ›, and which week you're looking at (a past day can still be ticked)
    el("div", { class: "weeknav" },
      el("button", { class: "small ghost", "aria-label": "Vorige week", onclick: () => { weekOffset--; route(); } }, icon("left", 18)),
      el("span", { class: "hint", style: "margin:0" }, weekOffset === 0 ? "Deze week" : weekOffset === -1 ? "Vorige week" :
        el("span", { "data-notr": "" }, monday.toLocaleDateString(locale(), { day: "numeric", month: "short" }) + " – " +
          addDays(monday, 6).toLocaleDateString(locale(), { day: "numeric", month: "short" }))),
      el("button", { class: "small ghost", "aria-label": "Volgende week", disabled: weekOffset >= 0, onclick: () => { weekOffset++; route(); } }, icon("right", 18))),
    week,
    // after two rest days: today keeps the streak alive
    info.atRisk && weekOffset === 0 ? el("p", { class: "streak-risk" }, icon("moon", 14), " Twee rustdagen gehad: oefen vandaag om je reeks te houden.") : null,
    // what counts (core/playtime.js), until today counts
    !info.todayDone && weekOffset === 0 ? el("p", { class: "hint streak-how" }, "Een dag telt als je " + PLAY_MIN + " minuten een oefening speelt of iets afvinkt.") : null);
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

// Behind "+": everything you can add (your own song/exercise, the exercise types of the instruments on screen,
// a routine, songs from the library) and "Mis je iets?". Keeps the start screen short.
function addMenu() {
  const tab = currentTab(), go = f => () => { ov.remove(); f(); };
  const mods = MODULES.filter(m => instrumentsOf(m).some(showsInstrument));
  // the exercise library: for everyone once the owner opened it (curators before that)
  const libBtn = el("a", { class: "btn", href: "#/bibliotheek", onclick: () => ov.remove(), hidden: !libraryVisible() }, "📚 Bibliotheek");
  if (!libraryVisible()) loadOpen().then(() => { libBtn.hidden = !libraryVisible(); });
  const ov = overlay("Toevoegen",
    el("div", { class: "row module-btns", style: "margin:0" },
      el("button", { onclick: go(() => songForm(null)) }, "🎵 Liedje of oefening"),
      el("button", { onclick: go(() => goalForm()) }, "🎯 Doel stellen"),
      el("button", { onclick: go(() => routineForm()) }, "⏱ Routine maken"),
      showsInstrument("guitar") ? el("button", { onclick: go(() => pdLibrary()) }, "💡 Liedjes kiezen") : null,
      libBtn),
    el("p", { class: "label" }, tab === "all" && myInstruments().length > 1 ? "Oefeningen" : INSTRUMENTS[myInstruments().length > 1 ? tab : myInstruments()[0]].modules),
    el("div", { class: "row module-btns", style: "margin:0" }, mods.map(m => el("button", { onclick: go(() => drillForm(m.kind, null, tab)) }, (m.labels && m.labels[tab]) || m.addLabel))),
    el("p", { class: "label" }, "Mis je iets?"),
    el("div", { class: "row", style: "margin:0" },
      el("button", { onclick: go(() => requestForm()) }, "✨ Vraag het"),
      el("a", { class: "btn", href: "#/ideeen", onclick: () => ov.remove() }, "💡 Ideeënbord")),
    el("div", { class: "row", style: "margin-top:18px" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
}
// a check-up: something you could do, back after a while. Play it (▶), then: still good, or practise it again
function checkRow(s, sec) {
  const title = sec.key === "geheel" || isDrill(s) || sec.title === s.title ? s.title : s.title + " · " + sec.title;
  const row = el("div", { class: "check-row" },
    el("a", { class: "check-top", href: practiceHref(s, sec) },
      el("span", { class: "tile" }, icon("repeat", 20)),
      el("span", { class: "grow" }, el("div", { class: "kicker", "data-notr": !isDrill(s) && s.kind !== "oefening" }, kicker(s)),
        el("div", { class: "t", "data-notr": !isDrill(s) }, title)),
      el("span", { class: "go" }, icon("play", 16))),
    el("div", { class: "check-ask" }, el("span", { class: "hint", style: "margin:0" }, "Kan je dit nog?"),
      el("button", { class: "small", onclick: () => { pop(row, .4); checkAnswer(s, sec.key, true); toast("✓ Zit er nog in. Volgende check later."); } }, icon("check", 16), "Ja"),
      el("button", { class: "small", onclick: () => { checkAnswer(s, sec.key, false); toast("Terug bij ‘Nu oefenen’"); } }, "Nee")));
  return row;
}
// one row under "Nu oefenen": a pinned part (in a song card: inPart = without the tile and the song's name)
function pinRow(s, sec, inPart) {
  const tempos = temposOf(s, sec.key), ticks = secState(s, sec.key).ticks || [];
  return el("a", { class: "prow" + (inPart ? " part" : ""), href: practiceHref(s, sec) },
    // the exercise's own icon (the one in the + menu: 🥁 groove, 🥢 rudiment…); a song gets the note
    inPart ? null : el("span", { class: "tile" }, icon(isDrill(s) ? (moduleOf(s.kind) && iconNameOf(moduleOf(s.kind).icon)) || "drill" : "note", 22)),
    el("span", { class: "grow" },
      inPart ? null : el("div", { class: "kicker", "data-notr": !isDrill(s) && s.kind !== "oefening" }, kicker(s)),
      // a whole exercise ("Solo maken" without tab): its own title, not "Heel de oefening"
      el("div", { class: "t", "data-notr": !isDrill(s) && (sec.key !== "geheel" || s.kind === "oefening") }, sec.key === "geheel" && s.kind === "oefening" ? s.title : sec.title),
      el("div", { class: "p" }, tempos.join(" · ") + (unitOf(s) === "s" ? " s" : " bpm"),
        el("span", { class: "dots" }, tempos.map(t => el("i", { class: ticks.includes(t) ? "f" : "" }))))),
    el("button", { class: "small ghost more-btn", title: "Meer", "aria-label": "Meer", onclick: e => { e.preventDefault(); e.stopPropagation(); pinMenu(s, sec); } }, icon("more", 20)),
    el("span", { class: "go" }, icon("play", 16)));
}
// a song under "Nu oefenen": its name (opens the whole song, every part with 📌 Vastzetten) and the parts you practise
function songGroup(s, secs) {
  const all = partsOf(s).length;
  const head = el("details", { class: "song pgroup-head", open: openSongs.has(s.id) },
    el("summary", null,
      el("span", { class: "tile" }, icon("note", 22)),
      el("span", { class: "grow" }, el("div", { class: "kicker", "data-notr": "" }, s.artist || (s.kind === "oefening" ? "Oefening" : "")),
        el("div", { class: "t", "data-notr": "" }, s.title)),
      el("span", { class: "sum-right hint", style: "margin:0" }, secs.length + " van " + all + " stukken")));
  let built = false;
  const build = () => { if (!built) { head.append(songView(s)); built = true; } };
  head.addEventListener("toggle", () => { if (head.open) { openSongs.add(s.id); build(); } else openSongs.delete(s.id); });
  if (head.open) build();
  return el("div", { class: "pgroup" }, head, secs.map(sec => pinRow(s, sec, true)));
}
// ⋯ on a "Nu oefenen" row: edit, take it off the list, or delete it, without opening it in the list below
function pinMenu(s, sec) {
  const go = f => () => { ov.remove(); f(); };
  const ov = overlay(sec.title,
    el("div", { class: "row", style: "margin:0" },
      el("button", { onclick: go(() => isDrill(s) ? drillForm(s.kind, s) : songForm(s)) }, "✏️ Bewerken"),
      el("button", { onclick: go(() => setSec(s, sec.key, { pin: false })) }, "📌 Niet meer vastzetten"),
      shareable(s) && libraryVisible() ? el("button", { onclick: go(() => shareItem(s)) }, "📤 Delen") : null,
      el("button", { class: "ghost danger", onclick: go(() => deleteItem(s)) }, "🗑 Verwijderen")),
    el("div", { class: "row", style: "margin-top:18px" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
}
// which instrument the list shows: a small button at the top ("🥁 Drums ▾"), only when you play more than one
function instrumentButton() {
  const mine = myInstruments();
  if (mine.length < 2) return null;
  const tab = currentTab(), cur = tab === "all" ? "Alles" : instrumentLabel(tab);
  return el("button", { class: "small instr-btn", title: "Instrument", onclick: () => {
    const pick = k => () => { ov.remove(); setTab(k); };
    const ov = overlay("Wat oefen je nu?",
      el("div", { class: "row", style: "margin:0" },
        mine.map(k => el("button", { class: tab === k ? "on" : "", onclick: pick(k) }, instrumentLabel(k))),
        el("button", { class: tab === "all" ? "on" : "", onclick: pick("all") }, "Alles")),
      el("div", { class: "row", style: "margin-top:18px" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
  } }, cur, icon("down", 14));
}

function listScreen() {
  app.className = "";
  // is the exercise library open yet (for 📚 here, "📚 Bibliotheek" and "📤 Delen"); asked once
  const libLink = el("a", { class: "btn icon-btn", title: "Bibliotheek", "aria-label": "Bibliotheek", href: "#/bibliotheek", hidden: !libraryVisible() }, icon("book", 22));
  loadOpen().then(() => { libLink.hidden = !libraryVisible(); }).catch(() => {});
  put(app, el("div", { class: "top" },
    el("h1", { class: "grow app-name" }, APP_NAME),
    instrumentButton(),
    installButton(),
    // a student: all conversations with the teacher, with the number of unread replies (whatever instrument is on screen)
    myTeachers.length ? el("a", { class: "btn icon-btn badge-host", title: "Berichten", "aria-label": "Berichten", href: "#/berichten" }, icon("chat", 22),
      studentUnread() ? el("span", { class: "badge" + (went("stu", studentUnread()) ? " pop-in" : ""), "aria-label": studentUnread() + " nieuwe berichten" }, String(studentUnread())) : null) : null,
    libLink,
    teacherOk ? el("a", { class: "btn icon-btn badge-host", title: "Leerlingen", "aria-label": "Leerlingen", href: "#/leraar" }, icon("students", 22),
      teacherUnread() ? el("span", { class: "badge" + (went("tea", teacherUnread()) ? " pop-in" : ""), "aria-label": teacherUnread() + " nieuwe berichten" }, String(teacherUnread())) : null) : null,
    // the metronome, for everyone
    el("a", { class: "btn icon-btn", title: "Metronoom", "aria-label": "Metronoom", href: "#/metronoom" }, icon("metronome", 22)),
    // the tuner, for guitar and bass
    myInstruments().some(k => ["guitar", "bass", "ukulele", "cello"].includes(k)) ? el("a", { class: "btn icon-btn", title: "Stemmen", "aria-label": "Stemmen", href: "#/stemmen" }, icon("fork", 22)) : null,
    // the bell, the language, your instruments and (owner) who may use the app are all in the settings
    el("button", { class: "icon-btn", title: "Instellingen", "aria-label": "Instellingen", onclick: () => settingsForm(isOwner() && !needsRules ? shareScreen : null) }, icon("settings", 22)),
    accountButton(),
    // on a phone: a round + at the bottom right (CSS), on a wider screen: the button in the header
    el("button", { class: "primary add-btn", "aria-label": "Toevoegen", onclick: addMenu }, icon("plus", 20), el("span", { class: "add-txt" }, " Toevoegen"))));
  if (LOCAL) app.append(localNote());
  else if (DEMO) app.append(el("p", { class: "sub" }, "Demo: alles blijft in deze browser."));
  if (needsRules && isOwner()) app.append(rulesCard());
  put(app, instrumentsCard(), streakCard());

  const pins = pinnedParts().filter(([s]) => shows(s));
  const mine = songs.filter(shows);
  // three lists: Nu oefenen (homework + what you pinned), Nog te leren (the rest), Kan ik (done, folded)
  const parts = s => partsOf(s), pinnedAny = s => parts(s).some(p => secState(s, p.key).pin);
  const mastered = s => parts(s).length > 0 && parts(s).every(p => secState(s, p.key).done);
  const learned = mine.filter(mastered), rest = mine.filter(s => !mastered(s) && !pinnedAny(s));
  // "Nu oefenen": your homework (🏠) first, then what you pinned yourself
  // goals: what you're working towards, with today's planned exercises (screens/goals.js)
  put(app, goalsSection());
  const hw = homeworkNow();
  if (hw.length || pins.length) app.append(el("p", { class: "label" }, "Nu oefenen"));
  put(app, hw, homeworkEmpty());
  // a song with several parts: one card with the song on top (tap it: all its parts, to pin more) and the parts you
  // pinned under it; an item with one part (a drill, a whole exercise) is one row, as before
  const groups = [];
  pins.forEach(([s, sec]) => { const g = groups.find(x => x[0] === s); if (g) g[1].push(sec); else groups.push([s, [sec]]); });
  groups.forEach(([s, secs]) => app.append(isDrill(s) || partsOf(s).length < 2 ? pinRow(s, secs[0]) : songGroup(s, secs)));
  // check-ups: at most two a day, quietly under what you're practising
  const checks = dueChecks().filter(([s]) => shows(s)).slice(0, 2);
  if (checks.length) {
    app.append(el("p", { class: "label" }, "Even checken"));
    checks.forEach(([s, sec]) => app.append(checkRow(s, sec)));
  }
  app.append(routinesSection());
  if (rest.length) {
    app.append(el("p", { class: "label" }, "Nog te leren"));
    rest.forEach(s => app.append(itemRow(s)));
  }
  if (learned.length) {
    const box = el("details", { class: "resting", open: openSongs.has("_learned") }, el("summary", null, "Kan ik · " + learned.length));
    box.addEventListener("toggle", () => { if (box.open) openSongs.add("_learned"); else openSongs.delete("_learned"); });
    learned.forEach(s => box.append(itemRow(s)));
    app.append(box);
  }
  put(app, homeworkOlder());
  if (!pins.length && !rest.length && !hw.length) app.append(el("p", { class: "empty" }, "Nog niets om te oefenen. Tik op + om een oefening of liedje toe te voegen."));
  app.append(weekCard());
  app.append(requestsSection());
  put(app, localAbout());
  // practised somewhere else today (a practice screen, a routine): "Goed geoefend!" now that you're back
  showPending();
}

export { itemRow, listScreen, songView, streakCard };
