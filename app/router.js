import { APP_NAME, APP_TITLE } from "./core/brand.js";
import { app, el } from "./core/dom.js";
import { reduced } from "./core/fx.js";
import { setRawTitle } from "./core/i18n.js";
import { dropIntro, homeTitle } from "./core/local.js";
import { keepAwake, stopMetronome } from "./core/metronome.js";
import { songs } from "./core/state.js";
import { stopMic } from "./guitar/mic.js";
import { partsOf } from "./guitar/tab.js";
import { isDrill } from "./modules/index.js";
import { ideasScreen } from "./screens/ideas.js";
import { pilotScreen } from "./screens/pilot.js";
import { libReturn, libraryItemScreen, libraryMineScreen, libraryScreen } from "./screens/library.js";
import { drumCategoryScreen } from "./screens/drum-library.js";
import { tunerScreen } from "./screens/tuner.js";
import { metronomeScreen } from "./screens/metronome.js";
import { freePlayScreen } from "./screens/freeplay.js";
import { listScreen } from "./screens/list.js";
import { practiceScreen } from "./screens/practice.js";
import { routineById, routineScreen } from "./screens/routine.js";
import { homeworkScreen, inboxScreen } from "./screens/homework.js";
import { drumsheetScreen, refreshTeaching, studentScreen, teacherScreen } from "./screens/teacher.js";

