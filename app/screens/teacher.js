import { ask, askDiscard } from "../core/ask.js";
import { hm as hoursMin, weekMinutes } from "../core/played.js";
import { addDays, app, el, prefs, put, rid, savePrefs, today, todayKey, toast, ymd } from "../core/dom.js";
import { hwFile, hwWord, markCarried, notYet, noteBlock, noteLines, putHwFile, routineLine } from "../core/homework.js";
import { libraryVisible, loadOpen } from "../core/library.js";
import { pickFromLibrary, pickRow, shareExercise } from "./library.js";
import { grooveCardPreview, grooveParam, grooveQuery, pickMeasures, previewOf } from "../modules/groove.js";
import { daysInRow, LANGS, lang, locale, tr } from "../core/i18n.js";
import { readB64, shrinkImage, store } from "../core/store.js";
import { meta } from "../core/state.js";
import { addStudent, dateLabel, deleteHomework, deleteStudent, exerciseProgress, inviteLink, loadTeaching, markSeen, saveHomework,
  streakOf, teacherOk, unread, updateStudent } from "../core/homework.js";
import { INSTRUMENTS, myInstruments } from "../core/instruments.js";
import { barsOf, comesOut, groupsOf } from "../modules/bars.js";
import { MODULES, drillTitle, instrumentsOf, jamOn, moduleOf } from "../modules/index.js";
import { goBack, route } from "../router.js";
import { field, overlay, popMenu } from "./forms.js";
import { icon } from "../core/icons.js";
import { messageCard } from "./messages.js";
import { previewExercise, routineRow } from "./preview.js";
import { riffFit, riffStage } from "./play-along.js";
import { riffRows } from "./riffs.js";
import { riffFits } from "../modules/riff-data.js";
import { stopMetronome } from "../core/metronome.js";
import { goalCards, goalForm } from "./teacher-goals.js";
import { writeScreen } from "./write.js";
import * as cal from "../core/calendar.js";
import { DURATIONS, METHODS, balance, balanceText, csv, deleteEntry, deleteMoney, eur, loadMoney, num, saveEntry, saveRate, totals } from "../core/ledger.js";

