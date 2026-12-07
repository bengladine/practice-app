import { app, el, todayKey, toast } from "../core/dom.js";
import { dateLabel, hwWord, saveHomework } from "../core/homework.js";
import { route } from "../router.js";

// ================= teacher: write grooves in Drumsheet and add them to a student's homework =================
// #/leraar/drumsheet(/<sid>): Drumsheet (drumsheet.app) full-size, with one bar on top, like the old Drumhof teacher
// page's Drumsheet tab. Drumsheet posts its current link after every change ({type: "drumsheet-groove", url, title};
// only to the pages in its js/hostMessages.js, so practime.app must be in that list); pasting a link works too.
// Each "Aan huiswerk toevoegen" adds one exercise (a groove item) to the student's newest homework, or starts a new
// one for today; you can split a sheet into bars (all together, each bar apart, or bars a–b).
const DRUMSHEET = "https://drumsheet.app";
let latest = null;   // { url, title } the last link Drumsheet sent
window.addEventListener("message", e => {
  if (e.origin !== DRUMSHEET || !e.data || e.data.type !== "drumsheet-groove") return;
  latest = { url: e.data.url, title: e.data.title || "" };
  if (onGroove) onGroove();
});
let onGroove = null;

const measureCount = url => Math.max(1, +((url.match(/[?&]Measures=(\d+)/) || [])[1]) || 1);
// only bars ks (1-based, in order) of a Drumsheet link: notes are "|bar1|bar2|…|" per instrument, Meters and Grid per bar
function pickMeasures(url, ks) {
  const q = url.indexOf("?");
  if (q < 0) return url;
  const parts = url.slice(q + 1).split("&").filter(Boolean).map(p => { const i = p.indexOf("="); return i < 0 ? [p, ""] : [p.slice(0, i), p.slice(i + 1)]; });
  const timeSig = decodeURIComponent((parts.find(([k]) => k === "TimeSig") || [, "4/4"])[1]);
  const out = [];
  for (const [key, val] of parts) {
    if (key === "Measures") { out.push([key, String(ks.length)]); continue; }
    if (key === "Meters") { const all = decodeURIComponent(val).split(/[,|]/), m = ks.map(k => all[k - 1] || timeSig); if (m.some(x => x !== timeSig)) out.push([key, m.join(",")]); continue; }
    if (key === "Grid") { const all = val.split(","); if (ks.every(k => all[k - 1])) out.push([key, ks.map(k => all[k - 1]).join(",")]); continue; }
    if (/^(H|S|K|T[1-4]|Stickings)$/.test(key)) { const bars = decodeURIComponent(val).split("|"); out.push([key, "|" + ks.map(k => bars[k] || "").join("|") + "|"]); continue; }
    out.push([key, val]);
  }
  return url.slice(0, q) + "?" + out.map(([a, b]) => a + "=" + b).join("&");
}
const barList = ks => { const r = []; ks.forEach(k => { const l = r[r.length - 1]; if (l && k === l[1] + 1) l[1] = k; else r.push([k, k]); }); return r.map(([a, b]) => a === b ? "" + a : a + "–" + b).join(", "); };
// tempo steps from the link: ~70% → ~85% → the tempo in the link, rounded to 5
const tempoSteps = url => { const t = +((url.match(/[?&]Tempo=(\d+)/) || [])[1]); if (!t) return []; const r5 = x => Math.max(30, Math.round(x / 5) * 5); return [...new Set([r5(t * 0.7), r5(t * 0.85), t])].sort((a, b) => a - b); };
const query = url => { const i = url.indexOf("?"); return (i >= 0 ? url.slice(i + 1) : url).replace(/#.*$/, ""); };

// students: the teacher's list (screens/teacher.js); homeworkForm: to finish the homework (title, notes, lesson)
function writeScreen(students, sid, homeworkForm) {
  app.className = "wide";
  const back = el("button", { class: "back small", onclick: () => { location.hash = sid ? "#/leraar/" + encodeURIComponent(sid) : "#/leraar"; } }, "← Terug");
  const student = el("select", { "aria-label": "Leerling" }, el("option", { value: "" }, "Kies leerling…"), students.map(s => el("option", { value: s.id }, s.name)));
  student.value = sid && students.some(s => s.id === sid) ? sid : "";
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
      bars.append(el("option", { value: "all" }, "alle " + n + " maten samen"), el("option", { value: "each" }, "elke maat apart (" + n + " oef.)"), el("option", { value: "range" }, "maat … t/m …"));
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
  onGroove = update;
  paste.addEventListener("change", () => { if (/[?&](H|S|K|Measures|TimeSig)=/.test(paste.value)) { latest = { url: paste.value.trim(), title: "" }; update(); paste.value = ""; } else toast("Dat is geen Drumsheet-link"); });
  bars.addEventListener("change", fillBars);
  fromBar.addEventListener("change", () => { if (+toBar.value < +fromBar.value) toBar.value = fromBar.value; });
  student.addEventListener("change", fillTarget);
  finish.addEventListener("click", () => { const s = students.find(x => x.id === student.value), h = current(); if (s && h) homeworkForm(s, h); });
  add.addEventListener("click", async () => {
    const s = students.find(x => x.id === student.value);
    if (!s) { student.focus(); return toast("Kies eerst een leerling"); }
    if (!latest) return toast("Er is nog geen groove: schrijf er een in Drumsheet");
    const steps = [...new Set(tempos.value.split(/[^\d]+/).map(Number).filter(n => n > 0))].sort((a, b) => a - b);
    const base = title.value.trim() || ({ en: "Exercise", fr: "Exercice", es: "Ejercicio", de: "Übung" }[s.lang] || "Oefening"), n = measureCount(latest.url);
    const pick = bars.hidden ? "all" : bars.value, word = { en: " – bar ", fr: " – mesure ", es: " – compás ", de: " – Takt " }[s.lang] || " – maat ";
    const ks = pick === "range" ? Array.from({ length: +toBar.value - +fromBar.value + 1 }, (_, i) => +fromBar.value + i) : [];
    const parts = pick === "all" ? [{ url: latest.url, t: base }]
      : pick === "range" ? [{ url: pickMeasures(latest.url, ks), t: title.value.trim() ? base : base + word + barList(ks) }]
      : Array.from({ length: n }, (_, i) => ({ url: pickMeasures(latest.url, [i + 1]), t: base + word + (i + 1) }));
    const exs = parts.map(p => Object.assign({ kind: "groove", groove: query(p.url), title: p.t }, steps.length ? { tempos: steps } : {}));
    add.disabled = true;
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
      toast("✓ " + (exs.length > 1 ? exs.length + " oefeningen" : exs[0].title) + " → " + s.name, 3500);
      title.value = ""; titleTouched = false; temposTouched = false;
      if (pick === "range" && ks[ks.length - 1] < n) { fromBar.value = String(ks[ks.length - 1] + 1); toBar.value = String(n); }
      fillTarget(); target.value = "current"; update();
    } catch (err) { toast("Toevoegen lukte niet: " + (err.code || err.message), 5000); }
    add.disabled = false;
  });
  fillTarget(); update();
  const frame = el("iframe", { class: "ds-frame", src: DRUMSHEET + "/", title: "Drumsheet", allow: "autoplay; clipboard-write" });
  app.append(el("div", { class: "ds-bar" },
    el("div", { class: "row", style: "margin:0" }, back, student, target),
    el("div", { class: "row" }, title, tempos, bars, range),
    el("div", { class: "row" }, add, finish, status, paste)), frame);
}

export { pickMeasures, writeScreen };
