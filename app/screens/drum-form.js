import { askDiscard, askUnsavedFiles } from "../core/ask.js";
import { el, put, rid, slug, toast } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { INSTRUMENTS, instrumentOf, myInstruments } from "../core/instruments.js";
import { MAATSOORTEN } from "../core/metronome.js";
import { deleteItem, openSongs, practiceHref, reload, secState, temposOf } from "../core/state.js";
import { fileCache, readB64, shrinkImage, store } from "../core/store.js";
import { art, cleanTrack, deezerBpm, searchSongs, suggestBox, year } from "../guitar/sheets.js";
import { partsOf } from "../guitar/tab.js";
import { drillForm } from "../modules/index.js";
import { route } from "../router.js";
import { dueRow, optRow } from "./due.js";
import { field, overlay } from "./forms.js";

// ================= "Eigen oefening" for drums =================
// One short form: a title that suggests songs while you type (a pick fills in the artist and, from Deezer, the tempo;
// no pick keeps what you typed), what you practise from (PDF/photo, a link, or a groove written in Drumsheet), and a
// start and target tempo that make the tempo ladder. The rest (end date, note, time signature) is a row each.
// Parts ("Intro", "Refrein") are added on the saved item (partsCard below), not here.

// the tempo ladder from start to target: steps of about 8 bpm, at most 6 steps
function ladder(from, to) {
  from = Math.round(+from || 0); to = Math.round(+to || 0);
  if (!to) return [];
  if (!from || from >= to) return [to];
  const n = Math.min(6, Math.max(1, Math.round((to - from) / 8)));
  return [...new Set(Array.from({ length: n + 1 }, (_, i) => Math.round(from + (to - from) * i / n)))];
}
const bpmOk = x => x >= 20 && x <= 300;