// ================= homework: the teacher's side =================
// #/leraar = your students (streak, last 14 days, newest homework, invite link), #/leraar/<sid> = one student's homework
// with how far they got per exercise. Homework is made of Practime items (any module) or a free exercise (text/video).
// Data: core/homework.js. Loaded fresh each time the screen opens (it isn't part of your own songs).
let students = null, loading = false;
// new messages while this screen is open (core/homework.js): load the students again
window.addEventListener("pa-refresh", () => { if (students && /^#\/leraar/.test(location.hash) && !isWriting()) refresh(); });
// the Drumsheet screen is never redrawn by a refresh: that would reload Drumsheet and lose what you're writing
const isWriting = () => /^#\/leraar\/drumsheet/.test(location.hash);
async function refresh() {
  loading = true;
  try { students = await loadTeaching(); await Promise.all(students.map(loadMoney)); syncBalances(students); await cal.load(students, calWeek); }
  catch (e) { toast("Laden mislukt: " + (e.code || e.message), 5000); students = students || []; }
  loading = false;
  if (/^#\/leraar/.test(location.hash) && (!isWriting() || !drawnWriting)) route();
}
// What the student sees of the bookkeeping (when you turn it on, studentForm): only the balance, on their entry as
// balance {amount, lessons} (lessons = how many lessons the credit covers at your rate). Written when it changed;
// null when it's off. Never for a link nobody joined yet (anyone with the link could read it).
function syncBalances(list) {
  list.forEach(e => {
    if (!e.money || !e.student || e.student === "left") return;
    let want = null;
    if (e.showBalance) {
      const amount = Math.round(balance(e) * 100) / 100, price = num(e.money.price);
      want = { amount, lessons: amount > 0 && price > 0 ? Math.floor(amount / price + 1e-9) : 0 };
    }
    if (JSON.stringify(want) === JSON.stringify(e.balance || null)) return;
    updateStudent(e.id, { balance: want }).then(() => { e.balance = want; }).catch(err => console.warn("saldo:", err));
  });
}
let drawnWriting = false;
// not a teacher (Drumsheet's Homework button opens this for everyone): only "for yourself", no students to load
function drumsheetScreen(sid) {
  if (!teacherOk) { drawnWriting = true; return writeScreen([], null, homeworkForm, false); }
  if (!students) { app.append(el("p", { class: "empty" }, "Laden…")); drawnWriting = false; if (!loading) refresh(); return; }
  drawnWriting = true;
  writeScreen(students, sid, homeworkForm, true);
}
// ---- the agenda (core/calendar.js): lessons in the app, synced to Google Calendar if you turn that on ----
let calWeek = 0;   // 0 = this week
const pad2 = n => String(n).padStart(2, "0");
const hm = d => pad2(d.getHours()) + ":" + pad2(d.getMinutes());
const dayName = d => d.toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" }).replace(".", "");
// Google's answers, in words a teacher can act on; null = you closed the window yourself (say nothing)
function googleTrouble(err) {
  const c = String(err.code || err.message || "");
  if (/closed|popup-closed|cancelled-popup|access_denied/.test(c)) return null;
  if (c === "no-google") return "Synchroniseren met Google Agenda kan nu alleen als je in Practime inlogt met Google. Je agenda in de app werkt wel.";
  if (/user-mismatch/.test(c)) return "Kies het Google-account waarmee je in Practime inlogt.";
  if (/popup-blocked|popup_failed/.test(c)) return "Je browser hield het venster van Google tegen: sta pop-ups toe voor deze site en probeer opnieuw.";
  return "Google Agenda lukte niet: " + c;
}
const sayTrouble = err => { const t = googleTrouble(err); if (t) toast(t, 7000); };
// after saving: where it went
function savedToast(waiting, what) {
  if (!cal.syncOn()) return toast("✓ " + what);
  toast(waiting ? "✓ " + what + " · nog niet in Google Agenda (tik op Synchroniseren)" : "✓ " + what + " · ook in Google Agenda", waiting ? 5000 : 2500);
}
// a key from Google on the tap itself (the browser blocks Google's window if it opens later)
const keyFirst = async () => { if (cal.syncOn() && !cal.connected()) await cal.ensureKey(); };
async function syncStart() {
  try { const n = await cal.syncStart(); await cal.load(students || [], calWeek); route();
    toast("✓ Je agenda synchroniseert nu met " + (cal.syncEmail() || "Google Agenda") + (n ? " · " + n + " wachten nog" : ""), 5000); }
  catch (err) { sayTrouble(err); }
}
async function syncNow() {
  try { const n = await cal.syncNow(); await cal.load(students || [], calWeek); route(); toast(n ? n + " wachten nog op Google Agenda" : "✓ Alles staat in Google Agenda"); }
  catch (err) { sayTrouble(err); }
}
async function syncStop() {
  if (!(await ask("Stoppen met synchroniseren? Wat al in je Google Agenda staat, blijft daar staan.", { yes: "Stoppen" }))) return;
  try { await cal.syncStop(); route(); toast("Je agenda staat nu alleen in de app"); }
  catch (err) { toast("Lukte niet: " + (err.code || err.message), 5000); }
}
async function cancelLesson(ev) {
  const s = (students || []).find(x => x.id === ev.sid);
  const also = cal.syncOn() ? " (ook uit je Google Agenda)" : "";
  if (!(await ask((s ? "Les van " + s.name : ev.title) + " op " + dayName(ev.start) + " " + hm(ev.start) + " verwijderen" + also + "?", { yes: "Verwijderen", danger: true }))) return false;
  try { await keyFirst(); const n = await cal.remove(ev); savedToast(n, "Verwijderd"); route(); return true; }
  catch (err) { toast(err.message === "expired" ? "Verbind eerst met Google Agenda (Synchroniseren)" : "Verwijderen lukte niet: " + err.message, 5000); return false; }
}
// the line under the week: syncing with Google Calendar or not
function syncLine() {
  if (!cal.syncOn()) return el("div", { class: "row cal-sync" },
    el("span", { class: "hint grow" }, "Alleen in de app."),
    el("button", { class: "small ghost", onclick: syncStart }, "Synchroniseren met Google Agenda"));
  const n = cal.pending();
  return el("div", { class: "row cal-sync" },
    el("span", { class: "hint grow" }, n ? el("span", null, n === 1 ? "1 wijziging wacht op Google Agenda" : n + " wijzigingen wachten op Google Agenda")
      : [el("span", null, "Gesynchroniseerd met Google Agenda"), cal.syncEmail() ? el("span", { "data-notr": "" }, " · " + cal.syncEmail()) : null]),
    n || !cal.connected() ? el("button", { class: "small", onclick: syncNow }, "Synchroniseren") : null,
    el("button", { class: "small ghost", onclick: syncStop }, "Stoppen"));
}
// your lessons this week, ‹ › for other weeks; tap a lesson to change or delete it
function calendarCard() {
  const wk = cal.addD(cal.mondayOf(new Date()), calWeek * 7), end = cal.addD(wk, 7);
  const go = n => async () => { calWeek = n; await cal.load(students, calWeek); route(); };
  const title = calWeek === 0 ? "Deze week" : calWeek === 1 ? "Volgende week" : calWeek === -1 ? "Vorige week" : "Week van " + dateLabel(ymd(cal.mondayOf(wk)));
  const now = new Date(), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = cal.addD(wk, i), dn = cal.addD(d, 1), evs = cal.lessons().filter(e => e.start >= d && e.start < dn);
    return el("div", { class: "wday" + (d.getTime() === t0.getTime() ? " today" : "") + (evs.length ? "" : " empty") },
      el("div", { class: "wday-head", "data-notr": "" }, dayName(d)),
      evs.map(ev => {
        const st = students.find(x => x.id === ev.sid);
        const open = ev.own ? () => planForm(st || null, ev) : ev.link ? () => window.open(ev.link, "_blank") : null;
        return el("div", { class: "wles-row" },
          el("button", { type: "button", class: "wles" + (ev.end < now ? " past" : ""), onclick: open,
              title: ev.google ? "Uit je Google Agenda" : ev.waiting ? "Wacht op Google Agenda" : "Wijzigen" },
            el("b", null, hm(ev.start)), " ", el("span", { "data-notr": "" }, st ? st.name : ev.title),
            ev.google ? el("span", { class: "wles-tag" }, "G") : ev.waiting ? el("span", { class: "wles-tag" }, "⏳") : null),
          ev.google ? el("button", { class: "wles-del", title: "Les verwijderen (afgezegd)", onclick: () => cancelLesson(ev) }, "✕") : null);
      }));
  });
  const n = cal.lessons().filter(e => e.start >= wk && e.start < end).length;
  return el("section", { class: "card" },
    el("div", { class: "row", style: "margin:0;justify-content:space-between;align-items:center" }, el("b", null, "📅 " + title),
      el("span", null, el("button", { class: "small ghost", onclick: go(calWeek - 1) }, "‹"), calWeek ? el("button", { class: "small ghost", onclick: go(0) }, "Vandaag") : null,
        el("button", { class: "small ghost", onclick: go(calWeek + 1) }, "›"),
        el("button", { class: "small", onclick: () => planForm(null) }, icon("plus", 16), "Les"))),
    cal.calError() ? el("p", { class: "hint" }, cal.calError()) : null,
    el("div", { class: "week-grid" }, days),
    el("p", { class: "hint", style: "margin:6px 0 0" }, n + (n === 1 ? " les" : " lessen")),
    syncLine());
}
const lessonTitle = e => e ? e.name + (writesDrums(e) ? " 🥁" : " · les") : "";
// plan a lesson for a student (or pick one; or another appointment), a week after the next/last one by default;
// with ev (a lesson of the app): change or delete it
function planForm(e, ev) {
  const prev = e && cal.lastLesson(e.id), nxt = e && cal.nextLesson(e.id);
  let base;
  if (ev) base = ev.start;
  else { base = nxt ? cal.addD(nxt.start, 7) : prev ? cal.addD(prev.start, 7) : cal.addD(new Date(), calWeek * 7 + 7); while (base < new Date()) base.setDate(base.getDate() + 7); }
  const date = el("input", { type: "date", value: ymd(base) });
  const time = el("input", { type: "time", step: "300", value: ev ? hm(ev.start) : prev || nxt ? hm((prev || nxt).start) : "17:00" });
  const dur = durationSelect(ev ? Math.round((ev.end - ev.start) / 60000) : (e && e.money && e.money.duration) || (prev ? Math.round((prev.end - prev.start) / 60000) : 60));
  const title = el("input", { value: ev ? ev.title : lessonTitle(e) });
  // no student given and not changing a lesson: choose who it's for
  let who = null, typed = !!ev;
  title.addEventListener("input", () => { typed = true; });
  if (!e && !ev) {
    who = el("select", null, (students || []).slice().sort((a, b) => (a.name || "").localeCompare(b.name || "")).map(s => el("option", { value: s.id, "data-notr": "" }, s.name)),
      el("option", { value: "" }, "Andere afspraak"));
    who.addEventListener("change", () => { if (!typed) title.value = lessonTitle((students || []).find(s => s.id === who.value)); });
    title.value = lessonTitle((students || []).find(s => s.id === who.value));
  }
  const repeat = el("select", null, el("option", { value: "1" }, "Eén keer"), el("option", { value: "4" }, "4 weken (wekelijks)"), el("option", { value: "8" }, "8 weken (wekelijks)"), el("option", { value: "12" }, "12 weken (wekelijks)"));
  const sidOf = () => who ? who.value || null : e ? e.id : null;
  const save = async () => {
    if (!date.value || !time.value) return toast("Kies een datum en uur");
    const start = new Date(date.value + "T" + time.value + ":00");
    const sid = sidOf(), t = title.value.trim() || lessonTitle((students || []).find(s => s.id === sid)) || "Afspraak";
    try {
      await keyFirst();
      const n = ev ? await cal.update(ev.own, { start: start.getTime(), minutes: +dur.value, title: t })
        : await cal.plan(t, start, +dur.value, +repeat.value, sid);
      ov.remove(); savedToast(n, ev ? "Opgeslagen" : "In je agenda gezet"); await cal.load(students, calWeek); route();
    } catch (err) { toast("Lukte niet: " + (err.code || err.message), 5000); }
  };
  const ov = overlay(ev ? "Les wijzigen" : "Les plannen" + (e ? " · " + e.name : ""),
    !ev && nxt ? el("p", { class: "hint" }, "Volgende les staat al op " + dayName(nxt.start) + " " + hm(nxt.start) + ".") : null,
    who ? field("Voor", who) : null,
    el("div", { class: "grid2" }, field("Datum", date), field("Uur", time)),
    el("div", { class: "grid2" }, field("Duur", dur), ev ? null : field("Herhalen", repeat)),
    field("Titel", title),
    cal.syncOn() ? el("p", { class: "hint" }, "Komt ook in je Google Agenda.") : null,
    el("div", { class: "row" }, el("button", { class: "primary", onclick: save }, ev ? "Opslaan" : "In agenda zetten"),
      ev ? el("button", { onclick: async () => { if (await cancelLesson(ev)) ov.remove(); } }, "Verwijderen") : null,
      el("button", { onclick: () => ov.remove() }, "Annuleren")));
}
// the last lesson: the newest homework, a lesson in the bookkeeping or a past lesson in your calendar
function lastLessonDate(e) {
  const hw = e.homework[0] ? (e.homework[0].date || e.homework[0].id).slice(0, 10) : "";
  const led = (e.ledger || []).filter(x => num(x.price) > 0 && x.date).map(x => x.date.slice(0, 10)).sort().pop() || "";
  const c = cal.lastLesson(e.id);
  return [hw, led, c ? ymd(c.start) : ""].sort().pop();
}
const writesDrums = e => !e.instrument || e.instrument === "drums";

// The student's link in a small window: copy it, or (on a phone) share it with an app.
// Sharing is only offered on touch devices: on a computer it opens a system menu of apps you may not have.
// the message that goes along with the link, in the student's language (it is sent as written)
const INVITE = {
  nl: (n, l) => "Hoi " + n + "! Hier is je oefen-app met je huiswerk. Open de link en log in (eenmalig): " + l,
  en: (n, l) => "Hi " + n + "! Here is your practice app with your homework. Open the link and sign in (just once): " + l,
  fr: (n, l) => "Salut " + n + " ! Voici ton appli d'entraînement avec tes devoirs. Ouvre le lien et connecte-toi (une seule fois) : " + l,
  es: (n, l) => "¡Hola " + n + "! Aquí tienes tu app para practicar con tus deberes. Abre el enlace e inicia sesión (solo una vez): " + l,
  de: (n, l) => "Hallo " + n + "! Hier ist deine Übe-App mit deinen Hausaufgaben. Öffne den Link und melde dich an (nur einmal): " + l,
  pt: (n, l) => "Oi, " + n + "! Aqui está seu app de prática com sua lição de casa. Abra o link e entre (só uma vez): " + l,
  it: (n, l) => "Ciao " + n + "! Ecco la tua app per esercitarti, con i tuoi compiti. Apri il link e accedi (una volta sola): " + l,
  pl: (n, l) => "Cześć, " + n + "! Oto Twoja aplikacja do ćwiczenia z zadaniami. Otwórz link i zaloguj się (tylko raz): " + l,
  ru: (n, l) => "Привет, " + n + "! Вот твоё приложение для занятий с заданиями. Открой ссылку и войди (только один раз): " + l,
  ar: (n, l) => "مرحبًا " + n + "! هذا تطبيقك للتمرّن وفيه واجباتك. افتح الرابط وسجّل الدخول (مرة واحدة فقط): " + l,
  tr: (n, l) => "Merhaba " + n + "! İşte ödevlerinle birlikte çalışma uygulaman. Bağlantıyı aç ve giriş yap (yalnızca bir kez): " + l,
  id: (n, l) => "Hai " + n + "! Ini aplikasi latihanmu beserta PR-mu. Buka tautannya dan masuk (cukup sekali): " + l,
  uk: (n, l) => "Привіт, " + n + "! Ось твій застосунок для занять із завданнями. Відкрий посилання та увійди (лише один раз): " + l,
  ja: (n, l) => n + "さん、こんにちは！ 宿題が入った練習アプリです。リンクを開いてログインしてください（最初の1回だけ）：" + l,
  ko: (n, l) => n + " 님, 안녕하세요! 숙제가 들어 있는 연습 앱이에요. 링크를 열고 로그인하세요(한 번만 하면 돼요): " + l,
  zh: (n, l) => n + "，你好！这是你的练习应用，作业就在里面。打开链接并登录（只需一次）：" + l,
  sv: (n, l) => "Hej " + n + "! Här är din övningsapp med dina läxor. Öppna länken och logga in (bara en gång): " + l,
  da: (n, l) => "Hej " + n + "! Her er din øveapp med dine lektier. Åbn linket, og log ind (kun én gang): " + l,
  no: (n, l) => "Hei " + n + "! Her er øveappen din med leksene dine. Åpne lenken og logg inn (bare én gang): " + l,
  fi: (n, l) => "Hei " + n + "! Tässä on harjoittelusovelluksesi läksyineen. Avaa linkki ja kirjaudu (vain kerran): " + l,
  cs: (n, l) => "Ahoj, " + n + "! Tady je tvoje aplikace na cvičení s domácími úkoly. Otevři odkaz a přihlas se (jen jednou): " + l,
  ro: (n, l) => "Bună, " + n + "! Iată aplicația ta de exersat, cu temele tale. Deschide linkul și conectează-te (o singură dată): " + l,
  hu: (n, l) => "Szia, " + n + "! Itt a gyakorlóappod a házi feladataiddal. Nyisd meg a linket, és lépj be (csak egyszer kell): " + l,
  el: (n, l) => "Γεια σου, " + n + "! Αυτή είναι η εφαρμογή μελέτης σου με τη δουλειά για το σπίτι. Άνοιξε τον σύνδεσμο και συνδέσου (μόνο μία φορά): " + l
};
function copyLink(e) {
  const link = inviteLink(e.id);
  const text = (INVITE[e.lang] || INVITE.nl)(e.name, link);
  const input = el("input", { value: link, readonly: "", "data-notr": "", onfocus: ev => ev.target.select() });
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); }
    catch (err) { input.focus(); input.select(); document.execCommand && document.execCommand("copy"); }
    ov.remove(); toast("Link gekopieerd: plak hem in een bericht aan " + e.name, 3500);
  };
  const phone = navigator.share && matchMedia("(pointer: coarse)").matches;
  const ov = overlay("Link voor " + e.name,
    el("p", { class: "hint", style: "margin-top:0" }, "Stuur deze link naar " + e.name + ". Na één keer openen en inloggen staat het huiswerk in de app."),
    el("div", { class: "field" }, input),
    el("div", { class: "row", style: "margin-top:12px" },
      el("button", { class: "primary", onclick: copy }, "📋 Kopiëren"),
      phone ? el("button", { onclick: async () => { try { await navigator.share({ text }); ov.remove(); } catch (err) {} } }, "📤 Delen") : null,
      el("button", { onclick: () => ov.remove() }, "Sluiten")));
}