// ================= routing =================
// #/ = list, #/oefen/<id>/<part> = practice screen, #/routine/<id>/<step> = a step of a routine, #/ideeen = ideas board, #/bibliotheek(/<id>) = the exercise library. Phone/browser back goes back to the list,
// and a long-press / ctrl-click on a part opens it in a new tab.
let current = { screen: null };
const listScroll = { y: 0 };
function goBack() {
  if (history.state && history.state.fromList) history.back();
  else location.hash = "#/";
}
// moving to another screen: a soft cross-fade, and the title of the row you tapped flies to the top of the next
// screen (View Transitions; browsers without it, or with less motion asked for, just switch)
function nav() {
  if (!document.startViewTransition || reduced()) return route();
  try {
    const vt = document.startViewTransition(() => route());
    // a second tap while one runs skips the first: not an error
    [vt.ready, vt.finished, vt.updateCallbackDone].forEach(pr => pr && pr.catch(() => {}));
  } catch (e) { route(); }
}
document.addEventListener("click", e => {
  const row = e.target.closest && e.target.closest("a.prow");
  const t = row && row.querySelector(".t");
  if (t) t.style.viewTransitionName = "hero-title";
}, true);
window.addEventListener("hashchange", () => nav());
document.addEventListener("click", e => {
  // remember that this practice screen was opened from the list, so ← Terug can use history.back()
  const a = e.target.closest && e.target.closest('a[href^="#/oefen/"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  if (e.defaultPrevented) return;
  e.preventDefault();
  listScroll.y = window.scrollY;
  history.pushState({ fromList: true }, "", a.getAttribute("href"));
  nav();
});
function route() {
  if (!songs) return;
  window.__booted = true;
  dropIntro();
  const m = location.hash.match(/^#\/oefen\/([^/]+)\/([^/]+)$/);
  const prev = current.screen, leaveY = window.scrollY;   // before the screen is emptied
  stopMetronome();
  stopMic();
  app.textContent = "";
  // a groove enlarged with "⤢ Groter" locks page scrolling until ✕ Sluiten; leaving the screen another way
  // (← Terug, the back gesture) removes the groove, so the lock goes with it
  document.body.classList.remove("no-scroll");
  if (location.hash === "#/spelen") {        // "Gewoon spelen": the timer (screens/freeplay.js)
    window.scrollTo(0, 0);
    current = { screen: "spelen" };
    document.title = "Gewoon spelen";
    return freePlayScreen();
  }
  if (location.hash === "#/stemmen") {
    if (prev !== "stemmen") window.scrollTo(0, 0);
    current = { screen: "stemmen" };
    document.title = "Stemmen";
    return tunerScreen();
  }
  if (location.hash === "#/metronoom") {
    if (prev !== "metronoom") window.scrollTo(0, 0);
    current = { screen: "metronoom" };
    document.title = "Metronoom";
    return metronomeScreen();
  }
  if (location.hash === "#/pilot") {        // the owner's pilot numbers
    if (prev !== "pilot") window.scrollTo(0, 0);
    current = { screen: "pilot" };
    document.title = "Pilotcijfers";
    return pilotScreen();
  }
  if (location.hash === "#/ideeen") {
    if (prev !== "ideeen") window.scrollTo(0, 0);
    current = { screen: "ideeen" };
    document.title = "Ideeënbord";
    return ideasScreen();
  }
  // drums: a built-in category of the library (screens/drum-library.js)
  const dk = location.hash.match(/^#\/bibliotheek\/soort\/([a-z]+)$/);
  if (dk) {
    if (prev !== "soort" || current.id !== dk[1]) window.scrollTo(0, 0);
    current = { screen: "soort", id: dk[1] };
    document.title = "Bibliotheek";
    return drumCategoryScreen(dk[1]);
  }
  // what you shared yourself (and sharing): #/bibliotheek/mijn
  if (location.hash === "#/bibliotheek/mijn") {
    if (prev !== "mijn") window.scrollTo(0, 0);
    current = { screen: "mijn" };
    document.title = "Mijn bibliotheek";
    return libraryMineScreen();
  }
  // the exercise library: #/bibliotheek = the shelves, #/bibliotheek/<id> = one item (its share link)
  const bm = location.hash.match(/^#\/bibliotheek(?:\/([^/]+))?$/);
  if (bm) {
    // list → item: remember where you were in the list; item → list: back there
    const fromList = prev === "bibliotheek" && !current.id && bm[1], toList = prev === "bibliotheek" && current.id && !bm[1];
    if (fromList) libReturn.y = leaveY;
    if (!toList && (prev !== "bibliotheek" || current.id !== (bm[1] || ""))) window.scrollTo(0, 0);
    current = { screen: "bibliotheek", id: bm[1] || "" };
    document.title = "Bibliotheek";
    return bm[1] ? libraryItemScreen(decodeURIComponent(bm[1])) : libraryScreen(toList);
  }
  // homework: #/huiswerk/<sid>/<hid>/<i> = an exercise from your teacher, #/leraar(/<sid>) = the teacher's screens
  const hm = location.hash.match(/^#\/huiswerk\/([^/]+)\/([^/]+)\/(\d+)$/);
  if (hm) {
    const id = hm.slice(1).join("/");
    if (prev !== "huiswerk" || current.id !== id) window.scrollTo(0, 0);
    current = { screen: "huiswerk", id };
    const r = homeworkScreen(decodeURIComponent(hm[1]), decodeURIComponent(hm[2]), +hm[3]);
    if (r) setRawTitle(r.item.title);
    return;
  }
  if (location.hash === "#/berichten") {
    if (prev !== "berichten") window.scrollTo(0, 0);
    current = { screen: "berichten" };
    document.title = "Berichten";
    return inboxScreen();
  }
  const dm = location.hash.match(/^#\/leraar\/drumsheet(?:\/([^/]+))?$/);
  if (dm) {
    if (prev !== "drumsheet") window.scrollTo(0, 0);
    current = { screen: "drumsheet" };
    document.title = "Drumsheet";
    return drumsheetScreen(dm[1] ? decodeURIComponent(dm[1]) : null);
  }
  // #/leraar/<sid>/bekijk(/<hid>/<i>): the student's homework (one exercise) as they see it (screens/preview.js)
  const lm = location.hash.match(/^#\/leraar(?:\/([^/]+))?(\/bekijk(?:\/([^/]+)\/(\d+))?)?$/);
  if (lm && (lm[1] || !lm[2])) {
    const id = (lm[1] || "") + (lm[2] || "");
    if (prev !== "leraar") refreshTeaching();
    if (prev !== "leraar" || current.id !== id) window.scrollTo(0, 0);
    current = { screen: "leraar", id };
    document.title = "Leerlingen";
    return lm[1] ? studentScreen(decodeURIComponent(lm[1]), !!lm[2], lm[3] && decodeURIComponent(lm[3]), lm[4] && +lm[4]) : teacherScreen();
  }
  const rm = location.hash.match(/^#\/routine\/([^/]+)\/(\d+)$/);
  if (rm) {
    const r = routineById(decodeURIComponent(rm[1]));
    if (r) {
      if (prev !== "routine" || current.id !== rm[1] + "/" + rm[2]) window.scrollTo(0, 0);
      current = { screen: "routine", id: rm[1] + "/" + rm[2] };
      return routineScreen(r, Math.min(+rm[2], r.steps.length));
    }
    app.append(el("p", { class: "error" }, "Deze routine bestaat niet meer. ", el("a", { href: "#/" }, "Naar de lijst")));
    return;
  }
  if (m) {
    const s = songs.find(x => x.id === decodeURIComponent(m[1]));
    const sec = s && partsOf(s).find(x => x.key === decodeURIComponent(m[2]));
    if (s && sec) {
      if (prev !== "oefen" || current.id !== s.id + "/" + sec.key) window.scrollTo(0, 0);
      current = { screen: "oefen", id: s.id + "/" + sec.key };
      // "Riff 1 – Song", or "Rockbeat – Practime" for an item with one part of the same name (not "Rockbeat – Rockbeat")
      const one = sec.title === s.title || partsOf(s).length < 2;
      const t = one ? s.title + " – " + APP_NAME : sec.title + " – " + s.title;
      if (isDrill(s)) document.title = t; else setRawTitle(t);   // your own names: not translated
      return practiceScreen(s, sec);
    }
    app.append(el("p", { class: "error" }, "Dit stuk bestaat niet meer. ", el("a", { href: "#/" }, "Naar de lijst")));
    return;
  }
  keepAwake(false);
  if (homeTitle()) setRawTitle(homeTitle()); else document.title = APP_TITLE;
  current = { screen: "list" };
  listScreen();
  if (prev === "oefen") window.scrollTo(0, listScroll.y);
}

export { current, goBack, listScroll, route };
