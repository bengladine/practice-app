import { barsOf } from "../modules/bars.js";
import { app, el, rid, slug, todayKey, toast } from "../core/dom.js";
import { dateLabel, hwWord, saveHomework } from "../core/homework.js";
import { lang, tr } from "../core/i18n.js";
import { instrumentsChosen } from "../core/instruments.js";
import { meta, songs } from "../core/state.js";
import { store } from "../core/store.js";
import { grooveModule, pickMeasures } from "../modules/groove.js";

// ================= teacher: write grooves in Drumsheet and add them to a student's homework =================
// #/leraar/drumsheet(/<sid>): Drumsheet (drumsheet.app) full-size, with one bar on top, like the old Drumhof teacher
// page's Drumsheet tab. Drumsheet posts its current link after every change ({type: "drumsheet-groove", url, title};
// only to the pages in its js/hostMessages.js, so practime.app must be in that list); pasting a link works too.
// Each "Aan huiswerk toevoegen" adds one exercise (a groove item) to the student's newest homework, or starts a new
// one for today; you can split a sheet into bars (all together, each bar apart, or bars a–b).
// "Voor wie": yourself or a student. Yourself = the groove becomes an exercise in your own list (pinned under "Nu oefenen").
// Without students (or not a teacher: Drumsheet's Homework button opens this screen for everyone) it's only yourself.
const DRUMSHEET = "https://drumsheet.app";
let latest = null;   // { url, title } the last link Drumsheet sent
// a groove sent from Drumsheet's Share window ("Give as homework in Practime"): practime.app/?ds=<the link's query>
// #/leraar/drumsheet. Kept (also while you sign in first) until this screen opens, which then starts with it.
try {
  const sp = new URLSearchParams(location.search), ds = sp.get("ds");
  if (ds) {
    sessionStorage.setItem("dsGroove", ds);
    sp.delete("ds");
    const rest = sp.toString().replace(/=(&|$)/g, "$1");   // keep other flags as they were (?emu, not ?emu=)
    history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
  }
} catch (e) { /* no storage: the link just opens Practime */ }
window.addEventListener("message", e => {
  if (e.origin !== DRUMSHEET || !e.data || e.data.type !== "drumsheet-groove") return;
  latest = { url: e.data.url, title: e.data.title || "" };
  if (onGroove) onGroove();
});
let onGroove = null;
// counted in Drumsheet's own visitor count (GoatCounter there, js/hostBridge.js): which way grooves go, for yourself or a
// student, and who opens this screen. Only the event's name is sent, nothing about you or the groove.
let dsFrame = null;
const count = name => { try { if (dsFrame && dsFrame.contentWindow) dsFrame.contentWindow.postMessage({ type: "drumsheet-count", name }, DRUMSHEET); } catch (e) { /* not counted */ } };