function studentForm(e) {
  const name = el("input", { value: e ? e.name : "", placeholder: "Voornaam" });
  const lng = el("select", { "data-notr": "" }, Object.entries(LANGS).map(([k, v]) => el("option", { value: k }, v)));
  lng.value = e ? e.lang || "nl" : lang();   // a new student: your own language
  // the instrument: the student sees this homework under that instrument (and under "Alles") in their app
  const ins = el("select", null, Object.entries(INSTRUMENTS).map(([k, v]) => el("option", { value: k }, v.name)));
  ins.value = (e && e.instrument) || (myInstruments().includes("drums") ? "drums" : myInstruments()[0]);
  // the rate (only for you): price per lesson, length, opening balance from before
  const pv = (e && e.money) || {};
  const price = el("input", { inputmode: "decimal", value: pv.price ?? "", placeholder: "bv. 35" });
  const dur = durationSelect(pv.duration || 60);
  const opening = el("input", { inputmode: "decimal", value: pv.opening ?? "", placeholder: "0" });
  // the student sees only what is left or still to pay (not the lessons or payments); off unless you turn it on
  const showBal = el("input", { type: "checkbox" }); showBal.checked = !!(e && e.showBalance);
  // points that stay at the top of the student's homework every week (like the old page's "Altijd op letten")
  const always = el("textarea", { rows: 3, class: "prose", placeholder: "Eén per regel, bv. Rechte rug\nPolsen los" });
  always.value = ((e && e.always) || []).join("\n");
  let sid = e && e.id;   // a new student is made once, also when something after it fails and you press again
  const save = async () => {
    const n = name.value.trim();
    if (!n) return toast("Vul een naam in");
    try {
      if (!sid) sid = await addStudent(n, lng.value, ins.value);
      await updateStudent(sid, { name: n, lang: lng.value, instrument: ins.value, always: lines(always.value), showBalance: showBal.checked });
      if (!e || e.money) await saveRate(e || { id: sid }, { price: price.value.trim() === "" ? null : num(price.value), duration: +dur.value, opening: num(opening.value) })
        .catch(err => toast("Tarief niet bewaard: publiceer de nieuwe database-regels (" + (err.code || err.message) + ")", 6000));
      ov.remove(); refresh();
      if (!e) copyLink({ id: sid, name: n, lang: lng.value });   // without the link they can't get in: that's the next step
    } catch (err) { toast("Opslaan mislukt: " + (err.code || err.message)); }
  };
  const del = async () => {
    if (!(await ask(e.name + " en al het huiswerk en de vinkjes verwijderen? Dit kan je niet ongedaan maken.", { yes: "Verwijderen", danger: true }))) return;
    try { await deleteMoney(e).catch(() => {}); await deleteStudent(e); ov.remove(); location.hash = "#/leraar"; refresh(); }
    catch (err) { toast("Verwijderen mislukt: " + (err.code || err.message)); }
  };
  const ov = overlay(e ? "Leerling: " + e.name : "Nieuwe leerling",
    field("Naam", name), field("Instrument", ins, "Het huiswerk staat bij dat instrument in de app van je leerling."),
    field("Taal van de app", lng, "Alleen als voorstel; de leerling kan het zelf wijzigen."),
    fold("Tarief · alleen voor jou", "Prijs, duur, startsaldo", e && (num(pv.price) || num(pv.opening) || showBal.checked),
      el("div", { class: "grid2" }, field("Prijs per les (€)", price), field("Duur", dur)),
      field("Startsaldo (€)", opening, "Van vroeger: + = tegoed (vooraf betaald), − = moet nog betalen."),
      el("label", { class: "check" }, showBal, el("span", null, "Leerling ziet het saldo in de app")),
      el("p", { class: "hint", style: "margin:2px 0 10px" }, "Alleen het tegoed of wat nog te betalen is, geen lessen of betalingen.")),
    fold("📌 Altijd op letten", "Staat elke week bovenaan het huiswerk van je leerling.", always.value, el("div", { class: "field" }, always)),
    e ? el("button", { class: "ghost small", style: "margin-top:12px;color:var(--danger)", onclick: del }, "🗑 Verwijderen") : null,
    el("div", { class: "sheet-foot" }, el("button", { class: "primary", onclick: save }, e ? "Opslaan" : "Toevoegen en link sturen")));
  always.setAttribute("aria-label", "Altijd op letten");
  closeButton(ov, "x", "Sluiten");
  name.focus();
}

// <details> that stay open or shut when the screen is drawn again (refresh after saving, new messages)
const openFolds = new Set();
// ---- bookkeeping (core/ledger.js): only for you ----
function durationSelect(value) {
  const opts = DURATIONS.includes(+value) ? DURATIONS : DURATIONS.concat(+value).sort((a, b) => a - b);
  const sel = el("select", null, opts.map(m => el("option", { value: m }, m + " min")));
  sel.value = String(value || 60);
  return sel;
}
const balanceChip = e => {
  if (!e.money) return null;
  const b = balance(e);
  return Math.abs(b) < 0.005 ? el("span", { class: "chip" }, "Saldo €0")
    : b > 0 ? el("span", { class: "chip ok" }, "Tegoed " + eur(b)) : el("span", { class: "chip owe" }, "Te betalen " + eur(-b));
};
// a lesson and/or a payment. mode "hw": one checkbox for the whole block (in the homework form);
// mode "entry": the checkbox says whether there was a lesson, the payment always shows
function lessonFields(e, entry, lessonOn, mode) {
  const pv = e.money || {};
  const had = entry ? num(entry.price) > 0 || !!entry.duration : lessonOn;
  const on = el("input", { type: "checkbox" }); on.checked = mode === "hw" ? lessonOn : had;
  const dur = durationSelect((entry && entry.duration) || pv.duration || 60);
  const price = el("input", { inputmode: "decimal", value: entry && num(entry.price) ? entry.price : (pv.price ?? ""), placeholder: "€" });
  const paid = el("input", { inputmode: "decimal", value: entry && num(entry.paid) ? entry.paid : "", placeholder: "0" });
  const method = el("select", null, METHODS.map(m => el("option", { value: m }, m)));
  method.value = (entry && entry.method) || "Cash";
  const before = balance(e) + (entry ? num(entry.price) - num(entry.paid) : 0);
  const hint = el("p", { class: "hint", style: "margin:6px 0 0" });
  const summary = el("span");   // "60 min · €30 · nog niet betaald", for the folded section in the homework form
  const lessonRow = el("div", { class: "grid2" }, field("Duur", dur), field("Lesprijs (€)", price));
  const full = el("button", { type: "button", class: "small ghost", onclick: () => { paid.value = price.value; sync(); } }, "= lesprijs");
  const payRow = el("div", { class: "grid2" }, field("Betaald (€)", el("div", null, paid, full)), field("Hoe", method));
  const inner = el("div", null, mode === "hw" ? lessonRow : null, payRow, hint);
  const sync = () => {
    if (mode === "hw") inner.style.display = on.checked ? "" : "none"; else lessonRow.style.display = on.checked ? "" : "none";
    summary.textContent = "";
    if (!on.checked) summary.append("Niet loggen");
    else put(summary, el("span", null, dur.value + " min"), num(price.value) ? el("span", { "data-notr": "" }, " · " + eur(num(price.value))) : null, " · ",
      num(paid.value) ? [el("span", null, "betaald"), el("span", { "data-notr": "" }, " " + eur(num(paid.value)))] : el("span", null, "nog niet betaald"));
    hint.textContent = "Saldo nu " + balanceText(before) + " → daarna " + balanceText(before + num(paid.value) - (mode === "entry" && !on.checked ? 0 : num(price.value)));
  };
  [on, price, paid].forEach(x => x.addEventListener("input", sync)); [on, dur].forEach(x => x.addEventListener("change", sync));
  sync();
  const box = el("div", { class: "money-box" },
    el("label", { class: "check" }, on, mode === "hw" ? " Les loggen in de boekhouding" : " Er was een les"),
    mode === "entry" ? lessonRow : null, inner);
  return { box, on, summary, values: () => {
    const lesson = mode === "hw" || on.checked;
    return { duration: lesson ? +dur.value : null, price: lesson ? num(price.value) : 0, paid: num(paid.value), method: num(paid.value) ? method.value : null };
  } };
}
// "+ Les" / "+ Betaling" or editing a line
function entryForm(e, existing, kind) {
  const isLesson = existing ? num(existing.price) > 0 || !!existing.duration : kind === "les";
  const date = el("input", { type: "date", value: existing ? existing.date : todayKey });
  const f = lessonFields(e, existing, isLesson, "entry");
  const note = el("input", { value: existing ? existing.note || "" : "", placeholder: isLesson ? "bv. inhaalles" : "bv. 4 lessen vooraf" });
  const save = async () => {
    const v = f.values();
    if (!v.price && !v.paid) return toast("Vul een lesprijs of een betaald bedrag in");
    const data = Object.assign(v, { date: date.value || todayKey, note: note.value.trim() });
    if (existing && existing.hw) data.hw = existing.hw;
    try { await saveEntry(e, existing && existing.id, data); ov.remove(); toast("Opgeslagen ✓"); refresh(); }
    catch (err) { toast("Opslaan mislukt: " + (err.code || err.message)); }
  };
  const del = async () => {
    if (!(await ask("Deze regel van " + dateLabel(existing.date) + " verwijderen?", { yes: "Verwijderen", danger: true }))) return;
    try { await deleteEntry(e, existing.id); ov.remove(); refresh(); } catch (err) { toast("Verwijderen mislukt: " + (err.code || err.message)); }
  };
  const ov = overlay((existing ? "Wijzigen" : kind === "betaling" ? "Betaling" : "Les") + " · " + e.name,
    field("Datum", date), f.box, field("Notitie", note),
    el("div", { class: "row" }, el("button", { class: "primary", onclick: save }, existing ? "Opslaan" : "Toevoegen"),
      el("button", { onclick: () => ov.remove() }, "Annuleren"),
      existing ? el("button", { class: "ghost", style: "margin-inline-start:auto;color:#b3261e", onclick: del }, "🗑 Verwijderen") : null));
}
// a student's lessons and payments with the balance after each line (newest first, 6 unless you ask for all)
const showAll = new Set();
function ledgerSection(e) {
  if (!e.money) return null;   // no bookkeeping data (yet): nothing to show
  let run = num(e.money.opening);
  const after = new Map();
  e.ledger.slice().reverse().forEach(x => { run += num(x.paid) - num(x.price); after.set(x.id, run); });
  const shown = showAll.has(e.id) ? e.ledger : e.ledger.slice(0, 6);
  const rate = e.money.price ? eur(num(e.money.price)) + " / " + (e.money.duration || 60) + " min" : "nog geen tarief";
  return foldable(el("details", { class: "card ledger-card" },
    el("summary", { class: "row", style: "margin:0;justify-content:space-between" },
      el("span", null, el("b", null, "Lessen & betalingen"), el("span", { class: "hint" }, " · " + rate)), balanceChip(e)),
    el("div", { class: "row" }, el("button", { class: "small", onclick: () => entryForm(e, null, "les") }, "+ Les"),
      el("button", { class: "small", onclick: () => entryForm(e, null, "betaling") }, "+ Betaling")),
    shown.length ? el("div", { class: "ledger" }, shown.map(x => {
      // one span per part, so each translates on its own ("Les 60 min €35", "betaald €140"); the method as typed
      const parts = [];
      if (num(x.price)) parts.push(el("span", null, "Les" + (x.duration ? " " + x.duration + " min" : "") + " " + eur(num(x.price))));
      if (num(x.paid)) parts.push([el("span", null, "betaald " + eur(num(x.paid))), x.method ? el("span", { "data-notr": "" }, " (" + x.method.toLowerCase() + ")") : null]);
      return el("a", { class: "ledger-row", href: "#", onclick: ev => { ev.preventDefault(); entryForm(e, x); } },
        el("span", { class: "grow" }, el("b", null, dateLabel(x.date)), " · ", parts.length ? parts.flatMap((p, k) => k ? [" · ", p] : [p]).flat() : "—", x.note ? el("span", { class: "hint", "data-notr": "" }, " · " + x.note) : null),
        el("span", { class: after.get(x.id) < -0.005 ? "owe-txt" : "hint" }, balanceText(after.get(x.id))));
    })) : el("p", { class: "hint" }, "Nog niets gelogd." + (num(e.money.opening) ? " Startsaldo: " + balanceText(num(e.money.opening)) + "." : "")),
    e.ledger.length > 6 ? el("button", { class: "small ghost", onclick: () => { if (showAll.has(e.id)) showAll.delete(e.id); else showAll.add(e.id); route(); } },
      showAll.has(e.id) ? "Minder tonen" : "Alles tonen (" + e.ledger.length + ")") : null), "ledger~" + e.id, false);
}
// all students: still owed, credit, received this month / this school year, CSV
function overviewCard() {
  if (!students.some(e => e.money && (e.ledger.length || num(e.money.opening) || e.money.price))) return null;
  const t = totals(students);
  const stat = (label, value, sub, red) => el("div", { class: "stat" }, el("span", { class: "hint", style: "margin:0" }, label),
    el("b", { style: red ? "color:#b3261e" : null }, value), sub ? el("span", { class: "hint", style: "margin:0" }, sub) : null);
  const download = () => { const a = el("a", { href: URL.createObjectURL(new Blob([csv(students)], { type: "text/csv" })), download: "boekhouding-" + todayKey + ".csv" }); document.body.append(a); a.click(); a.remove(); };
  return el("details", { class: "card money-card" },
    el("summary", null, el("b", null, "Boekhouding"), " · ", t.owed > 0.005 ? el("span", { class: "owe-txt" }, "te innen " + eur(t.owed)) : "niets te innen"),
    el("div", { class: "stats" },
      stat("Te innen", eur(t.owed), t.nOwe ? t.nOwe + (t.nOwe === 1 ? " leerling" : " leerlingen") : "niemand", t.owed > 0.005),
      stat("Tegoed (vooraf betaald)", eur(t.credit)),
      stat("Ontvangen deze maand", eur(t.paidMonth), t.lessonsMonth + (t.lessonsMonth === 1 ? " les" : " lessen")),
      stat("Ontvangen dit schooljaar", eur(t.paidYear))),
    el("div", { class: "row" }, el("button", { class: "small", onclick: download }, "⬇︎ CSV")));
}

