// ================= pilot numbers (#/pilot, owner only; ⚙︎ → Delen → 📊 Pilotcijfers) =================
// Do students keep practising with a teacher? Per teacher: how many students are linked, how many practised or
// opened the app this week, and for week 1, 2, 3 … after joining: how many of the students who got that far
// practised that week, and per student (no names): weeks and days practised and the newest homework ticked.
// Week 3 is the number to watch. Data: pilotWeeks/ (core/pilot-stats.js), no names or content.
import { WEEKS, pilotStats } from "../core/pilot-stats.js";
import { app, el } from "../core/dom.js";
import { locale } from "../core/i18n.js";
import { store } from "../core/store.js";

function pilotScreen() {
  app.className = "";
  app.append(el("div", { class: "top" },
    el("button", { class: "back small", onclick: () => { location.hash = "#/"; } }, "← Terug"),
    el("h1", { class: "grow", style: "font-size:1.25em;margin:0" }, "Pilotcijfers")));
  if (!(store.isAdmin && store.isAdmin()) || !store.F) {
    app.append(el("p", { class: "hint" }, "Alleen voor de eigenaar van de app."));
    return;
  }
  const box = el("div", null, el("p", { class: "hint" }, "Laden…"));
  app.append(box);
  load().then(rows => draw(box, rows)).catch(e => {
    box.textContent = "";
    box.append(el("p", { class: "error" }, "Laden lukt niet (" + (e.code || e.message) + "). Zijn de nieuwe Firebase-regels gepubliceerd?"));
  });
}

async function load() {
  const { F, db } = store;
  const [weeks, teachers] = await Promise.all([F.getDocs(F.collection(db, "pilotWeeks")), F.getDocs(F.collection(db, "teachers")).catch(() => null)]);
  const names = {};
  (teachers ? teachers.docs : []).forEach(d => { names[d.id] = d.data().name || d.data().email || "?"; });
  names[store.auth.currentUser.uid] = "Jij";
  return pilotStats(weeks.docs.map(d => d.data())).map(r => Object.assign(r, { name: r.teacher === "all" ? "Alle leraren" : names[r.teacher] || "Leraar (verwijderd)",
    own: !!names[r.teacher] && names[r.teacher] !== "Jij" }));   // a real name: not translated
}

// a cell: "2/3" with a colour from the share (green from 60 %, orange from 30 %)
function cell(n, of) {
  if (!of) return el("td", { class: "pc none" }, "–");
  const p = n / of;
  return el("td", { class: "pc " + (p >= .6 ? "good" : p >= .3 ? "mid" : "low"), title: Math.round(p * 100) + " %" }, n + "/" + of);
}

function draw(box, rows) {
  box.textContent = "";
  const all = rows[0];
  if (!all.students) {
    box.append(el("p", { class: "hint" }, "Nog geen cijfers. Ze komen binnen zodra leerlingen met een leerlingenlink de app openen."));
    return;
  }
  const w3 = all.weeks[2];
  box.append(
    el("section", { class: "card" },
      el("p", { class: "kicker", style: "margin:0" }, "Om op te letten"),
      ...(w3.reached ? [el("p", { style: "margin:4px 0 0;font-size:2em;font-weight:800", "data-notr": "" }, Math.round(w3.practised / w3.reached * 100) + " %"),
        el("p", { style: "margin:0" }, "van de leerlingen oefent nog in week 3 (" + w3.practised + " van " + w3.reached + ").")]
        : [el("p", { style: "margin:6px 0 0" }, "Nog geen leerling is aan week 3 toe.")]),
      el("p", { class: "hint", style: "margin:6px 0 0" }, "Oefenen leerlingen in week 3 nog zonder dat hun leraar erom vraagt, dan werkt de app.")),
    el("div", { class: "pilot-wrap" }, el("table", { class: "pilot" },
      el("thead", null, el("tr", null, el("th", null, "Leraar"), el("th", null, "Leerlingen"), el("th", null, "Actief (4 weken)"), el("th", null, "Deze week geoefend"),
        el("th", null, "Deze week geopend"), ...Array.from({ length: WEEKS }, (_, i) => el("th", null, "Week " + (i + 1))))),
      el("tbody", null, ...rows.map(r => el("tr", { class: r.teacher === "all" ? "all" : "" },
        el("td", r.own ? { "data-notr": "" } : null, r.name), el("td", null, String(r.students)),
        cell(r.active4, r.students), cell(r.thisWeek.practised, r.students), cell(r.thisWeek.opened, r.students),
        ...r.weeks.map(w => cell(w.practised, w.reached))))))),
    el("p", { class: "hint" }, "Week 1 is de week waarin de leerling de link opende. ‘2/3’ bij week 3: van de 3 leerlingen die al zo ver zijn, oefenden er 2 in hun derde week."),
    el("p", { class: "hint" }, "Actief = minstens één oefendag in de laatste 4 weken. Een dag telt vanaf 3 minuten spelen of een vinkje."),
    el("h2", { style: "font-size:1.1em;margin:22px 0 4px" }, "Per leerling"),
    ...rows.slice(1).map(perStudent),
    el("p", { class: "hint" }, "Alleen data en aantallen: geen namen, liedjes of wat er afgevinkt is. Leerlingen tellen mee vanaf de eerste keer dat ze de app openen. "
      + "Oefendagen en huiswerk komen van leerlingen met een recente versie van de app; – = nog niet bekend."));
}

// one teacher's students, without names: since when, weeks practised, days in the last 28 days, the newest homework
const shortDate = ms => new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "short" });
function perStudent(r) {
  return el("details", { class: "card pilot-students" },
    el("summary", null, el("b", r.own ? { "data-notr": "" } : null, r.name), " · ", el("span", null, r.active4 + " van " + r.students + " actief")),
    el("div", { class: "pilot-wrap" }, el("table", { class: "pilot" },
      el("thead", null, el("tr", null, el("th", null, "Sinds"), el("th", null, "Weken geoefend"), el("th", null, "Dagen (28 d)"), el("th", null, "Laatste huiswerk"))),
      el("tbody", null, ...r.list.map(x => el("tr", null,
        el("td", { "data-notr": "" }, x.joined ? shortDate(x.joined) : "–"),
        cell(x.weeksActive, x.weeksSince),
        x.days28 == null ? el("td", { class: "pc none" }, "–") : el("td", { class: "pc " + (x.days28 >= 8 ? "good" : x.days28 >= 3 ? "mid" : "low"), "data-notr": "" }, String(x.days28)),
        x.hw ? el("td", { class: "pc " + (x.hw.of && x.hw.ticked / x.hw.of >= .6 ? "good" : x.hw.ticked ? "mid" : "low"), title: x.hw.date, "data-notr": "" },
          x.hw.ticked + "/" + x.hw.of + " · " + shortDate(new Date(x.hw.date + "T12:00:00"))) : el("td", { class: "pc none" }, "–")))))));
}

export { pilotScreen };