const measureCount = url => Math.max(1, +((url.match(/[?&]Measures=(\d+)/) || [])[1]) || 1);
const barList = ks => { const r = []; ks.forEach(k => { const l = r[r.length - 1]; if (l && k === l[1] + 1) l[1] = k; else r.push([k, k]); }); return r.map(([a, b]) => a === b ? "" + a : a + "–" + b).join(", "); };
// tempo steps from the link: ~70% → ~85% → the tempo in the link, rounded to 5
const tempoSteps = url => { const t = +((url.match(/[?&]Tempo=(\d+)/) || [])[1]); if (!t) return []; const r5 = x => Math.max(30, Math.round(x / 5) * 5); return [...new Set([r5(t * 0.7), r5(t * 0.85), t])].sort((a, b) => a - b); };
const query = url => { const i = url.indexOf("?"); return (i >= 0 ? url.slice(i + 1) : url).replace(/#.*$/, ""); };

// a groove (one part of the sheet) as an exercise in your own list, pinned, with the tempo steps you chose
async function saveForMe(url, name, steps, apart) {
  const now = Date.now(), groove = query(url);
  const data = { kind: "groove", name, groove, bpm: +((groove.match(/(?:^|&)Tempo=(\d+)/) || [])[1]) || 80, ...(barsOf(groove) > 1 ? { apart: !!apart } : {}), created: now, updated: now,
    sections: { main: Object.assign({ pin: true }, steps.length ? { tempos: steps } : {}) } };
  data.title = grooveModule.title(data);
  const id = slug(data.title).slice(0, 40) + "-" + rid().slice(0, 4);
  await store.saveSong(id, data);
  // added to the list here, not with reload(): that redraws this screen and would reload Drumsheet
  songs.unshift(Object.assign({ id }, data));
  if (instrumentsChosen() && !meta.instruments.includes("drums")) {
    meta.instruments = meta.instruments.concat("drums");
    await store.saveMeta({ instruments: meta.instruments });
  }
}

// students: the teacher's list (screens/teacher.js, empty when you aren't a teacher); homeworkForm: to finish the
// homework (title, notes, lesson); teacher: you may use the teacher screens
function writeScreen(students, sid, homeworkForm, teacher) {
  app.className = "wide";
  const back = el("button", { class: "back small", onclick: () => { location.hash = !teacher ? "#/" : sid ? "#/leraar/" + encodeURIComponent(sid) : "#/leraar"; } }, "← Terug");
  // for whom: "me" (your own exercises) or a student's id; with students you choose each time, so it never goes to the wrong one
  const student = el("select", { "aria-label": "Voor wie" },
    students.length ? el("option", { value: "" }, "Voor wie?") : null,
    el("option", { value: "me" }, "Mezelf (eigen oefening)"),
    students.length ? el("optgroup", { label: tr("Huiswerk voor een leerling") }, students.map(s => el("option", { value: s.id }, s.name))) : null);
  student.value = sid && students.some(s => s.id === sid) ? sid : students.length ? "" : "me";
  // without students there's nothing to choose: a line says where it goes
  const onlyMe = el("span", { class: "hint", style: "margin:0" }, "Voor jezelf: de groove komt bij je eigen oefeningen");
  student.hidden = !students.length; onlyMe.hidden = !!students.length;
  const forMe = () => student.value === "me";
  const target = el("select", { "aria-label": "Waar toevoegen" });
  const title = el("input", { placeholder: "Titel, bv. Rockbeat met fill", "aria-label": "Titel" });
  const tempos = el("input", { placeholder: "Tempo's", inputmode: "numeric", "aria-label": "Tempo's", style: "max-width:120px" });
  const bars = el("select", { "aria-label": "Maten", hidden: true });
  const fromBar = el("select", { "aria-label": "Van maat" }), toBar = el("select", { "aria-label": "Tot en met maat" });
  const range = el("span", { class: "ds-range", hidden: true }, "maat ", fromBar, " t/m ", toBar);
  const paste = el("input", { type: "url", placeholder: "of plak een Drumsheet-link", "aria-label": "Drumsheet-link" });
  const status = el("span", { class: "hint", style: "margin:0" });
  const add = el("button", { class: "primary" }, "Aan huiswerk toevoegen");
  const finish = el("button", null, "Afronden");
  let titleTouched = false, temposTouched = false;
  title.addEventListener("input", () => { titleTouched = !!title.value; });
  tempos.addEventListener("input", () => { temposTouched = !!tempos.value; });
  const current = () => { const s = students.find(x => x.id === student.value); return s && s.homework[0] ? s.homework[0] : null; };
  const fillTarget = () => {
    target.hidden = forMe(); finish.hidden = forMe();
    add.textContent = forMe() ? "Aan mijn oefeningen toevoegen" : "Aan huiswerk toevoegen";
    const h = current(), keep = target.value;
    target.textContent = "";
    if (h) target.append(el("option", { value: "current" }, "bij " + (h.title || dateLabel(h.date || h.id)) + " (" + h.exercises.length + " oef.)"));
    target.append(el("option", { value: "new" }, "als nieuw huiswerk (vandaag)"));
    if ([...target.options].some(o => o.value === keep)) target.value = keep;
    finish.disabled = !h;
  };
  const fillBars = () => {
    const n = latest ? measureCount(latest.url) : 1, keep = bars.value;
    bars.textContent = ""; bars.hidden = n < 2;
    if (n >= 2) {
      bars.append(el("option", { value: "all" }, "alle " + n + " maten samen"), el("option", { value: "apart" }, n + " maten apart, in 1 oefening"), el("option", { value: "each" }, "elke maat apart (" + n + " oef.)"), el("option", { value: "range" }, "maat … t/m …"));
      bars.value = [...bars.options].some(o => o.value === keep) ? keep : "all";
    }
    range.hidden = bars.hidden || bars.value !== "range";
    if (!range.hidden) {
      const f = +fromBar.value || 1, t = +toBar.value || n;
      [fromBar, toBar].forEach(sel => { sel.textContent = ""; for (let k = 1; k <= n; k++) sel.append(el("option", { value: k }, String(k))); });
      fromBar.value = String(Math.min(f, n)); toBar.value = String(Math.min(Math.max(t, +fromBar.value), n));
    }
  };
  const update = () => {
    fillBars();
    if (!latest) { status.textContent = "Schrijf een groove in Drumsheet hieronder…"; return; }
    const bpm = +((latest.url.match(/[?&]Tempo=(\d+)/) || [])[1]) || 0;
    status.textContent = "Groove klaar ✓" + (bpm ? " · " + bpm + " bpm" : "");
    if (!temposTouched) tempos.value = tempoSteps(latest.url).join(" ");
    const t = (latest.title || "").trim();
    if (!titleTouched && t && !/drumsheet|groove scribe/i.test(t)) title.value = t;
  };
  // the screen opened (once Drumsheet is there to count it): by a teacher with students, a teacher without, or anyone else
  let opened = false;
  onGroove = () => {
    update();
    if (opened) return;
    opened = true;
    setTimeout(() => count("practime-ds-open-" + (students.length ? "teacher" : teacher ? "teacher-nostudents" : "player")), 3000);
  };
  paste.addEventListener("change", () => { if (/[?&](H|S|K|Measures|TimeSig)=/.test(paste.value)) { latest = { url: paste.value.trim().replace(/%7C/gi, "|"), title: "" }; update(); paste.value = ""; } else toast("Dat is geen Drumsheet-link"); });
  bars.addEventListener("change", fillBars);
  fromBar.addEventListener("change", () => { if (+toBar.value < +fromBar.value) toBar.value = fromBar.value; });
  student.addEventListener("change", fillTarget);
  finish.addEventListener("click", () => { const s = students.find(x => x.id === student.value), h = current(); if (s && h) homeworkForm(s, h); });
  add.addEventListener("click", async () => {
    const s = students.find(x => x.id === student.value), me = forMe();
    if (!s && !me) { student.focus(); return toast("Kies eerst voor wie"); }
    if (!latest) return toast("Er is nog geen groove: schrijf er een in Drumsheet");
    const steps = [...new Set(tempos.value.split(/[^\d]+/).map(Number).filter(n => n > 0))].sort((a, b) => a - b);
    // the student's language for homework, yours for your own exercise
    const l = me ? lang() : s.lang, n = measureCount(latest.url);
    const base = title.value.trim() || (me ? "Groove" : { en: "Exercise", fr: "Exercice", es: "Ejercicio", de: "Übung", pt: "Exercício", it: "Esercizio", pl: "Ćwiczenie", ru: "Упражнение", ar: "تمرين",
      tr: "Egzersiz", id: "Latihan", uk: "Вправа", ja: "練習", ko: "연습", zh: "练习", sv: "Övning", da: "Øvelse", no: "Øvelse", fi: "Harjoitus", cs: "Cvičení", ro: "Exercițiu", hu: "Gyakorlat", el: "Άσκηση" }[l] || "Oefening");
    const pick = bars.hidden ? "all" : bars.value, word = { en: " – bar ", fr: " – mesure ", es: " – compás ", de: " – Takt ", pt: " – compasso ", it: " – battuta ", pl: " – takt ", ru: " – такт ", ar: " – مازورة ",
      tr: " – ölçü ", id: " – birama ", uk: " – такт ", ja: " – 小節 ", ko: " – 마디 ", zh: " – 小节 ", sv: " – takt ", da: " – takt ", no: " – takt ", fi: " – tahti ", cs: " – takt ", ro: " – măsura ", hu: " – ütem: ", el: " – μέτρο " }[l] || " – maat ";
    const ks = pick === "range" ? Array.from({ length: +toBar.value - +fromBar.value + 1 }, (_, i) => +fromBar.value + i) : [];
    const parts = pick === "all" || pick === "apart" ? [{ url: latest.url, t: base }]
      : pick === "range" ? [{ url: pickMeasures(latest.url, ks), t: title.value.trim() ? base : base + word + barList(ks) }]
      : Array.from({ length: n }, (_, i) => ({ url: pickMeasures(latest.url, [i + 1]), t: base + word + (i + 1) }));
    const exs = parts.map(p => Object.assign({ kind: "groove", groove: query(p.url), title: p.t }, barsOf(query(p.url)) > 1 ? { apart: pick === "apart" } : {}, steps.length ? { tempos: steps } : {}));
    add.disabled = true;
    if (me) {
      try {
        // a name you typed stays; the whole sheet without one gets the module's own title ("Groove · 2 maten 4/4")
        for (const p of parts) await saveForMe(p.url, (pick === "all" || pick === "apart") && !title.value.trim() ? "" : p.t, steps, pick === "apart");
        count("practime-ds-add-me");
        toast(parts.length > 1 ? "✓ " + parts.length + " oefeningen toegevoegd aan ‘Nu oefenen’" : "✓ Toegevoegd aan ‘Nu oefenen’", 3500);
        title.value = ""; titleTouched = false; temposTouched = false;
        if (pick === "range" && ks[ks.length - 1] < n) { fromBar.value = String(ks[ks.length - 1] + 1); toBar.value = String(n); }
        update();
      } catch (err) { toast("Toevoegen mislukt: " + (err.code || err.message), 5000); }
      add.disabled = false;
      return;
    }
    try {
      const h = current();
      if (h && target.value === "current") {
        const { id, ...doc } = h;
        await saveHomework(s.id, h.id, Object.assign(doc, { exercises: h.exercises.concat(exs) }));
        h.exercises = h.exercises.concat(exs);
      } else {
        let hid = todayKey;
        for (let k = 2; s.homework.some(x => x.id === hid); k++) hid = todayKey + "-" + k;
        const doc = { date: todayKey, title: hwWord(s.lang) + dateLabel(todayKey, s.lang), notes: [], exercises: exs };
        await saveHomework(s.id, hid, doc);
        s.homework.unshift(Object.assign({ id: hid }, doc));
      }
      count("practime-ds-add-student");
      toast("✓ " + (exs.length > 1 ? exs.length + " oefeningen" : exs[0].title) + " → " + s.name, 3500);
      title.value = ""; titleTouched = false; temposTouched = false;
      if (pick === "range" && ks[ks.length - 1] < n) { fromBar.value = String(ks[ks.length - 1] + 1); toBar.value = String(n); }
      fillTarget(); target.value = "current"; update();
    } catch (err) { toast("Toevoegen lukte niet: " + (err.code || err.message), 5000); }
    add.disabled = false;
  });
  let sent = null;
  try { sent = sessionStorage.getItem("dsGroove"); sessionStorage.removeItem("dsGroove"); } catch (e) { /* none */ }
  if (sent) latest = { url: DRUMSHEET + "/?" + sent.replace(/%7C/gi, "|"), title: "" };
  fillTarget(); update();
  const frame = dsFrame = el("iframe", { class: "ds-frame", src: DRUMSHEET + "/" + (sent ? "?" + sent : ""), title: "Drumsheet", allow: "autoplay; clipboard-write" });
  app.append(el("div", { class: "ds-bar" },
    el("div", { class: "row", style: "margin:0" }, back, student, onlyMe, target),
    el("div", { class: "row" }, title, tempos, bars, range),
    el("div", { class: "row" }, add, finish, status, paste)), frame);
}

export { pickMeasures, writeScreen };