// ---- the homework and exercise forms: short at first, the rest folded; the main button stays in view ----
// A folded part of a form: title, one line that says what is in it, and the fields. open: it has something in it already.
const fold = (title, sub, open, ...content) => put(el("details", { class: "hw-fold", open: !!open },
  el("summary", null, el("span", { class: "grow" }, el("b", null, title), el("span", { class: "hint" }, sub)), icon("down", 20))), content);
// ✕ (or ‹ for a window on top of another) in the corner instead of a Cancel button; asks before throwing changes away
const closeButton = (ov, ic, label) => {
  const b = el("button", { type: "button", class: "sheet-info sheet-close-x" + (ic === "left" ? " at-left" : ""), "aria-label": label, title: label, onclick: () => ov.dismiss() }, icon(ic, 22));
  b.addEventListener("click", e => e.stopPropagation());   // closing isn't a change
  ov.firstElementChild.prepend(b);
};

// ---- one exercise: a module item or a free exercise, plus goal, focus points and tempos ----
const lines = v => String(v || "").split("\n").map(x => x.trim()).filter(Boolean);
const numbers = v => [...new Set(String(v || "").split(/[^\d]+/).map(Number).filter(n => n > 0))].sort((a, b) => a - b);
// e: the student (files are stored in their entry)
// the type a new exercise starts with: the one you added last (adding several of the same kind in a row)
let lastType = null;
// ex: the exercise to change, or (fresh) one to start from: taken from earlier homework or the library
function exerciseForm(ex, onDone, e, fresh) {
  const choose = el("select");
  choose.append(el("option", { value: "oefening" }, "📝 Vrije oefening (tekst, PDF, video)"));
  // only the student's instrument (a drum student: grooves, rudiments, …); all of them when none is set
  const only = e && e.instrument && INSTRUMENTS[e.instrument] ? [e.instrument] : Object.keys(INSTRUMENTS);
  only.forEach(k => {
    const ins = INSTRUMENTS[k], ms = MODULES.filter(m => instrumentsOf(m).includes(k));
    if (!ms.length) return;
    const opts = ms.map(m => el("option", { value: m.kind + "|" + k }, m.addLabel));
    if (only.length === 1) choose.append(...opts); else choose.append(put(el("optgroup", { label: ins.name }), opts));
  });
  const ins0 = ex && moduleOf(ex.kind) ? (ex.instrument || instrumentsOf(moduleOf(ex.kind))[0]) : null;
  choose.value = ex ? (moduleOf(ex.kind) ? moduleOf(ex.kind).kind + "|" + ins0 : "oefening") : lastType || "oefening";
  if (!choose.value) choose.selectedIndex = 0;
  const body = el("div");
  const goal = el("input", { value: (ex && ex.goal) || "", placeholder: "bv. Vlot spelen op 100 bpm" });
  const focus = el("textarea", { rows: 3, class: "prose", placeholder: "bv. Hi-hat zacht houden. Begin een regel met - voor een opsomming." });
  focus.value = ((ex && ex.focus) || []).join("\n");
  const tempos = el("input", { value: ((ex && ex.tempos) || []).join(" "), inputmode: "numeric", placeholder: "bv. 70 85 100 (leeg = standaard)" });
  const video = el("input", { value: (ex && ex.video) || "", type: "url", placeholder: "YouTube-link (optioneel)" });
  const goalField = field("Doel", goal);
  const typeSlot = el("div"), shareSlot = el("div"), moreSub = el("span");   // in "Meer opties", depending on the kind
  let read = null, form = null, files = [];
  const build = () => {
    body.textContent = ""; typeSlot.textContent = ""; shareSlot.textContent = "";
    const [kind, insKey] = choose.value.split("|");
    const m = moduleOf(kind);
    form = null;
    const same = ex && (moduleOf(ex.kind) || {}).kind === (m || {}).kind;
    if (m) {
      const preview = el("div", { class: "fb-wrap", style: "margin:4px 0 12px" });
      const f = form = m.form(same ? ex : {}, preview);
      put(body, f.content, goalField);
      moreSub.textContent = "Let op, tempo's, video";
      if (changing && libraryVisible()) shareSlot.append(el("button", { class: "small", onclick: () => { const item = collect(); if (item) shareExercise(item); } }, "📤 Delen in de bibliotheek"));
      read = () => {
        const d = f.read();
        if (!d) { toast(m.emptyMessage); return null; }
        const item = Object.assign({ kind: m.kind }, d);
        if (m.instruments) item.instrument = insKey;
        item.title = drillTitle(item);
        return item;
      };
    } else {
      const title = el("input", { value: same ? ex.title || "" : "", placeholder: "bv. Fill uit les 3" });
      const type = el("input", { value: same ? ex.type || "" : "", placeholder: "bv. Fill, Liedje, Techniek" });
      const text = el("textarea", { rows: 4, class: "short", spellcheck: "false", placeholder: "Uitleg, tab of noten (optioneel)" });
      text.value = same ? ex.text || "" : "";
      // a PDF or a photo of the sheet: uploaded to the student's entry right away (photos made smaller)
      files = same ? (ex.files || []).slice() : [];
      const list = el("div", { class: "filelist" });
      const drawFiles = () => { list.textContent = ""; files.forEach((f, k) => list.append(el("div", { class: "row", style: "margin:4px 0" },
        el("span", { class: "grow", "data-notr": "" }, "📄 " + f.name), el("button", { type: "button", class: "small", onclick: () => { files.splice(k, 1); drawFiles(); } }, "Weg")))); };
      drawFiles();
      const pick = el("input", { type: "file", accept: "application/pdf,image/*", multiple: "" });
      pick.addEventListener("change", async () => {
        for (const f of pick.files) {
          const status = el("p", { class: "hint" }, f.name + " uploaden…"); list.append(status);
          try {
            const blob = f.type.startsWith("image/") ? await shrinkImage(f) : f;
            if (blob.size > 15e6) throw new Error("groter dan 15 MB");
            files.push(await putHwFile(e.id, f.name, f.type.startsWith("image/") ? "image/jpeg" : f.type || "application/pdf", await readB64(blob)));
          } catch (err) { toast("Uploaden mislukt: " + (err.code || err.message), 5000); }
          status.remove(); drawFiles();
        }
        pick.value = "";
      });
      typeSlot.append(field("Label", type));
      moreSub.textContent = "Let op, tempo's, video, label";
      put(body, field("Titel", title), goalField, field("Uitleg", text), field("PDF of foto", el("div", null, list, pick)));
      read = () => {
        if (!title.value.trim()) { toast("Geef de oefening een titel"); return null; }
        const item = { kind: "oefening", title: title.value.trim() };
        if (type.value.trim()) item.type = type.value.trim();
        if (text.value.trim()) item.text = text.value;
        if (files.length) item.files = files;
        return item;
      };
    }
  };
  const changing = ex && !fresh;
  // riffs that play along: with drum exercises (also a free one, if you drum); the owner with every exercise for now
  const mayRiff = () => { const [k, ins] = choose.value.split("|"); return jamOn() || (moduleOf(k) ? ins === "drums" : myInstruments().includes("drums")); };
  const riffs = ((ex && ex.riffs) || []).slice();
  const stageOf = item => { try { return riffStage(item); } catch (err) { console.warn("riff:", err); return null; } };
  const ownTempos = () => numbers(tempos.value).length > 0;
  // tempo: a groove's own, which the riff editor can change too (not when you filled in the steps yourself)
  const stage = () => { const item = read(); if (!item) return undefined; const tl = numbers(tempos.value); if (tl.length) item.tempos = tl; const st = stageOf(item);
    return st && Object.assign(st, { tempo: form && form.setBpm && !tl.length ? { bpm: form.bpm(), set: form.setBpm } : null }); };
  const temposHint = el("p", { class: "hint own-tempos" }, "Je vulde zelf tempo's in bij Meer opties: die krijgt je leerling.");
  const drawOwn = () => { body.classList.toggle("has-tempos", ownTempos()); const g = body.querySelector(".groove-tempo"); if (g) g.append(temposHint); };
  tempos.addEventListener("input", drawOwn); choose.addEventListener("change", () => setTimeout(drawOwn)); setTimeout(drawOwn);
  const riffBox = e ? el("div", { class: "hw-riffs" }, el("p", { class: "label" }, "Riff · optioneel"), riffRows(riffs, stage, {
    more: (students || []).flatMap(s => s.homework || []).flatMap(h => h.exercises || []).flatMap(x => x.riffs || []),
    save: async (data, r) => (await putHwFile(e.id, r.name, "audio/x-practime-riff", data)).id },
    // a free exercise only gets a tempo ladder, and so something to play the riff with, when it has tempos
    r => { riffed = true; if (r && !moduleOf(choose.value.split("|")[0]) && !numbers(tempos.value).length) tempos.value = String(r.shown || 80); drawFit(); })) : null;
  // exercises in seconds (ear training, notes on the neck) and the timing check: nothing plays along there
  // a groove of several bars: how the (first) riff lies over it
  const fit = riffFit(() => { const d = form && choose.value.startsWith("groove|") && form.read(); return d && d.groove ? (bars => ({ apart: !!d.apart && bars.length === 1, bars }))(groupsOf(barsOf(d.groove), d.apart)[0]) : null; });
  // a riff that doesn't come out with the bars (all of them, or one of the groups): your student can't switch it on then, unless you say so
  const anyway = el("input", { type: "checkbox", checked: !!(ex && ex.riffAnyway) });
  const anyRow = el("div", { hidden: true }, el("label", { class: "check riff-show" }, anyway, el("span", null, "Mag toch samen spelen")),
    el("p", { class: "hint" }, "Een riff komt niet gelijk uit met de maten. Zonder vinkje kan je leerling hem dan niet aanzetten."));
  const uneven = () => { const d = form && choose.value.startsWith("groove|") && form.read(); if (!d || !d.groove) return false;
    const n = barsOf(d.groove), sizes = [n].concat(d.apart ? groupsOf(n, d.apart).map(g => g.length) : []);
    return riffs.some(r => sizes.some(k => !comesOut({ bars: Array(k) }, r.bars))); };
  if (riffBox) riffBox.append(fit.box, anyRow);
  const drawFit = () => { fit.draw(riffBox && riffs[0]); anyRow.hidden = !uneven(); };
  body.addEventListener("groove-bars", () => setTimeout(drawFit));
  const riffKind = () => { const m = moduleOf(choose.value.split("|")[0]); if (riffBox) riffBox.hidden = (!mayRiff() || (!!m && (m.unit === "s" || m.kind === "timing"))) && !riffs.length; };
  choose.addEventListener("change", riffKind); riffKind();
  choose.addEventListener("change", () => setTimeout(drawFit)); setTimeout(drawFit);
  let riffed = false;
  const collect = () => {
    const item = read();
    if (!item) return null;
    if (goal.value.trim()) item.goal = goal.value.trim();
    const fl = noteLines(focus.value); if (fl.length) item.focus = fl;
    const tl = numbers(tempos.value); if (tl.length) item.tempos = tl;
    if (video.value.trim()) item.video = video.value.trim();
    if (riffs.length) {
      // a riff in 4/4 with an exercise you changed to 3/4 can't play along
      const st = stageOf(item), ok = st ? riffs.filter(r => riffFits(r, st.meter)) : [];
      if (ok.length < riffs.length) toast("Een riff die niet in deze maat past, gaat niet mee.", 5000);
      if (ok.length) item.riffs = ok;
      if (ok.length && anyway.checked && uneven()) item.riffAnyway = true;
    }
    return item;
  };
  choose.addEventListener("change", build);
  build();
  const save = again => {
    const item = collect();
    if (!item) return;
    lastType = choose.value;
    ov.remove();
    onDone(item);
    if (again === true) exerciseForm(null, onDone, e);   // "＋ Nog een": the next exercise right away
  };
  const filled = focus.value || tempos.value || video.value || (ex && !moduleOf(ex.kind) && ex.type);
  const ov = overlay(changing ? "Oefening bewerken" : "Oefening toevoegen", field("Soort oefening", choose), body, riffBox,
    fold("Meer opties", moreSub, filled,
      field("Let op", focus), field("Tempo's", tempos, "De stappen van de tempo-trap. Leeg: de standaard van deze oefening."),
      field("Video", video), typeSlot, shareSlot),
    el("div", { class: "sheet-foot" },
      el("button", { class: "primary", onclick: () => save() }, changing ? "Klaar" : "Toevoegen"),
      changing ? null : el("button", { onclick: () => save(true) }, "＋ Nog een")));
  ov.canClose = () => !(ov.isDirty() || riffed) || askDiscard();
  if (riffBox) { const gone = ov.remove.bind(ov); ov.remove = () => { stopMetronome(); gone(); }; }
  closeButton(ov, "left", "Terug");
}