function drumSongForm(song, opts) {
  const s = song || {};
  const title = el("input", { value: s.title || "", placeholder: "bv. Back in Black of Paradiddle-groove", autocomplete: "off" });
  let artist = s.artist || "", found = { album: s.album || "", year: s.year || "", artwork: s.artwork || "", durationMs: s.durationMs || 0 };
  const foundLine = el("p", { class: "hint df-found" });
  const drawFound = (extra) => {
    foundLine.textContent = "";
    if (!artist) return;
    put(foundLine, el("span", { "data-notr": true }, artist), extra ? el("span", null, " · ") : null, extra ? el("span", null, extra) : null,
      el("button", { type: "button", class: "linkish", "aria-label": "Niet dit liedje", onclick: () => { artist = ""; found = { album: "", year: "", artwork: "", durationMs: 0 }; drawFound(); } }, icon("x", 14)));
  };
  // suggestions: songs from iTunes; the tempo from Deezer
  const titleSug = suggestBox(title, q => searchSongs(q, null), async it => {
    const t = it.value;
    title.value = cleanTrack(t.trackName); artist = t.artistName;
    found = { album: t.collectionName || "", year: year(t.releaseDate), artwork: art(t.artworkUrl100 || t.artworkUrl60, 200), durationMs: t.trackTimeMillis || 0 };
    drawFound("Tempo zoeken…");
    const b = await deezerBpm(artist, title.value);
    if (b && !target.value) { target.value = b; if (!start.value) start.value = Math.round(b * .7); drawSteps(); }
    drawFound(b ? "Tempo " + b + " bpm (Deezer)" : "");
  });

  // the instrument: only when you play more than one
  const instr = el("select");
  Object.entries(INSTRUMENTS).filter(([k]) => myInstruments().includes(k) || k === s.instrument)
    .forEach(([k, v]) => instr.append(el("option", { value: k, selected: k === (song ? instrumentOf(song) : "drums") }, v.name)));

  // what you practise from: files, a link, a groove
  let files = (s.files || []).slice();
  const added = [], removed = [];
  const flist = el("div", { class: "df-files" });
  const video = el("input", { value: s.video || "", type: "url", placeholder: "https://…", "aria-label": "Link" });
  let linkOpen = !!s.video;
  const linkRow = el("div", { class: "df-link" });
  const drawLink = () => { linkRow.textContent = ""; if (linkOpen) put(linkRow, icon("link", 18), video,
    el("button", { type: "button", class: "icon-btn ghost", "aria-label": "Link weghalen", onclick: () => { video.value = ""; linkOpen = false; drawLink(); } }, icon("x", 16))); };
  const drawFiles = () => {
    flist.textContent = "";
    files.concat(added).forEach(x => flist.append(el("div", { class: "df-file" }, icon("file", 18),
      el("span", { class: "grow" }, x.name + " · " + Math.max(1, Math.round(x.size / 1024)) + " kB"),
      el("button", { type: "button", class: "icon-btn ghost", "aria-label": "Weghalen", onclick: () => {
        if (added.includes(x)) added.splice(added.indexOf(x), 1);
        else { files = files.filter(y => y !== x); removed.push(x); }
        drawFiles();
      } }, icon("x", 16)))));
  };
  const picker = el("input", { type: "file", accept: "application/pdf,image/*", multiple: true, style: "display:none" });
  picker.onchange = async () => {
    for (const file of picker.files) {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      if (!isPdf && !/^image\//.test(file.type)) { toast(file.name + ": alleen PDF of foto"); continue; }
      const blob = isPdf ? file : await shrinkImage(file);
      if (blob.size > 15 * 1024 * 1024) { toast(file.name + " is te groot (max 15 MB)"); continue; }
      added.push({ id: rid() + rid(), name: file.name, mime: isPdf ? "application/pdf" : (blob.type || file.type), size: blob.size, blob });
    }
    picker.value = ""; drawFiles();
  };
  drawFiles(); drawLink();
  // a groove is its own kind of item (modules/groove.js): this form makes way for the Drumsheet editor
  const grooveBtn = song ? null : el("button", { type: "button", onclick: async () => {
    if (!(await unsaved())) return;
    ov.remove(); drillForm("groove", { _new: true, name: title.value.trim() }, "drums");
  } }, icon("edit", 18), "Schrijf een groove in Drumsheet");

  // tempo: start → target makes the steps; "Stappen aanpassen" to type them yourself
  const first = partsOf(s)[0];
  const was = s.id ? (Array.isArray(s.tempos) && s.tempos.length ? s.tempos : temposOf(s, first.key)) : [];
  const start = el("input", { value: was.length > 1 ? was[0] : "", inputmode: "numeric", placeholder: "bv. 70" });
  const target = el("input", { value: was.length ? was[was.length - 1] : (s.bpm || ""), inputmode: "numeric", placeholder: "bv. 100" });
  const stepsIn = el("input", { value: was.join(", "), inputmode: "numeric", "aria-label": "Stappen (bpm)" });
  let ownSteps = false;
  const stepsLine = el("span", { class: "hint" });
  const own = () => stepsIn.value.split(/[^0-9]+/).map(Number).filter(bpmOk);
  const steps = () => ownSteps ? own() : ladder(start.value, target.value);
  const drawSteps = () => { if (!ownSteps) stepsIn.value = steps().join(", "); stepsLine.textContent = ""; if (steps().length) put(stepsLine, el("span", null, "Stappen:"), " " + steps().join(" · ")); else put(stepsLine, el("span", null, "Stappen")); };
  start.oninput = target.oninput = drawSteps;
  stepsIn.oninput = drawSteps;
  const stepsBox = el("div", { hidden: true }, field("Stappen (bpm)", stepsIn, "Gescheiden door komma's, bv. 70, 80, 90"));
  const stepsBtn = el("button", { type: "button", class: "icon-btn ghost df-steps-btn", title: "Stappen aanpassen", "aria-label": "Stappen aanpassen", onclick: () => { ownSteps = true; stepsBox.hidden = false; stepsBtn.hidden = true; stepsIn.focus(); } }, icon("edit", 16));
  let taps = [];
  const tapBtn = el("button", { type: "button", class: "df-tap", onclick: () => {
    const now = performance.now();
    taps = taps.filter(t => now - t < 2500).concat(now);
    if (taps.length >= 3) {
      const iv = taps.slice(1).map((t, i) => t - taps[i]).slice(-6), avg = iv.reduce((a, b) => a + b, 0) / iv.length;
      target.value = Math.round(60000 / avg); drawSteps();
    }
    tapLbl.textContent = taps.length < 3 ? "Tik mee (" + taps.length + ")" : "Tik verder";
  } }, icon("tap", 18));
  const tapLbl = el("span", null, "Tik mee");
  tapBtn.append(tapLbl);
  drawSteps();

  // the rest: a row each, with its value; a tap opens it (screens/due.js)
  const due = dueRow(s);
  const notes = el("input", { value: s.notes || "", placeholder: "bv. let op de crash in maat 4", "aria-label": "Notitie" });
  const noteRow = optRow("file", "Notitie", notes);
  const maat = el("select", { "aria-label": "Maatsoort" });
  MAATSOORTEN.forEach(m => maat.append(el("option", { value: m, selected: m === (s.maat || "4/4") }, m)));
  const maatRow = optRow("metronome", "Maatsoort", maat);
  const drawRows = () => { noteRow.val(el("span", { "data-notr": "" }, notes.value.trim())); maatRow.val(el("span", { "data-notr": "" }, maat.value)); };
  notes.oninput = maat.onchange = drawRows;
  drawRows();

  const saveBtn = el("button", { class: "primary df-save" }, "Opslaan");
  const save = async () => {
    if (!title.value.trim()) { title.focus(); return toast("Geef het een titel"); }
    const t = steps();
    if (target.value && !bpmOk(+target.value)) { target.focus(); return toast("Doeltempo tussen 20 en 300 bpm"); }
    const when = due.read();
    if (!when) return;
    saveBtn.disabled = true;
    const id = s.id || slug(artist + "-" + title.value).slice(0, 40) + "-" + rid().slice(0, 4);
    try {
      for (let i = 0; i < added.length; i++) {
        const x = added[i];
        saveBtn.textContent = "Uploaden " + (i + 1) + "/" + added.length + "…";
        await store.putFile(x.id, { name: x.name, mime: x.mime, size: x.size, item: id }, await readB64(x.blob),
          p => { saveBtn.textContent = "Uploaden " + (i + 1) + "/" + added.length + " · " + Math.round(p * 100) + "%"; });
        files.push({ id: x.id, name: x.name, mime: x.mime, size: x.size });
      }
      added.length = 0;
      saveBtn.textContent = "Opslaan…";
      // a song when you picked one (it has an artist), otherwise an exercise
      const data = {
        kind: artist ? "liedje" : "oefening", instrument: instr.value, artist, title: title.value.trim(),
        bpm: t.length ? t[t.length - 1] : null, tempos: t, maat: maat.value, video: linkOpen ? video.value.trim() : "",
        notes: notes.value.trim(), files, updated: Date.now(),
        album: found.album, year: found.year, artwork: found.artwork, durationMs: found.durationMs
      };
      Object.assign(data, when);
      if (!s.id) { data.created = Date.now(); data.sections = { geheel: { pin: true } }; }
      await store.saveSong(id, data);
      for (const x of removed) { delete fileCache[x.id]; await store.deleteFile(x.id).catch(e => console.warn(e)); }
      openSongs.add(id); ov.remove(); await reload();
      toast(s.id ? "Opgeslagen" : "Toegevoegd aan ‘Nu oefenen’");
      if (!s.id && opts && opts.onSaved) opts.onSaved(id);
    } catch (e) {
      saveBtn.disabled = false; saveBtn.textContent = "Opslaan";
      toast("Opslaan mislukt: " + (e.code || e.message), 4000);
    }
  };
  saveBtn.onclick = save;
  const unsaved = () => !added.length || askUnsavedFiles();
  const ov = overlay(song ? "Bewerken" : "Eigen oefening",
    field("Titel", title),
    foundLine,
    instr.options.length > 1 ? field("Instrument", instr) : null,
    el("p", { class: "add-lbl" }, "Bijlage"),
    el("div", { class: "row df-attach" },
      el("button", { type: "button", onclick: () => picker.click() }, icon("file", 18), "PDF/foto"),
      el("button", { type: "button", onclick: () => { linkOpen = true; drawLink(); video.focus(); } }, icon("link", 18), "Link"),
      grooveBtn, picker),
    flist, linkRow,
    el("div", { class: "df-tempo" }, field("Starttempo", start), field("Doeltempo", target), tapBtn),
    el("p", { class: "df-steps" }, stepsLine, " ", stepsBtn),
    stepsBox,
    el("div", { class: "set-list opt-list" }, due.node, noteRow.node, maatRow.node),
    el("div", { class: "row df-foot" }, saveBtn,
      song ? el("button", { class: "ghost", style: "margin-inline-start:auto;color:#b3261e", onclick: async () => { if (await deleteItem(s)) ov.remove(); } }, "🗑 Verwijderen") : null));
  ov.classList.add("drum-form");
  ov.canClose = () => added.length ? unsaved() : !ov.isDirty() || askDiscard();
  if (!song) title.focus();
  return { ov, titleSug };
}

// On a saved song or exercise (drums): "Onderdelen toevoegen". The parts are a list of names on the item (item.parts);
// partsOf() (guitar/tab.js) makes them parts next to the whole song, each with its own tempo ladder.
function partsCard(song) {
  const box = el("div", { class: "card df-parts" });
  const has = (song.parts || []).length;
  const closed = () => {
    box.textContent = "";
    put(box, has ? el("p", { class: "df-parts-h" }, "Onderdelen") : el("p", { class: "hint", style: "margin:0 0 10px" }, song.kind === "oefening" ? "Nu oefen je heel de oefening. Oefen je een stuk apart?" : "Nu oefen je heel het liedje. Oefen je een stuk apart?"),
      has ? el("div", { class: "set-list df-part-links" }, partsOf(song).slice(1).map(sec => el("a", { class: "set-row", href: practiceHref(song, sec) },
        el("span", { class: "grow" }, sec.title), secState(song, sec.key).done ? icon("check", 16) : null, icon("right", 18)))) : null,
      el("button", { type: "button", onclick: open }, icon(has ? "edit" : "plus", 18), has ? "Onderdelen aanpassen" : "Onderdelen toevoegen"));
  };
  const open = () => {
    box.textContent = "";
    const list = el("div", { class: "df-part-list" });
    const add = v => {
      const i = el("input", { value: v || "", placeholder: "bv. Couplet", "aria-label": "Onderdeel" });
      i.oninput = () => { const all = list.querySelectorAll("input"); if (all[all.length - 1].value.trim()) add(""); };
      list.append(i);
      return i;
    };
    (song.parts || []).forEach(add);
    const last = add("");
    put(box, el("p", { class: "df-parts-h" }, "Onderdelen"), list,
      el("p", { class: "hint" }, "Elk onderdeel krijgt een eigen tempo-trap. Leeg laten om er een weg te halen."),
      el("div", { class: "row" },
        el("button", { class: "primary", onclick: async () => {
          const parts = [...new Set([...list.querySelectorAll("input")].map(i => i.value.trim()).filter(Boolean))].slice(0, 20);
          // a new part goes on "Nu oefenen" right away
          const before = new Set(partsOf(song).map(x => x.key)), sections = Object.assign({}, song.sections);
          partsOf(Object.assign({}, song, { parts })).forEach(x => { if (!before.has(x.key)) sections[x.key] = Object.assign({}, sections[x.key], { pin: true }); });
          await store.saveSong(song.id, { parts, sections, updated: Date.now() });
          await reload(); route();
        } }, "Bewaren"),
        el("button", { onclick: closed }, "Annuleren")));
    last.focus();
  };
  closed();
  return box;
}

export { drumSongForm, ladder, partsCard };
