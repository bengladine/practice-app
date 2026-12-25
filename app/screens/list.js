import { APP_NAME } from "../core/brand.js";
import { localAbout, localNote } from "../core/local.js";
import { MILESTONES, after, confetti, countUp, mark, pop, take, went } from "../core/fx.js";
import { icon, iconNameOf } from "../core/icons.js";
import { lang, locale } from "../core/i18n.js";
import { DEMO, LOCAL, addDays, app, el, put, toast, today, todayKey, ymd } from "../core/dom.js";
import { install, standalone } from "../core/install.js";
import { INSTRUMENTS, instrumentButton, instrumentLabel, currentTab, instrumentOf, instrumentsCard, myInstruments, setTab, settingsForm, shortKicker, shows, showsInstrument } from "../core/instruments.js";
import { videoBlock } from "../core/media.js";
import { checkAnswer, deleteItem, dueChecks, kicker, markPractised, meta, openSongs, pinnedParts, practiceHref, secState, setSec, songs, temposOf } from "../core/state.js";
import { rulesCard, shareScreen, store } from "../core/store.js";
import { findLyricsFor, hasInlineChords, keyLabel, lyricsCard, pdLibrary, sheetText, sheetTools, tabLinks, ytSearch } from "../guitar/sheets.js";
import { parseSections, partsOf } from "../guitar/tab.js";
import { isOwner, needsRules } from "../main.js";
import { MODULES, drillForm, drillView, instrumentsOf, isDrill, moduleOf, unitOf } from "../modules/index.js";
import { route } from "../router.js";
import { overlay, popMenu, songForm } from "./forms.js";
import { partsCard } from "./drum-form.js";
import { requestForm, requestsSection } from "./requests.js";
import { routineById, routineForm, routineHref, routinesOf, routinesSection, session, startStep, stepTarget, totalMin } from "./routine.js";
import { shareItem, shareable, weekCard } from "./library.js";
import { libraryVisible, loadOpen } from "../core/library.js";
import { goalDay, goalToday, goalsSection, toggleToday } from "./goals.js";
import { dueInfo, fmtDay, lastPractised, plannedOn } from "../core/due.js";
import { agoText, dueBar } from "./due.js";
import { accountButton, accountSheet } from "./account.js";
import { mine as myTeachers, studentUnread, teacherOk, teacherUnread } from "../core/homework.js";
import { homeworkEmpty, homeworkNow, homeworkOlder } from "./homework.js";
import { practised, showPending } from "./celebrate.js";
import { streakInfo } from "../core/streak.js";
import { playedOn } from "../core/played.js";
import { freeElapsed, freePlaySheet, freeRunning } from "./freeplay.js";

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
  // drums: parts are names on the item, added here; other instruments get them from the tab
  if (ins === "drums" && !parseSections(song.tab).length) body.append(partsCard(song));
  else if (!parseSections(song.tab).length && !(song.files || []).length) body.append(el("p", { class: "empty" }, "Nog geen tab of blad. Tik op ✏️ Bewerken om er een toe te voegen."));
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
      } }, nm, el("b", null, on ? icon("check", 16) : rest ? icon("moon", 14) : key === todayKey ? icon("check", 16) : String(day.getDate())),
      // a goal or an exercise with practice days planned something that day: a small target, filled once it's done (screens/goals.js)
      (g => g ? el("span", { class: "gmark " + g, title: g === "done" ? "Gedaan" : "Gepland" }, icon("target", 12)) : el("span", { class: "gmark" }))(planDay(day)));
    if (key === todayKey && !on) { b.setAttribute("aria-label", "Vandaag afvinken"); b.title = "Vandaag afvinken"; }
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
    // today's exercises for your goal: open one (▶), or tick it yourself
    weekOffset === 0 ? goalTodayLines() : null,
    // free playing today, or (in the evening, nothing yet today, no goal line) a gentle "Gewoon spelen telt ook"
    weekOffset === 0 ? freeLine(info) : null);
}
// In the app only: no notification of its own (the daily reminder stays as it is).
function freeLine(info) {
  const d = playedOn(), done = (meta.days || []).includes(todayKey);
  const line = (t, s, btn) => el("div", { class: "streak-goal" }, el("div", { class: "sg-line" },
    el("span", { class: "sg-ic" }, icon("note", 18)), el("span", { class: "grow" }, el("span", { class: "sg-t" }, t), el("span", { class: "sg-s" }, s)), btn));
  if (d.free) return line("Vandaag gewoon gespeeld", [el("span", { "data-notr": "" }, d.free + " min"), ...(d.tags || []).length ? [el("span", { "data-notr": "" }, " · "), el("span", null, d.tags.join(", "))] : []],
    el("button", { type: "button", class: "sg-play", "aria-label": "Nog eens spelen", onclick: freePlaySheet }, icon("plus", 16)));
  if (done || freeRunning() || new Date().getHours() < 19 || goalToday().length || dueItems(today).length) return null;
  return line("Geen zin om te oefenen?", "Gewoon spelen telt ook, al is het 10 minuten.",
    el("button", { type: "button", class: "sg-play", "aria-label": "Gewoon spelen", onclick: freePlaySheet }, icon("play", 16)));
}
// exercises with an end date that have a day as practice day, and whether they were practised then
const practisedOn = (s, key) => partsOf(s).some(p => (secState(s, p.key).prac || []).includes(key));
const dueItems = day => songs.filter(s => shows(s) && plannedOn(s, day) && !(partsOf(s).length && partsOf(s).every(p => secState(s, p.key).done)));
// a day on the streak card, goals and exercises together: null, "todo" or "done"
function planDay(day) {
  const all = [goalDay(day), ...dueItems(day).map(s => practisedOn(s, ymd(day)) ? "done" : "todo")].filter(Boolean);
  return !all.length ? null : all.every(x => x === "done") ? "done" : "todo";
}
// one of them today: play it (the part you practise), or tick it yourself
function dueLine(s) {
  const parts = partsOf(s), sec = parts.find(p => secState(s, p.key).pin) || parts.find(p => !secState(s, p.key).done) || parts[0], on = practisedOn(s, todayKey);
  return el("div", { class: "sg-line" + (on ? " on" : "") },
    el("span", { class: "sg-ic" }, icon("calendar", 18)),
    el("span", { class: "grow" }, el("span", { class: "sg-t" }, on ? "Gedaan" : "Vandaag gepland"), el("span", { class: "sg-s", "data-notr": !isDrill(s) }, s.title)),
    on ? null : el("a", { class: "sg-play", href: practiceHref(s, sec), "aria-label": "Oefenen" }, icon("play", 16)),
    el("button", { type: "button", class: "sg-tick" + (on ? " on" : ""), "aria-label": on ? "Gedaan" : "Afvinken", "aria-pressed": String(on), onclick: () => {
      if (on) parts.forEach(p => markPractised(s, p.key, false)); else { markPractised(s, sec.key); practised(); }
      route();
    } }, icon("check", 16)));
}
function goalTodayLines() {
  const list = goalToday(), due = dueItems(today);
  if (!list.length && !due.length) return null;
  return el("div", { class: "streak-goal" }, due.map(dueLine), list.map(({ g, st, target, on }) => el("div", { class: "sg-line" + (on ? " on" : "") },
    el("span", { class: "sg-ic" }, icon("target", 18)),
    el("span", { class: "grow" }, el("span", { class: "sg-t" }, on ? "Gedaan voor je doel" : "Vandaag voor je doel"),
      el("span", { class: "sg-s" }, el("span", { "data-notr": !(target && isDrill(target[0])) }, target ? (target[1].key === "geheel" || isDrill(target[0]) ? target[0].title : target[0].title + " · " + target[1].title) : "…"), " · " + (st.min || 10) + " min")),
    target && !on ? el("a", { class: "sg-play", href: practiceHref(target[0], target[1]), "aria-label": "Oefenen" }, icon("play", 16)) : null,
    el("button", { type: "button", class: "sg-tick" + (on ? " on" : ""), "aria-label": on ? "Gedaan" : "Afvinken", "aria-pressed": String(on), onclick: () => toggleToday(g, st) }, icon("check", 16)))));
}
// under the streak: start your routine (the first one on screen), and "Gewoon spelen"
function startButtons() {
  const routine = startRoutineButton();
  const run = freeRunning();
  const free = run ? el("a", { class: "rt-resume", href: "#/spelen" }, "▶ Verder met gewoon spelen", el("span", { "data-notr": "" }, " · " + Math.floor(freeElapsed() / 60000) + " min"))
    : el("button", { type: "button", class: "free-btn", onclick: freePlaySheet }, icon("note", 18), " Gewoon spelen");
  return [routine, free];
}
function startRoutineButton() {
  // a routine running: "▶ Verder met …" instead
  const running = session && routineById(session.id);
  if (running) return el("a", { class: "rt-resume", href: routineHref(running, session.n) },
    "▶ Verder met " + running.title + " · stap " + (session.n + 1) + " van " + running.steps.length);
  const r = routinesOf().find(r => { const its = r.steps.map(stepTarget).filter(Boolean); return !its.length || its.some(([it]) => shows(it)); });
  if (!r) return null;
  return el("a", { class: "btn primary start-routine", href: routineHref(r, 0), onclick: () => startStep(r, 0, true) },
    icon("play", 18), el("span", null, "Start routine"), el("span", { "data-notr": "" }, " · " + r.title + " · "), el("span", null, totalMin(r) + " min"));
}