// ---- what you gave before, to all your students: to give again ----
// Each exercise once (the same groove, scale or free exercise given to several students or several times), newest first.
function givenBefore() {
  const by = new Map();
  for (const s of students || []) for (const h of s.homework || []) (h.exercises || []).forEach(x => {
    const { goal, focus, tempos, verdict, carried, video, files, riffs, riffAnyway, ...core } = x;
    const key = moduleOf(x.kind) ? JSON.stringify(Object.keys(core).sort().map(k => [k, core[k]])) : "free|" + (x.title || "") + "|" + (x.text || "");
    const at = h.date || h.id || "", was = by.get(key);
    if (!was) by.set(key, { x, at, who: s.name, n: 1 });
    else { was.n++; if (at > was.at) Object.assign(was, { x, at, who: s.name }); }
  });
  return [...by.values()].sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
}
// a free exercise's PDF or photo lives with the student it was given to: a copy goes along to this student
async function copyFiles(x, e) {
  const out = [];
  for (const f of x.files || []) {
    const [kind, sid] = String(f.id).split("~");
    if (kind !== "hw" || sid === e.id) { out.push(f); continue; }
    const d = await hwFile(f.id);
    if (d) out.push(await putHwFile(e.id, d.name || f.name, d.mime || f.mime, d.data));
  }
  return out;
}
// the recorded riffs with an exercise: the student needs them in their own entry (yours, or another student's, they can't read)
async function copyRiffs(x, e) {
  if (!(x.riffs || []).some(r => r.fid && !r.fid.startsWith("hw~" + e.id + "~"))) return x;
  const riffs = [];
  for (const r of x.riffs) {
    if (!r.fid || r.fid.startsWith("hw~" + e.id + "~")) { riffs.push(r); continue; }
    const d = await store.getFile(r.fid);
    if (d) riffs.push(Object.assign({}, r, { fid: (await putHwFile(e.id, r.name, d.mime, d.data)).id }));
  }
  return Object.assign({}, x, { riffs });
}
function pickGiven(e, onPick) {
  const all = givenBefore().filter(({ x }) => { const m = moduleOf(x.kind); return !m || !e.instrument || !m.instruments || instrumentsOf(m).includes(e.instrument) && (!x.instrument || x.instrument === e.instrument); });
  const q = el("input", { type: "search", placeholder: "Zoeken", class: "pick-q" });
  const list = el("div", { class: "hw-exlist pick-list" });
  const take = async g => {
    const { verdict, carried, ...x } = g.x;
    if ((x.files || []).some(f => !String(f.id).startsWith("hw~" + e.id + "~") && String(f.id).startsWith("hw~"))) {
      list.textContent = ""; list.append(el("p", { class: "hint" }, "PDF of foto kopiëren…"));
      try { x.files = await copyFiles(x, e); } catch (err) { toast("Kopiëren mislukt: " + (err.code || err.message), 5000); return draw(); }
    }
    ov.remove();
    onPick(x);
  };
  const draw = () => {
    const words = q.value.trim().toLowerCase();
    const hits = all.filter(({ x }) => !words || ((x.title || "") + " " + (x.type || "") + " " + (x.goal || "")).toLowerCase().includes(words)).slice(0, 100);
    list.textContent = "";
    if (!hits.length) list.append(el("p", { class: "empty" }, all.length ? "Niets gevonden." : "Je gaf nog geen huiswerk."));
    hits.forEach((g, i) => {
      const m = moduleOf(g.x.kind), gq = g.x.kind === "groove" && typeof g.x.groove === "string" && grooveQuery(g.x.groove);
      list.append(pickRow(() => take(g),
        el("div", { class: "kicker" }, m ? m.icon + " " + m.kicker(g.x) : "📝 " + (g.x.type || "Oefening")),
        el("div", { class: "t", "data-notr": "" }, g.x.title),
        el("div", { class: "p" }, el("span", { "data-notr": "" }, g.who), " · " + dateLabel(g.at) + (g.n > 1 ? " · " + g.n + "×" : "")),
        gq ? grooveCardPreview(gq, "given-" + i) : null));
    });
  };
  const ov = overlay("Eerder gegeven", q, list, el("div", { class: "row", style: "margin-top:12px" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
  q.oninput = draw;
  draw();
  q.focus();
}

// ---- from the library ("📝 Geef als huiswerk" on an item, or on something you gave before): pick a student ----
async function ensureStudents() { if (!students) await refresh(); return students || []; }
async function giveAsHomework(x) {
  const list = await ensureStudents();
  if (!list.length) return toast("Voeg eerst een leerling toe (👩‍🏫 → + Leerling)", 4000);
  const go = async e => {
    ov.remove();
    const { verdict, carried, ...ex } = x;
    if ((ex.files || []).some(f => String(f.id).startsWith("hw~") && !String(f.id).startsWith("hw~" + e.id + "~"))) {
      toast("PDF of foto kopiëren…");
      try { ex.files = await copyFiles(ex, e); } catch (err) { return toast("Kopiëren mislukt: " + (err.code || err.message), 5000); }
    }
    homeworkForm(e, null, [ex]);
  };
  const ov = overlay("Geef als huiswerk aan…",
    el("div", { class: "hw-exlist pick-list" }, list.map(e => el("button", { type: "button", class: "rrow pick-row", onclick: () => go(e) },
      el("span", { class: "grow" }, el("div", { class: "t", "data-notr": "" }, e.name),
        e.instrument && INSTRUMENTS[e.instrument] ? el("div", { class: "p" }, INSTRUMENTS[e.instrument].name) : null)))),
    el("p", { class: "hint" }, "Je krijgt nieuw huiswerk met deze oefening erin; voeg er gerust nog wat aan toe."),
    el("div", { class: "row" }, el("button", { onclick: () => ov.remove() }, "Annuleren")));
}
// ---- 🖨 a homework on paper (or as PDF from the print dialog): notes, routine, each exercise with its goal, what to
// watch, the tempo steps and the notation (grooves, drawn by Drumsheet). Only this sheet is printed (app.css @media print).
// Drumsheet's preview draws only the first 2 bars, and a second staff line narrower than the first: on paper every
// staff line is asked for on its own (1 bar of 4/x, 2 of a shorter meter), so all of them come out the same size.
// Returns [{ svg, width }] per line; width in % of the page (a short meter's last odd bar takes half a line).
async function printLines(q) {
  if (!q) return [];
  const total = +grooveParam(q, "Measures") || 1, perLine = /^4\//.test(grooveParam(q, "TimeSig") || "4/4") ? 1 : 2;
  const groups = [];
  for (let k = 1; k <= total; k += perLine) groups.push(Array.from({ length: Math.min(perLine, total - k + 1) }, (_, j) => k + j));
  return Promise.all(groups.map(ks => {
    const part = total === ks.length ? q : pickMeasures("?" + q, ks).slice(1);
    const svg = Promise.race([previewOf(part), new Promise(r => setTimeout(() => r(""), 9000))]).catch(() => "");
    return svg.then(svg => ({ svg, width: Math.round(100 * ks.length / perLine) }));
  }));
}
async function printHomework(e, hw) {
  toast("Afdruk klaarmaken…");
  const sheet = el("div", { id: "print-sheet" });
  const pics = await Promise.all(hw.exercises.map(x => x.kind === "groove" && typeof x.groove === "string" ? printLines(grooveQuery(x.groove)) : []));
  const rl = routineLine(hw);
  put(sheet,
    el("div", { class: "ps-head" }, el("div", null, el("div", { class: "ps-kicker" }, "Huiswerk · ", el("span", { "data-notr": "" }, e.name)),
      el("h1", { "data-notr": "" }, hw.title)), el("div", { class: "ps-date" }, dateLabel(hw.date || hw.id))),
    (hw.notes || []).length ? noteBlock(hw.notes) : null,
    rl ? el("p", { class: "ps-routine" }, el("b", null, "Routine · " + rl.min + " min: "), el("span", { "data-notr": "" }, rl.text)) : null,
    hw.exercises.map((x, i) => {
      const m = moduleOf(x.kind), box = el("div", { class: "ps-ex" },
        el("div", { class: "ps-kicker" }, (i + 1) + ". " + (m ? m.kicker(x) : (x.type || "Oefening"))),
        el("h2", { "data-notr": "" }, x.title),
        x.goal ? el("p", null, "🎯 ", el("span", { "data-notr": "" }, x.goal)) : null,
        (x.focus || []).length ? noteBlock(x.focus) : null,
        (x.tempos || []).length ? el("p", null, "Tempo's: ", el("span", { "data-notr": "" }, x.tempos.join(" · ") + " bpm")) : null);
      if (pics[i].some(l => l.svg)) box.append(el("div", { class: "ps-notation" }, pics[i].map(l => {
        const line = el("div", { class: "ps-line", style: "width:" + l.width + "%" });
        line.innerHTML = l.svg;
        return line;
      })));
      if (x.text) box.append(el("pre", { class: "ps-text", "data-notr": "" }, x.text));
      if ((x.files || []).length) box.append(el("p", { class: "hint" }, "In de app: ", el("span", { "data-notr": "" }, x.files.map(f => f.name).join(", "))));
      if (x.video) box.append(el("p", { class: "hint", "data-notr": "" }, "▶ " + x.video));
      return box;
    }),
    el("p", { class: "ps-foot" }, "Practime · practime.app"));
  document.getElementById("print-sheet")?.remove();
  document.body.append(sheet);
  document.documentElement.classList.add("printing");
  const done = () => { document.documentElement.classList.remove("printing"); sheet.remove(); removeEventListener("afterprint", done); };
  addEventListener("afterprint", done);
  setTimeout(() => window.print(), 300);
}

// ---- lesson sets: homework to give again and again ("Beginners les 3"), kept in your own meta as lessonSets ----
// {id, title, notes, exercises, routine}; a free exercise's PDF points to the student it was first given to and is
// copied to whoever gets the set (copyFiles)
const setsOf = () => (meta && meta.lessonSets) || [];
async function saveSets(list) { meta.lessonSets = list; await store.saveMeta({ lessonSets: list }); }
function saveSetForm(set) {
  const name = el("input", { value: set.title || "", maxlength: 60, placeholder: "bv. Beginners · les 3" });
  const save = async () => {
    const t = name.value.trim();
    if (t.length < 2) return toast("Geef de lesset een naam");
    const old = setsOf().find(x => x.title.toLowerCase() === t.toLowerCase());
    if (old && !(await ask("Er is al een lesset ‘" + old.title + "’. Vervangen?", { yes: "Vervangen", danger: true }))) return;
    const rec = { id: old ? old.id : rid(), title: t, notes: set.notes || [], exercises: set.exercises, updated: Date.now() };
    if (set.routine) rec.routine = set.routine;
    try { await saveSets(setsOf().filter(x => x !== old).concat([rec])); ov.remove(); toast("Lesset bewaard ✓"); }
    catch (err) { toast("Bewaren mislukt: " + (err.code || err.message)); }
  };
  const ov = overlay("Bewaar als lesset",
    el("p", { class: "hint", style: "margin-top:0" }, "Met de oefeningen, opmerkingen en routine. Geef ze later in één keer via 📦 Uit een lesset, of vanuit je bibliotheek."),
    field("Naam", name), el("div", { class: "row" }, el("button", { class: "primary", onclick: save }, "Bewaren"), el("button", { onclick: () => ov.remove() }, "Annuleren")));
  name.focus();
}
const setRow = (st, onpick) => pickRow(onpick, el("div", { class: "kicker" }, "📦 Lesset · " + (st.exercises || []).length + " oefeningen"),
  el("div", { class: "t", "data-notr": "" }, st.title), el("div", { class: "p", "data-notr": "" }, (st.exercises || []).map(x => x.title).join(" · ")));
function pickSet(onPick) {
  const ov = overlay("Uit een lesset",
    el("div", { class: "hw-exlist pick-list" }, setsOf().slice().sort((a, b) => a.title.localeCompare(b.title)).map(st => setRow(st, () => { ov.remove(); onPick(st); }))),
    el("div", { class: "row" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
}
// "Mijn bibliotheek": give a set to a student (new homework opens with it), or delete it
async function giveSet(st) {
  const list = await ensureStudents();
  if (!list.length) return toast("Voeg eerst een leerling toe (👩‍🏫 → + Leerling)", 4000);
  const ov = overlay("Geef als huiswerk aan…",
    el("div", { class: "hw-exlist pick-list" }, list.map(e => pickRow(async () => {
      ov.remove();
      const ex = [];
      for (const x of st.exercises || []) { const c = Object.assign({}, x); if ((c.files || []).length) c.files = await copyFiles(c, e).catch(() => c.files); ex.push(c); }
      homeworkForm(e, null, { exercises: ex, notes: st.notes, routine: st.routine });
    }, el("div", { class: "t", "data-notr": "" }, e.name)))),
    el("div", { class: "row" }, el("button", { onclick: () => ov.remove() }, "Annuleren")));
}
async function deleteSet(st) {
  if (!(await ask("Lesset ‘" + st.title + "’ verwijderen? Het huiswerk dat je ermee gaf, blijft.", { yes: "Verwijderen", danger: true }))) return false;
  await saveSets(setsOf().filter(x => x.id !== st.id));
  return true;
}

// what you gave before, for "Mijn bibliotheek" (screens/library.js)
async function givenList() { await ensureStudents(); return givenBefore(); }

// ---- homework: date, title, notes, exercises ----
// start: what new homework begins with: exercises (from the library or what you gave before: giveAsHomework), or a
// lesson set {exercises, notes, routine} (giveSet)
function homeworkForm(e, hw, start) {
  const from = Array.isArray(start) ? { exercises: start } : start || null;
  const exercises = ((hw && hw.exercises) || (from && from.exercises) || []).map(x => Object.assign({}, x));
  const date = el("input", { type: "date", value: (hw && hw.date) || todayKey });
  const title = el("input", { value: (hw && hw.title) || "", placeholder: "Leeg = ‘Huiswerk’ + de datum" });
  const notes = el("textarea", { rows: 3, class: "prose", placeholder: "Opmerkingen voor je leerling (optioneel). Begin een regel met - voor een opsomming." });
  notes.value = ((hw && hw.notes) || (from && from.notes) || []).join("\n");
  const list = el("div", { class: "hw-exlist" });
  // the routine (optional): steps in order, each an exercise of this homework or a free one, with minutes. While
  // editing a step points at the exercise itself (moving or removing exercises keeps it right); saved as its number.
  const rsteps = ((hw && hw.routine && hw.routine.steps) || (from && from.routine && from.routine.steps) || []).map(s => s.ex != null ? { ref: exercises[s.ex], min: s.min } : { ref: null, label: s.label || "", min: s.min })
    .filter(s => s.ref !== undefined);
  const rlist = el("div", { class: "rsteps" }), rtotal = el("p", { class: "hint", style: "margin:4px 0 8px" });
  const drawRoutine = () => {
    rlist.textContent = "";
    for (let k = rsteps.length - 1; k >= 0; k--) if (rsteps[k].ref && !exercises.includes(rsteps[k].ref)) rsteps.splice(k, 1);
    if (!rsteps.length) rlist.append(el("p", { class: "hint" }, "Geen routine. Met een routine weet je leerling ook hoe lang en in welke volgorde."));
    rsteps.forEach((st, k) => {
      const pick = el("select", { onchange: () => { const v = pick.value; st.ref = v === "" ? null : exercises[+v]; if (!st.ref) st.label = st.label || ""; drawRoutine(); } },
        el("option", { value: "", selected: !st.ref }, "✍︎ Vrije stap (bv. opwarmen)"),
        exercises.map((x, j) => el("option", { value: String(j), selected: st.ref === x }, x.title)));
      const label = el("input", { value: st.label || "", placeholder: "Wat doe je? (bv. opwarmen op de pad)", oninput: () => { st.label = label.value; } });
      const min = el("input", { type: "number", min: 1, max: 120, value: st.min || 5, class: "rmin",
        oninput: () => { st.min = Math.max(1, Math.min(120, Math.round(+min.value) || 1)); sumUp(); } });
      const move = d => { const j = k + d; if (j < 0 || j >= rsteps.length) return; [rsteps[k], rsteps[j]] = [rsteps[j], rsteps[k]]; drawRoutine(); };
      rlist.append(el("div", { class: "rstep" },
        el("span", { class: "rnum" }, String(k + 1)),
        el("div", { class: "grow" }, pick, st.ref ? null : label),
        el("label", { class: "rminl" }, min, "min"),
        el("span", { class: "rbtns" },
          el("button", { type: "button", class: "small", disabled: k === 0, onclick: () => move(-1) }, "↑"),
          el("button", { type: "button", class: "small", disabled: k === rsteps.length - 1, onclick: () => move(1) }, "↓"),
          el("button", { type: "button", class: "small", onclick: () => { rsteps.splice(k, 1); drawRoutine(); } }, "✕"))));
    });
    sumUp();
  };
  const sumUp = () => { rtotal.textContent = rsteps.length ? "Samen " + rsteps.reduce((a, x) => a + (+x.min || 0), 0) + " minuten." : ""; };
  const addRStep = () => { const free = exercises.find(x => !rsteps.some(s => s.ref === x)); rsteps.push(free ? { ref: free, min: 5 } : { ref: null, label: "", min: 5 }); drawRoutine(); };
  const addAll = () => { exercises.forEach(x => { if (!rsteps.some(s => s.ref === x)) rsteps.push({ ref: x, min: 5 }); }); drawRoutine(); };
  const carry = new Map();   // "nog niet" from earlier lessons, taken along: the source ({hw, i, ex}) → its copy in exercises
  // changed: exercises added, changed, moved or removed (closing then asks first, like after typing)
  let changed = false;
  const give = el("button", { class: "primary", onclick: () => save() });
  const change = () => { changed = true; draw(); };
  // an exercise you edit is a new object: its routine step and its "nog niet" tick go along
  const replace = (x, item) => {
    exercises[exercises.indexOf(x)] = item;
    rsteps.forEach(st => { if (st.ref === x) st.ref = item; });
    carry.forEach((c, src) => { if (c === x) carry.set(src, item); });
    change();
  };
  const draw = () => {
    drawRoutine();
    const n = exercises.length;
    give.textContent = hw ? "Opslaan" : n ? "Geef " + n + (n === 1 ? " oefening" : " oefeningen") : "Geven";
    list.textContent = "";
    if (!exercises.length) list.append(el("p", { class: "empty" }, "Wat oefent je leerling tegen de volgende les?"));
    exercises.forEach((x, i) => {
      const m = moduleOf(x.kind);
      list.append(el("div", { class: "rrow" },
        el("button", { class: "grow hw-ex", title: "Bewerken", onclick: () => exerciseForm(x, item => replace(x, item), e) },
          el("div", { class: "kicker" }, m ? m.icon + " " + m.kicker(x) : "📝 " + (x.type || "Oefening")),
          el("div", { class: "t", "data-notr": "" }, x.title),
          x.goal ? el("div", { class: "p", "data-notr": "" }, "🎯 " + x.goal) : null,
          (x.riffs || []).length ? el("div", { class: "p" }, el("span", null, "Riff"), ": ", el("span", { "data-notr": "" }, x.riffs.map(r => r.name).join(", "))) : null),
        i > 0 ? el("button", { class: "ghost icon-btn", "aria-label": "Hoger", title: "Hoger", onclick: () => { exercises.splice(i - 1, 0, exercises.splice(i, 1)[0]); change(); } }, "↑") : null,
        el("button", { class: "ghost icon-btn", "aria-label": "Weg", title: "Weg", onclick: () => { exercises.splice(i, 1); change(); } }, icon("x", 18))));
    });
  };
  draw();
  // new homework: what didn't sit yet in earlier lessons ("↻ Nog niet" on an exercise, opened from the student's page), to tick and take along
  const pending = hw ? [] : notYet(e);
  const carryBox = pending.length ? el("div", { class: "hw-exlist" }, pending.map(src => {
    const box = el("input", { type: "checkbox", onchange: () => {
      if (box.checked) { const { verdict, carried, ...copy } = src.ex; carry.set(src, copy); exercises.push(copy); }
      else { const c = carry.get(src); carry.delete(src); const k = exercises.indexOf(c); if (k >= 0) exercises.splice(k, 1); }
      change();
    } });
    return el("label", { class: "check", style: "display:flex;gap:10px;align-items:center;margin:6px 0" }, box,
      el("span", null, el("span", { "data-notr": "" }, src.ex.title), el("span", { class: "hint", style: "margin:0 0 0 6px", "data-notr": "" }, dateLabel(src.hw.date || src.hw.id))));
  })) : null;
  // new homework: also to other students (each gets their own copy: ticks, questions and verdicts stay per student)
  const others = hw ? [] : (students || []).filter(o => o.id !== e.id && o.student !== "left");
  const alsoTo = new Set();
  const alsoBox = others.length ? el("details", { class: "also-to" }, el("summary", { class: "hint", style: "cursor:pointer;margin:0" }, "Ook aan andere leerlingen geven"),
    el("div", null, others.map(o => el("label", { class: "check", style: "display:flex;gap:10px;align-items:center;margin:6px 0" },
      el("input", { type: "checkbox", onchange: ev => { if (ev.target.checked) alsoTo.add(o); else alsoTo.delete(o); } }),
      el("span", { "data-notr": "" }, o.name))))) : null;
  // the lesson of this homework in the bookkeeping (entry "hw-<homework id>"), like the old teacher page
  const linked = hw && e.ledger ? e.ledger.find(x => x.id === "hw-" + hw.id) : null;
  // only for who keeps the books for this student: a price set, or something logged before
  const money = e.money && (linked || num(e.money.price) || (e.ledger || []).length) ? lessonFields(e, linked, !hw || !!linked, "hw") : null;
  const save = async () => {
    if (!exercises.length) return toast("Voeg minstens één oefening toe");
    const d = date.value || todayKey;
    let hid = hw ? hw.id : d;
    if (!hw) { const taken = new Set(e.homework.map(h => h.id)); for (let n = 2; taken.has(hid); n++) hid = d + "-" + n; }
    // the default title in the student's language (it is shown to them as written)
    const data = { date: d, title: title.value.trim() || hwWord(e.lang) + dateLabel(d, e.lang), notes: noteLines(notes.value), exercises };
    const routine = rsteps.filter(s => s.ref ? exercises.includes(s.ref) : (s.label || "").trim())
      .map(s => s.ref ? { ex: exercises.indexOf(s.ref), min: +s.min || 5 } : { label: s.label.trim(), min: +s.min || 5 });
    if (routine.length) data.routine = { steps: routine };
    try {
      for (let k = 0; k < exercises.length; k++) {
        const x = exercises[k], y = await copyRiffs(x, e);
        if (y !== x) { exercises[k] = y; rsteps.forEach(st => { if (st.ref === x) st.ref = y; }); carry.forEach((c, src) => { if (c === x) carry.set(src, y); }); }
      }
      await saveHomework(e.id, hid, data);
      // the same homework for the students ticked under "Ook aan andere leerlingen geven" (their PDFs copied to them)
      for (const o of alsoTo) {
        let oid = d;
        const used = new Set((o.homework || []).map(h => h.id));
        for (let n = 2; used.has(oid); n++) oid = d + "-" + n;
        const ex2 = [];
        for (const x of exercises) { const { verdict, carried, ...c } = x; if ((c.files || []).length) c.files = await copyFiles(c, o); ex2.push(await copyRiffs(c, o)); }
        await saveHomework(o.id, oid, Object.assign({}, data, { exercises: ex2, title: title.value.trim() || hwWord(o.lang) + dateLabel(d, o.lang) }));
      }
      const taken = [...carry].filter(([, c]) => exercises.includes(c)).map(([src]) => src);
      if (taken.length) await markCarried(e, taken, hid);
      if (money) {
        const v = money.values();
        if (money.on.checked && (v.price || v.paid)) await saveEntry(e, "hw-" + hid, Object.assign(v, { date: d, hw: hid, note: exercises.map(x => x.title).join(", ").slice(0, 120) }));
        else if (linked) await deleteEntry(e, linked.id);
      }
      ov.remove(); toast(hw ? "Opgeslagen" : "Staat bij " + [e, ...alsoTo].map(o => o.name).join(", ") + " ✓"); refresh();
    }
    catch (err) { toast("Opslaan mislukt: " + (err.code || err.message)); }
  };
  const add = item => { exercises.push(item); change(); };
  // the library's button once we know it is open (asked once, core/library.js)
  const libBtn = el("span", { style: "display:contents" });
  const showLib = () => {
    libBtn.textContent = "";
    if (libraryVisible()) libBtn.append(el("button", { onclick: () => pickFromLibrary(e.instrument, x => exerciseForm(x, add, e, true)) }, "Bibliotheek"));
  };
  showLib();
  loadOpen().then(showLib).catch(() => {});
  const del = async () => {
    if (!(await ask("‘" + hw.title + "’ verwijderen, met de vinkjes van " + e.name + " erbij?", { yes: "Verwijderen", danger: true }))) return;
    try { await deleteHomework(e.id, hw.id); ov.remove(); refresh(); }
    catch (err) { toast("Verwijderen mislukt: " + (err.code || err.message)); }
  };
  const ownTitle = hw && hw.title && hw.title !== hwWord(e.lang) + dateLabel(hw.date || hw.id, e.lang);
  const more = fold("Meer opties", others.length ? "Datum, titel, routine, andere leerlingen" : "Datum, titel, routine", rsteps.length || ownTitle,
    field("Datum van de les", date), field("Titel", title),
    el("p", { class: "label" }, "Routine · optioneel"), rlist, rtotal,
    el("div", { class: "row" }, el("button", { onclick: addRStep }, "+ Stap"), el("button", { onclick: addAll }, "Alle oefeningen, 5 min elk")),
    alsoBox,
    el("div", { class: "row", style: "margin-top:14px" }, el("button", { class: "small", onclick: () => {
      if (!exercises.length) return toast("Voeg eerst oefeningen toe");
      const routine = rsteps.filter(t => t.ref ? exercises.includes(t.ref) : (t.label || "").trim())
        .map(t => t.ref ? { ex: exercises.indexOf(t.ref), min: +t.min || 5 } : { label: t.label.trim(), min: +t.min || 5 });
      saveSetForm({ title: title.value.trim(), notes: noteLines(notes.value), routine: routine.length ? { steps: routine } : null,
        exercises: exercises.map(x => { const { verdict, carried, ...c } = x; return c; }) });
    } }, "💾 Bewaar als lesset")));
  const fromSet = async st => {
    const base = exercises.length;
    for (const x of st.exercises || []) { const c = Object.assign({}, x); if ((c.files || []).length) c.files = await copyFiles(c, e).catch(() => c.files); exercises.push(c); }
    if (!notes.value.trim() && (st.notes || []).length) notes.value = st.notes.join("\n");
    const steps = (st.routine && st.routine.steps) || [];
    steps.forEach(t => rsteps.push(t.ex != null ? { ref: exercises[base + t.ex], min: t.min } : { ref: null, label: t.label || "", min: t.min }));
    if (steps.length) more.open = true;   // the set brought a routine: show it
    change();
  };
  const ov = overlay((hw ? "Huiswerk bewerken" : "Nieuw huiswerk") + " · " + e.name,
    carryBox ? el("p", { class: "label", style: "margin-top:0" }, "Nog niet gelukt · opnieuw meegeven?") : null, carryBox,
    list,
    el("button", { class: "hw-add", onclick: () => exerciseForm(null, add, e) }, icon("plus", 20), "Oefening toevoegen"),
    el("div", { class: "hw-from" }, el("span", { class: "hint" }, "Of:"),
      el("button", { onclick: () => pickGiven(e, x => exerciseForm(x, add, e, true)) }, "Eerder gegeven"),
      libBtn,
      setsOf().length ? el("button", { onclick: () => pickSet(fromSet) }, "Lesset") : null),
    field("Opmerkingen", notes),
    more,
    money ? fold("Les & betaling · alleen voor jou", money.summary, false, money.box) : null,
    hw ? el("button", { class: "ghost small", style: "margin-top:12px;color:var(--danger)", onclick: del }, "🗑 Verwijderen") : null,
    el("div", { class: "sheet-foot" }, give));
  ov.canClose = () => !(ov.isDirty() || changed) || askDiscard();
  closeButton(ov, "x", "Sluiten");
}

// ---- screens ----
function header(title, back) {
  return el("div", { class: "top" },
    el("button", { class: "back small", onclick: back || goBack }, "← Terug"),
    el("h1", { class: "grow", style: "font-size:1.25em;margin:0" }, title));
}
const goalsLine = (e, hw) => {
  const p = hw.exercises.map((_, i) => exerciseProgress(e, hw, i));
  const done = p.filter(x => x.done || (x.of && x.ticks === x.of)).length;
  return done + "/" + p.length + " doelen";
};
// on the student's page: what they did since the last lesson (the newest homework's date)
function sinceLine(e) {
  const L = lastLessonDate(e), d = e.progress.days || {};
  if (!L) return null;
  const practised = (d.days || []).filter(x => x > L).length, opened = (d.opened || []).filter(x => x > L).length;
  return el("div", { class: "since" }, el("b", null, "Sinds les " + dateLabel(L) + ": "), practised + "× geoefend · " + opened + "× geopend");
}
// The list: one tappable row per student (name, new questions, next lesson or how many days they practised, the
// last 7 days as blocks, what they owe or have left). Tap = the student's page. Whoever has a new question comes first.
function studentRow(e) {
  const fresh = unread(e, "teacher").length, d = e.progress.days || {}, days = new Set(d.days || []), opened = new Set(d.opened || []);
  const joined = e.student && e.student !== "left";
  let week = 0;
  const dots = Array.from({ length: 7 }, (_, j) => {
    const n = 6 - j, k = ymd(addDays(today, -n)), did = days.has(k);
    if (did) week++;
    return el("span", { class: "pday" + (did ? " on" : opened.has(k) ? " seen" : "") + (n === 0 ? " today" : "") });
  });
  const b = e.money ? balance(e) : 0, ev = cal.nextLesson(e.id);
  const sub = [];
  if (ev) sub.push([el("span", null, "Les"), el("span", { "data-notr": "" }, " " + dayName(ev.start) + " " + hm(ev.start))]);
  if (fresh) sub.push(el("span", { class: "owe-txt" }, fresh === 1 ? "1 nieuwe vraag" : fresh + " nieuwe vragen"));
  else if (joined) sub.push(el("span", null, week + " van 7 dagen"));
  else sub.push(el("span", null, e.student === "left" ? "Account verwijderd" : "Nog niet ingelogd"));
  return el("div", { class: "st-line" + (fresh ? " hot" : "") },
    el("a", { class: "st-open", href: "#/leraar/" + encodeURIComponent(e.id) },
      el("span", { class: "st-av", "aria-hidden": "true", "data-notr": "" }, (e.name || "?").trim().charAt(0).toUpperCase()),
      el("span", { class: "grow st-txt" },
        el("span", { class: "st-name", "data-notr": "" }, e.name, fresh ? el("span", { class: "badge inline", title: "Nieuwe berichten" }, String(fresh)) : null),
        el("span", { class: "hint st-sub" }, sub.flatMap((x, i) => i ? [el("span", { "data-notr": "" }, " · "), x] : [x]).flat())),
      Math.abs(b) >= 0.005 ? balanceChip(e) : null,
      joined ? el("span", { class: "pdots", title: "Laatste 7 dagen" }, dots) : null),
    !e.student ? el("button", { class: "small st-link", onclick: () => copyLink(e) }, "Link") : null);
}
// ---- getting started, for a new teacher: four steps that tick themselves, until all are done or it's hidden ----
function startCard() {
  if (prefs.teachStartHidden || !students) return null;
  const linked = students.filter(e => e.student && e.student !== "left");
  const steps = [
    [students.length > 0, "Voeg je eerste leerling toe met + Leerling."],
    [linked.length > 0, "Stuur de leerling de link (🔗). Na één keer inloggen staat jouw huiswerk bovenaan in hun app."],
    [students.some(e => e.homework.length), "Geef huiswerk na de les (+ Huiswerk): oefeningen uit de app, een tab, een pdf of een foto."],
    [linked.some(e => ((e.progress.days || {}).days || []).length || e.messages.length), "Volg mee: hier zie je hun oefendagen en vinkjes, en vragen of opnames komen binnen bij 💬."]
  ];
  if (steps.every(x => x[0])) return null;
  const hide = () => { prefs.teachStartHidden = 1; savePrefs(); route(); };
  return el("section", { class: "card start-card" },
    el("div", { class: "row", style: "margin:0;align-items:center" },
      el("b", { class: "grow" }, "Zo begin je"),
      el("button", { class: "small ghost", style: "margin-inline-start:auto", title: "Verbergen", "aria-label": "Verbergen", onclick: hide }, "✕")),
    el("ol", { class: "start-steps" }, steps.map(([done, text]) => el("li", { class: done ? "done" : "" }, text))),
    el("p", { class: "hint", style: "margin:8px 0 0" }, "Tip: vraag bij de eerste les of ze de app op hun beginscherm zetten (📲 App). Loopt er iets mis? Account → Meld een probleem."));
}

function teacherScreen() {
  app.className = "";
  if (!teacherOk) { put(app, header("Leerlingen"), el("p", { class: "empty" }, "Dit is voor leraren.")); return; }
  cal.prepare();
  const top = header("Leerlingen");
  top.append(el("a", { class: "btn small icon-btn", href: "#/leraar/drumsheet", "aria-label": "Drumsheet", title: "Drumsheet: groove schrijven en aan het huiswerk van een leerling toevoegen" }, icon("edit", 20)));
  put(app, top, el("button", { class: "primary wide-btn", onclick: () => studentForm(null) }, icon("plus", 18), "Leerling"));
  if (!students) { app.append(el("p", { class: "empty" }, "Laden…")); if (!loading) refresh(); return; }
  if (!students.length && prefs.teachStartHidden) app.append(el("p", { class: "empty" }, "Nog geen leerlingen. Voeg er een toe, en stuur de link (🔗). Na één keer inloggen ziet je leerling het huiswerk in de app."));
  const sorted = students.slice().sort((a, b) => (unread(b, "teacher").length > 0) - (unread(a, "teacher").length > 0));
  put(app, startCard(), sorted.length ? el("section", { class: "card st-list" }, sorted.map(studentRow)) : null, calendarCard(), overviewCard());
}
// this week's minutes: on exercises and "Gewoon spelen" (core/played.js; the student's copy has minutes only)
function playedLine(played) {
  const w = weekMinutes(played);
  if (!w.ex && !w.free) return null;
  return el("p", { class: "hint played-line" }, el("span", null, "Deze week"), el("span", { "data-notr": "" }, ": "),
    w.ex ? [el("span", { "data-notr": "" }, hoursMin(w.ex) + " "), el("span", null, "oefeningen")] : null,
    w.ex && w.free ? el("span", { "data-notr": "" }, " · ") : null,
    w.free ? [el("span", { "data-notr": "" }, hoursMin(w.free) + " "), el("span", null, "gewoon gespeeld")] : null);
}
function weekGrid(days, opened) {
  const set = new Set(days || []), seen = new Set(opened || []);
  const mon = addDays(today, -((today.getDay() + 6) % 7) - 21), cells = [];
  for (let k = 0; k < 28; k++) {
    const d = addDays(mon, k), key = ymd(d), future = d > today;
    cells.push(el("i", { class: (set.has(key) ? "f" : seen.has(key) ? "s" : "") + (future ? " fut" : "") + (key === todayKey ? " today" : ""), title: dateLabel(key) }));
  }
  const names = Array.from({ length: 7 }, (_, k) => el("span", null, addDays(mon, k).toLocaleDateString(locale(), { weekday: "narrow" })));
  return el("div", { class: "wk-grid", title: "Laatste 4 weken" }, cells, names);
}
function studentScreen(sid, view, hid, i) {
  app.className = "";
  const e = students && students.find(x => x.id === sid);
  if (e && view && hid != null) { previewExercise(e, hid, i); markSeen(e, "teacher").catch(() => {}); return; }
  if (view) { history.replaceState(history.state, "", "#/leraar/" + encodeURIComponent(sid)); }   // old 👀 Bekijk link: it's this page now
  if (!e) { put(app, header("Leerling", () => { location.hash = "#/leraar"; })); app.append(el("p", { class: "empty" }, students ? "Deze leerling bestaat niet meer." : "Laden…")); if (!students && !loading) refresh(); return; }
  const days = (e.progress.days || {}).days || [], joined = e.student && e.student !== "left";
  const ev = cal.nextLesson(e.id);
  // what you need now and then is behind ⋯; + Huiswerk is the one main button
  const ledger = ledgerSection(e);
  const more = el("button", { class: "small icon-btn", "aria-label": "Meer", title: "Meer", "aria-haspopup": "menu", onclick: ev2 => popMenu(ev2.currentTarget, [
    ["link", "Link sturen", () => copyLink(e)],
    ["calendar", "Les plannen", () => planForm(e)],
    ["target", "Doel", () => goalForm(e)],
    ["user", "Gegevens", () => studentForm(e)],
    e.money ? ["money", "Boekhouding", () => { ledger.open = true; ledger.scrollIntoView({ behavior: "smooth", block: "start" }); }, Math.abs(balance(e)) >= 0.005 ? balanceText(balance(e)) : null] : null]) }, icon("more", 20));
  const top = el("div", { class: "top" },
    el("button", { class: "back small icon-btn", "aria-label": "Terug", title: "Terug", onclick: () => { location.hash = "#/leraar"; } }, icon("left", 20)),
    el("div", { class: "grow" }, ev ? el("div", { class: "kicker" }, el("span", null, "Les"), el("span", { "data-notr": "" }, " " + dayName(ev.start) + " " + hm(ev.start))) : null, el("div", { class: "ttl", "data-notr": "" }, e.name)),
    more);
  const n28 = days.filter(d => d > ymd(addDays(today, -28))).length, streak = streakOf(days);
  put(app, top,
    el("section", { class: "card" },
      !joined ? el("p", { style: "margin:0" }, e.student === "left" ? "Account verwijderd door de leerling." : "Nog niet ingelogd.",
          !e.student ? [" ", el("button", { class: "linkish", onclick: () => copyLink(e) }, "Link sturen")] : null)
        : [el("div", { class: "st-streak" }, el("b", null, String(streak)), el("span", { class: "hint" }, daysInRow(streak) + tr("dagen op rij · " + n28 + " in 4 weken").replace(/^.*? · /, " · "))),
          weekGrid(days, (e.progress.days || {}).opened), playedLine((e.progress.days || {}).played), sinceLine(e)]),
    el("button", { class: "primary wide-btn", onclick: () => homeworkForm(e) }, icon("plus", 18), "Huiswerk"),
    // the tip comes once
    !prefs.teachTapTip && e.homework.length ? el("p", { class: "hint", style: "margin:0 0 12px" }, "Tik op een oefening om ze te zien zoals je leerling, en duid in de les aan of ze al lukt.") : null);
  if (!prefs.teachTapTip && e.homework.length) { prefs.teachTapTip = 1; savePrefs(); }
  put(app, goalCards(e, true));
  if (!e.homework.length) app.append(el("p", { class: "empty" }, "Nog geen huiswerk."));
  const [cur, ...older] = e.homework;
  if (cur) app.append(el("section", { class: "card" }, hwBody(e, cur)));
  // earlier homework: per year, folded; a year (and a homework) with a new question opens by itself
  const years = new Map();
  older.forEach(hw => { const y = String(hw.date || hw.id).slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(hw); });
  if (older.length) app.append(el("p", { class: "label" }, "Vorige opdrachten · " + older.length));
  years.forEach((list, y) => {
    const key = e.id + "~" + y, hot = list.some(hw => hotHw(e, hw));
    const box = foldable(el("details", { class: "resting" }, el("summary", null, y + " · " + list.length + (list.length === 1 ? " opdracht" : " opdrachten"))), key, hot);
    list.forEach(hw => box.append(foldable(el("details", { class: "song hw-old" },
      el("summary", null, el("span", { class: "grow", "data-notr": "" }, dateLabel(hw.date || hw.id) + " · " + (hw.title || "Huiswerk")),
        el("span", { class: "hint", style: "margin:0" }, goalsLine(e, hw))),
      el("div", { class: "song-body" }, hwBody(e, hw, true))), e.id + "~" + hw.id, hotHw(e, hw))));
    app.append(box);
  });
  if (ledger) app.append(ledger);
  markSeen(e, "teacher").catch(() => {});   // the "nieuw" labels stay until you leave this screen
}
// <details> that stay open or shut when the screen is drawn again (💬, saving), and open by themselves when hot
const hotHw = (e, hw) => unread(e, "teacher").some(m => m.hw === hw.id);
function foldable(d, key, hot) {
  if (hot) openFolds.add(key);
  d.open = openFolds.has(key);
  d.addEventListener("toggle", () => { if (d.open) openFolds.add(key); else openFolds.delete(key); });
  return d;
}
// one homework: title + ✏️, notes, routine, and per exercise the student's progress; tap an exercise to see it as
// the student does (and mark ✓ Kan het / ↻ Nog niet in the lesson), 💬 opens the conversation here
function hwBody(e, hw, folded) {
  const view = i => "#/leraar/" + encodeURIComponent(e.id) + "/bekijk/" + encodeURIComponent(hw.id) + "/" + i;
  return [
    folded ? null : el("div", { class: "row", style: "margin:0;align-items:center" },
        el("span", { class: "grow" }, el("div", { class: "kicker", "data-notr": "" }, dateLabel(hw.date || hw.id)), el("b", { "data-notr": "" }, hw.title)),
        el("span", { class: "hint", style: "margin:0" }, goalsLine(e, hw)),
        el("button", { class: "small ghost icon-btn", "aria-label": "Meer", title: "Meer", "aria-haspopup": "menu", onclick: ev => popMenu(ev.currentTarget, [
          ["edit", "Bewerken", () => homeworkForm(e, hw)], ["file", "Afdrukken", () => printHomework(e, hw), "of als PDF bewaren"]]) }, icon("more", 20))),
    (hw.notes || []).length ? noteBlock(hw.notes) : null,
    routineLine(hw) ? routineRow(routineLine(hw)) : null,
    ...hw.exercises.flatMap((x, i) => {
      const p = exerciseProgress(e, hw, i), m = moduleOf(x.kind);
      const k = e.id + "~" + hw.id + "~" + i;
      const thread = e.messages.filter(z => z.hw === hw.id && z.ex === i), fresh = unread(e, "teacher", hw.id, i).length;
      if (fresh) openThreads.add(k);
      const toggle = () => { if (openThreads.has(k)) openThreads.delete(k); else openThreads.add(k); route(); };
      return [el("div", { class: "hw-exprog" },
        el("a", { class: "grow", href: view(i), title: "Bekijken zoals je leerling het ziet", "data-notr": "" }, (m ? m.icon : "📝") + " " + x.title),
        el("span", { class: "chip" }, p.done ? "✓ kan het" : p.of ? p.ticks + "/" + p.of + " tempo's" : "–"),
        p.beats ? el("span", { class: "chip" }, p.beats.ok + "/" + p.beats.of + " beats") : null,
        p.verdict ? el("span", { class: "chip", title: "Jouw oordeel in de les" }, p.verdict === "ok" ? "Jij: kan het" : "Jij: nog niet") : null,
        el("button", { class: "small" + (fresh ? " pin-on" : ""), title: "Gesprek", onclick: toggle }, "💬" + (thread.length ? " " + thread.length : ""))),
        openThreads.has(k) ? messageCard(e, hw, i, "teacher", () => route(), { student: e.name }) : null];
    }),
    folded ? el("div", { class: "row", style: "margin:8px 0 0" }, el("button", { class: "small", onclick: () => homeworkForm(e, hw) }, "✏️ Bewerken"),
      el("button", { class: "small", onclick: () => printHomework(e, hw) }, "🖨 Afdrukken")) : null];
}
const openThreads = new Set();

export { deleteSet, drumsheetScreen, giveAsHomework, giveSet, givenList, setRow, setsOf, refresh as refreshTeaching, studentScreen, teacherScreen };