function itemRow(s) {
  const parts = partsOf(s);
  const done = parts.filter(p => secState(s, p.key).done).length;
  const pins = parts.filter(p => secState(s, p.key).pin).length;
  const d = el("details", { class: "song", open: openSongs.has(s.id) },
    el("summary", null,
      el("span", { class: "mark" }, done && done === parts.length ? "✓" : s.kind === "oefening" ? "•" : moduleOf(s.kind) ? moduleOf(s.kind).icon : "♪"),
      el("span", null, el("div", { class: "kicker", "data-notr": !isDrill(s) }, isDrill(s) ? shortKicker(s) : (s.artist || "")),
        el("div", { style: "font-weight:700", "data-notr": !isDrill(s) }, s.title)),
      el("span", { class: "sum-right" }, s.due && done < parts.length ? el("div", { class: "due-on", "data-notr": "" }, fmtDay(s.due)) : null, pins ? el("div", { class: "chip pin" }, "📌 " + pins) : null,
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

// Behind "+": four rows (what you make yourself, and the library to pick from), the rest as two quiet links. The
// exercise kinds of each instrument (Toonladder, Akkoorden, …) are tiles in the library; drums have their own
// categories there.
function addMenu() {
  const drums = currentTab() === "drums";
  const go = f => () => { ov.remove(); f(); };
  const row = (ic, label, sub, attrs) => el(attrs.href ? "a" : "button", Object.assign({ class: "set-row add-row" }, attrs),
    icon(ic, 22), el("span", { class: "grow" }, el("span", { class: "add-t" }, label), el("span", { class: "add-s" }, sub)), icon("right", 18));
  const ov = overlay("Toevoegen",
    el("p", { class: "add-lbl" }, "Zelf maken"),
    el("div", { class: "set-list" },
      drums ? row("note", "Eigen oefening", "Liedje, pdf, link of een groove", { onclick: go(() => songForm(null)) })
        : row("note", "Liedje of oefening", "Zoek een nummer of maak je eigen", { onclick: go(() => songForm(null)) }),
      row("routine", "Routine maken", "Je oefensessie, stap voor stap", { onclick: go(() => routineForm()) })),
    el("p", { class: "add-lbl" }, "Kiezen"),
    el("div", { class: "set-list" },
      row("library", "Uit de bibliotheek", drums ? "Grooves, rudimenten, polyritmes, lezen…" : "Toonladders, akkoorden en meer oefensoorten", { href: "#/bibliotheek", onclick: () => ov.remove() }),
      showsInstrument("guitar") && !drums ? row("guitar", "Liedjes kiezen", "Bekende nummers om mee te beginnen", { onclick: go(() => pdLibrary()) }) : null),
    el("p", { class: "hint add-links" },
      el("button", { type: "button", class: "linkish", onclick: go(() => requestForm()) }, "Iets aanvragen"), " · ",
      el("a", { href: "#/ideeen", onclick: () => ov.remove() }, "Ideeënbord")));
}
// a check-up: something you could do, back after a while. Play it (▶), then: still good, or practise it again
function checkRow(s, sec) {
  const title = sec.key === "geheel" || isDrill(s) || sec.title === s.title ? s.title : s.title + " · " + sec.title;
  const row = el("div", { class: "check-row" },
    el("a", { class: "check-top", href: practiceHref(s, sec) },
      el("span", { class: "tile" }, icon("repeat", 20)),
      el("span", { class: "grow" }, el("div", { class: "kicker", "data-notr": !isDrill(s) && s.kind !== "oefening" }, shortKicker(s)),
        el("div", { class: "t", "data-notr": !isDrill(s) }, title)),
      el("span", { class: "go" }, icon("play", 16))),
    el("div", { class: "check-ask" }, el("span", { class: "hint", style: "margin:0" }, "Kan je dit nog?"),
      el("button", { class: "small", onclick: () => { pop(row, .4); checkAnswer(s, sec.key, true); toast("✓ Zit er nog in. Volgende check later."); } }, icon("check", 16), "Ja"),
      el("button", { class: "small", onclick: () => { checkAnswer(s, sec.key, false); toast("Terug bij ‘Nu oefenen’"); } }, "Nee")));
  return row;
}
// when you last practised it, small, once that's a few days ago
function agoMark(st) {
  const n = lastPractised(st);
  return n == null || n < 3 ? null : el("span", { class: "ago", title: agoText(n), "aria-label": agoText(n) }, icon("history", 12), el("span", null, n + " d"));
}
const dueDate = (s, info) => info ? el("span", { class: "due-on" + (info.soon ? " soon" : "") }, " · ", el("span", { "data-notr": "" }, fmtDay(s.due))) : null;
// one row under "Nu oefenen": a pinned part (in a song card: inPart = without the tile and the song's name)
function pinRow(s, sec, inPart) {
  const tempos = temposOf(s, sec.key), ticks = secState(s, sec.key).ticks || [];
  // the end date and its bar; in a song card they are on the song (songGroup)
  const info = inPart ? null : dueInfo(s, tempos, ticks), ago = agoMark(secState(s, sec.key));
  return el("a", { class: "prow" + (inPart ? " part" : "") + (info ? " due" : ""), href: practiceHref(s, sec) },
    // the exercise's own icon (the one in the + menu: 🥁 groove, 🥢 rudiment…); a song gets the note
    inPart ? null : el("span", { class: "tile" }, icon(isDrill(s) ? (moduleOf(s.kind) && iconNameOf(moduleOf(s.kind).icon)) || "drill" : "note", 22)),
    el("span", { class: "grow" },
      inPart ? null : el("div", { class: "kicker" }, el("span", { "data-notr": !isDrill(s) && s.kind !== "oefening" }, shortKicker(s)), ago),
      // a whole exercise ("Solo maken" without tab): its own title, not "Heel de oefening"
      el("div", { class: "t", "data-notr": !isDrill(s) && (sec.key !== "geheel" || s.kind === "oefening") }, sec.key === "geheel" && s.kind === "oefening" ? s.title : sec.title),
      // the next step of the ladder (the last one once all are done), and the end date
      el("div", { class: "p" }, (tempos.find(t => !ticks.includes(t)) || tempos[tempos.length - 1]) + (unitOf(s) === "s" ? " s" : " bpm"), dueDate(s, info), inPart ? ago : null)),
    el("button", { class: "small ghost more-btn", title: "Meer", "aria-label": "Meer", onclick: e => { e.preventDefault(); e.stopPropagation(); pinMenu(s, sec); } }, icon("more", 20)),
    el("span", { class: "go" }, icon("play", 16)), info ? dueBar(info) : null);
}
// a song under "Nu oefenen": its name (opens the whole song, every part with 📌 Vastzetten) and the parts you practise
function songGroup(s, secs) {
  const all = partsOf(s).length, info = dueInfo(s);
  const head = el("details", { class: "song pgroup-head", open: openSongs.has(s.id) },
    el("summary", null,
      el("span", { class: "tile" }, icon("note", 22)),
      el("span", { class: "grow" }, el("div", { class: "kicker", "data-notr": "" }, s.artist || (s.kind === "oefening" ? "Oefening" : "")),
        el("div", { class: "t", "data-notr": "" }, s.title),
        info ? el("div", { class: "due-on" + (info.soon ? " soon" : ""), "data-notr": "" }, fmtDay(s.due)) : null),
      el("span", { class: "sum-right hint", style: "margin:0" }, secs.length + " van " + all + " stukken")));
  let built = false;
  const build = () => { if (!built) { head.append(songView(s)); built = true; } };
  head.addEventListener("toggle", () => { if (head.open) { openSongs.add(s.id); build(); } else openSongs.delete(s.id); });
  if (head.open) build();
  return el("div", { class: "pgroup" }, head, secs.map(sec => pinRow(s, sec, true)), info ? dueBar(info) : null);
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

// a header button: its icon with a short label under it (a link, or a button that opens a menu)
function hbtn(tag, attrs, ic, label, ...extra) {
  return el(tag, Object.assign({}, attrs, { class: "hbtn" + (attrs.class ? " " + attrs.class : "") }), icon(ic, 22), el("span", { class: "hlbl" }, label), ...extra);
}
// the metronome, and for an instrument you tune (guitar, bass, ukulele, cello) the tuner too: then "Tools" opens a
// small menu; otherwise the button goes straight to the metronome
function toolsButton() {
  if (!myInstruments().some(k => ["guitar", "bass", "ukulele", "cello"].includes(k))) return hbtn("a", { href: "#/metronoom" }, "metronome", "Metronoom");
  return hbtn("button", { type: "button", "aria-haspopup": "menu", "aria-expanded": "false", onclick: e => popMenu(e.currentTarget, [
    ["metronome", "Metronoom", () => { location.hash = "#/metronoom"; }],
    ["fork", "Stemapparaat", () => { location.hash = "#/stemmen"; }]]) }, "metronome", "Tools");
}
// the account button's menu: Instellingen, Practime delen, the app on your home screen, and your account
function accountMenu(anchor) {
  popMenu(anchor, [
    ["settings", "Instellingen", () => settingsForm()],
    ["share", "Practime delen", () => shareScreen(isOwner() && !needsRules)],
    standalone() ? null : ["phone", "App installeren", () => install()],
    ["user", LOCAL ? "Zonder account" : DEMO ? "Demo" : "Account en privacy", () => accountSheet()]]);
}

// "Practime" next to the logo only when it fits whole: with many header buttons (instrument switch, Berichten…) on a
// phone it would be cut off to "P", so then the logo alone
function fitName() {
  const h = document.querySelector(".top .app-name"), t = h && h.querySelector(".app-name-txt");
  if (!t) return;
  h.classList.remove("logo-only");
  if (t.scrollWidth > t.clientWidth + 1) h.classList.add("logo-only");
}
addEventListener("resize", fitName);
function listScreen() {
  app.className = "";
  // is the exercise library open yet (for 📚 here, "📚 Bibliotheek" and "📤 Delen"); asked once
  // every instrument has built-in tiles (drum categories, the other instruments' exercise kinds), so it's always there
  const libOn = () => true;
  const libLink = hbtn("a", { href: "#/bibliotheek", hidden: !libOn() }, "library", "Bibliotheek");
  loadOpen().then(() => { libLink.hidden = !libOn(); }).catch(() => {});
  put(app, el("div", { class: "top" },
    // the logo, and the name next to it while there is room (CSS: a narrow screen with the instrument switch shows only the logo)
    el("h1", { class: "grow app-name" }, el("img", { class: "app-logo", src: "img/icon-192.png?v=2", alt: "", width: 32, height: 32 }), el("span", { class: "app-name-txt" }, APP_NAME)),
    instrumentButton(),
    libLink,
    // a student: all conversations with the teacher, with the number of unread replies (whatever instrument is on screen)
    myTeachers.length ? hbtn("a", { href: "#/berichten", class: "badge-host" }, "chat", "Berichten",
      studentUnread() ? el("span", { class: "badge" + (went("stu", studentUnread()) ? " pop-in" : ""), "aria-label": studentUnread() + " nieuwe berichten" }, String(studentUnread())) : null) : null,
    teacherOk ? hbtn("a", { href: "#/leraar", class: "badge-host" }, "students", "Leerlingen",
      teacherUnread() ? el("span", { class: "badge" + (went("tea", teacherUnread()) ? " pop-in" : ""), "aria-label": teacherUnread() + " nieuwe berichten" }, String(teacherUnread())) : null) : null,
    toolsButton(),
    // settings, sharing, installing the app and the account itself are in this menu
    accountButton(accountMenu),
    // on a phone: a round + at the bottom right (CSS), on a wider screen: the button in the header
    el("button", { class: "primary add-btn", "aria-label": "Toevoegen", onclick: addMenu }, icon("plus", 20), el("span", { class: "add-txt" }, " Toevoegen"))));
  if (LOCAL) app.append(localNote());
  else if (DEMO) app.append(el("p", { class: "sub" }, "Demo: alles blijft in deze browser."));
  if (needsRules && isOwner()) app.append(rulesCard());
  put(app, instrumentsCard(), streakCard(), ...startButtons());
  requestAnimationFrame(fitName);

  const pins = pinnedParts().filter(([s]) => shows(s));
  const mine = songs.filter(shows);
  // three lists: Nu oefenen (homework + what you pinned), Nog te leren (the rest), Kan ik (done, folded)
  const parts = s => partsOf(s), pinnedAny = s => parts(s).some(p => secState(s, p.key).pin);
  const mastered = s => parts(s).length > 0 && parts(s).every(p => secState(s, p.key).done);
  const learned = mine.filter(mastered), rest = mine.filter(s => !mastered(s) && !pinnedAny(s));
  // "Nu oefenen": what you pinned, the first few (the rest behind "Toon alle"); a song with several parts is one card
  // with the song on top (tap it: all its parts, to pin more) and the parts you pinned under it
  const groups = [];
  pins.forEach(([s, sec]) => { const g = groups.find(x => x[0] === s); if (g) g[1].push(sec); else groups.push([s, [sec]]); });
  if (groups.length) {
    app.append(el("p", { class: "label" }, "Nu oefenen"));
    const SHOW = 4, all = openSongs.has("_allpins");
    const box = el("div", { class: "pin-list" });
    groups.slice(0, all ? groups.length : SHOW).forEach(([s, secs]) => box.append(isDrill(s) || partsOf(s).length < 2 ? pinRow(s, secs[0]) : songGroup(s, secs)));
    if (groups.length > SHOW) box.append(el("button", { type: "button", class: "show-all", onclick: () => { if (all) openSongs.delete("_allpins"); else openSongs.add("_allpins"); route(); } },
      all ? "Minder tonen" : "Toon alle " + groups.length));
    app.append(box);
  }
  // homework from your teacher: its own section (its first line says from whom and how far you are)
  const hw = homeworkNow();
  if (hw.length) app.append(el("div", { class: "hw-section" }, hw));
  put(app, homeworkEmpty());
  // goals: what you're working towards (today's exercises for it are on the streak card)
  put(app, goalsSection());
  // check-ups: at most two a day, quietly under what you're practising
  const checks = dueChecks().filter(([s]) => shows(s)).slice(0, 2);
  if (checks.length) {
    app.append(el("p", { class: "label" }, "Even checken"));
    checks.forEach(([s, sec]) => app.append(checkRow(s, sec)));
  }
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
  // your routines, to edit or start another one (the first one also has the big button at the top)
  app.append(routinesSection(false));
  if (!pins.length && !rest.length && !hw.length) app.append(el("p", { class: "empty" }, "Nog niets om te oefenen. Tik op + om een oefening of liedje toe te voegen."));
  app.append(weekCard());
  app.append(requestsSection());
  put(app, localAbout());
  // practised somewhere else today (a practice screen, a routine): "Goed geoefend!" now that you're back
  showPending();
}

export { itemRow, listScreen, songView, streakCard };
