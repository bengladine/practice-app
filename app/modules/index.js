import { setHearing } from "../core/backing.js";
import { dueRow } from "../screens/due.js";
import { el, put, rid, slug, toast } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { INSTRUMENTS, instrumentOf, myInstruments } from "../core/instruments.js";
import { deleteItem, practiceHref, reload, secState, setSec } from "../core/state.js";
import { store } from "../core/store.js";
import { isOwnerUser } from "../core/library.js";
import { stopMetronome } from "../core/metronome.js";
import { loadStrings } from "../guitar/sound.js";
import { loadKeys } from "../piano/sound.js";
import { partsOf } from "../guitar/tab.js";
import { overlay } from "../screens/forms.js";
import { accompanyModule } from "./accompany.js";
import { basslineModule } from "./bassline.js";
import { ukeChordsModule } from "./uke-chords.js";
import { celloScaleModule } from "./cello-scale.js";
import { bowingModule } from "./bowing.js";
import { strumModule } from "./strum.js";
import { chordsModule } from "./chords.js";
import { earModule } from "./ear.js";
import { grooveModule } from "./groove.js";
import { improviseModule } from "./improvise.js";
import { isJam, jamModule } from "./jam.js";
import { independenceModule } from "./independence.js";
import { noteFinderModule } from "./note-finder.js";
import { noteReadingModule } from "./note-reading.js";
import { pedalModule } from "./pedal.js";
import { pianoChordsModule } from "./piano-chords.js";
import { pianoScaleModule } from "./piano-scale.js";
import { pitchMatchModule } from "./pitch-match.js";
import { polyrhythmModule } from "./polyrhythm.js";
import { readingModule } from "./reading.js";
import { rudimentModule } from "./rudiment.js";
import { scaleModule } from "./scale.js";
import { sightReadingModule } from "./sight-reading.js";
import { timingModule } from "./timing.js";
import { warmupModule } from "./warmup.js";

// ================= modules =================
// A module is one kind of practice item. Every module has the same shape:
//   id            stable name ("scale")
//   instrument    "guitar", "drums", … (core/instruments.js): the list only shows it for that instrument
//   instruments   optional: a module shared by several instruments (["piano", "organ"]); the item then stores
//                 its own `instrument` (chosen in the form), and the module picks its sound from it
//   aliases       optional: old kinds that are now this module, with their instrument ({ "gehoor-piano": "piano" })
//   kind          what is stored in the item ("toonladder"; kept from the guitar app's data)
//   addLabel      the button on the list that makes a new one
//   formName      shown in the form title ("Nieuw: toonladder")
//   emptyMessage  shown when the form can't be saved yet
//   title(config)          → the item's title
//   practice(item, part)   → { cards, after?, play(bpm, button), playLabel, hint } for the practice screen; optional:
//                          meter ({ bar: beats, triplets: true (swung) / "all" (6/8 counted in big beats) }: which drum grooves fit, else 4/4),
//                          own (true = the app can play the exercise's notes itself: then "Jij speelt" is a choice; ask ownOn(); ownStart: on to begin with),
//                          clickOn (false = no metronome to start with), groove() (a drum exercise: what it plays now, a Drumsheet
//                          query), noGroove (true = none of these switches): screens/play-along.js
//   preview(item)          → element shown in the item's row on the list
//   form(item, preview)    → { content: [elements], read() → config, or null if not valid yet }
//   onEdit(old, config)    optional: adjust stored progress when an edit changes what it means
//   icon, kicker(item)     the mark and the small label above the title on the list
//   unit                   "bpm" (default) or "s" when the ladder counts seconds instead of tempo
//   listen                 optional: true = the form has "▶ Beluister", which plays what you have chosen so far; a function
//                          (item) => item changes what it plays. Not for quizzes and the microphone (nothing to play
//                          before you start) or for drums (the Drumsheet preview in those forms has its own ▶)
//   defaultTempos(item)    optional: the ladder for a new item (default 60 · 80 · 100 bpm)
// Modules don't touch Firebase: saving, pinning and the list are done here and in the core.
// Jammen (modules/jam.js) is being tried out: only the owner sees it, everyone else keeps Improviseren. An exercise that
// was made with it (given as homework, say) opens in it for everyone. To open it for all: put jamModule in MODULES,
// and remove improvise.js, jamOn and jamOrImprovise (and add the fields to the prompt in agent/lib.mjs).
const jamOn = () => isOwnerUser();
const jamOrImprovise = {};
for (const k of Object.keys(jamModule)) Object.defineProperty(jamOrImprovise, k, { enumerable: true, get() {
  if (typeof jamModule[k] !== "function") return (jamOn() ? jamModule : improviseModule)[k];
  return (item, ...more) => { const m = jamOn() || isJam(item) ? jamModule : improviseModule; return m[k] && m[k](item, ...more); };
} });
const MODULES = [scaleModule, chordsModule, ukeChordsModule, strumModule, noteFinderModule, basslineModule, earModule, grooveModule, rudimentModule, polyrhythmModule, independenceModule, readingModule, timingModule, pianoScaleModule, pianoChordsModule, jamOrImprovise, noteReadingModule, sightReadingModule, accompanyModule, pedalModule, warmupModule, pitchMatchModule, celloScaleModule, bowingModule];
const moduleOf = kind => MODULES.find(m => m.kind === kind || (m.aliases && m.aliases[kind]));
const instrumentsOf = m => m.instruments || [m.instrument];
const isDrill = s => !!moduleOf(s.kind);
const drillTitle = d => moduleOf(d.kind).title(d);
const unitOf = item => (moduleOf(item.kind) || {}).unit || "bpm";
// Practice screen content for a module item. Returns cards + what the ▶ tempo buttons do.
const drillCards = (item, sec) => {
  // the recorded notes (guitar/sound.js, piano/sound.js), ready by the first ▶; the cello's load in its own exercises
  const ins = instrumentOf(item);
  if (["piano", "organ"].includes(ins)) loadKeys(ins);
  else if (ins === "voice" || ins === "bass") loadKeys("piano");   // the voice hears a piano; the bass line has piano chords
  if (["guitar", "bass", "ukulele"].includes(ins)) loadStrings(ins);
  return moduleOf(item.kind).practice(item, sec);
};
// a <select> from [[value, text], ...]
const sel = (opts, val) => { const x = el("select"); opts.forEach(([v, t]) => x.append(el("option", { value: v, selected: v === val }, t))); return x; };

// List view of a drill (inside its row)
function drillView(item) {
  const body = el("div", { class: "song-body" });
  const sec = partsOf(item)[0], st = secState(item, sec.key);
  const preview = moduleOf(item.kind).preview(item);
  put(body, el("div", { class: "fb-wrap" }, preview),
    el("div", { class: "row" },
      el("a", { class: "btn small primary", href: practiceHref(item, sec) }, "▶ Oefen"),
      el("button", { class: "small" + (st.pin ? " pin-on" : ""), onclick: () => setSec(item, sec.key, { pin: !st.pin, done: st.pin ? st.done : false }) },
        st.pin ? "📌 Aan het oefenen" : "📌 Vastzetten"),
      el("button", { class: "small", onclick: () => drillForm(item.kind, item) }, "✏️ Bewerken"),
      el("button", { class: "small ghost del-btn", title: "Verwijderen", "aria-label": "Verwijderen", onclick: () => deleteItem(item) }, "🗑")));
  return body;
}


// New / edit a module item
// ins: the instrument a new item is for (the tab you're on); a shared module asks when you play more than one of its
function drillForm(kind, item, ins) {
  const s = item || {}, m = moduleOf(kind);
  const preview = el("div", { class: "fb-wrap", style: "margin:4px 0 12px" });
  const list = instrumentsOf(m), mine = list.filter(k => myInstruments().includes(k));
  // ask: the instrument picker is already showing (the form was opened again for another instrument, below)
  const asked = item && item._ask, start = item && !item._new ? instrumentOf(item) : list.includes(ins) ? ins : (mine[0] || list[0]);
  // the form gets the instrument: a module like the scale offers the tunings of that instrument (guitar / bass)
  const { content, read } = m.form(s, preview, start);
  let insSel = null, close = () => {};
  // ask only when it isn't clear: editing, or a new one from "Alles" while you play more than one of its instruments
  // editing: the instruments you play (and the item's own), so a guitarist isn't asked "guitar or bass?"
  const choices = item && !item._new ? list.filter(k => mine.includes(k) || k === start) : mine;
  if (m.instruments && choices.length > 1 && (asked || (item && !item._new) || !list.includes(ins))) {
    insSel = el("select");
    choices.forEach(k => insSel.append(el("option", { value: k, selected: k === start }, INSTRUMENTS[k].name)));
    content.unshift(el("label", { class: "field" }, "Voor", insSel));
    // guitar ↔ bass changes what the form offers (tunings, strings): open it again for the other instrument
    if (m.byInstrument) insSel.onchange = () => {
      const now = Object.assign({}, s, read() || {}, due.read() || {}, { instrument: insSel.value, tuning: undefined, _ask: true, _new: !item || !!item._new });
      close(); drillForm(kind, now, insSel.value);
    };
  }
  const due = dueRow(s);
  const save = async () => {
    const d = read(), when = d && due.read();
    if (!d) return toast(m.emptyMessage);
    if (!when) return;
    const data = Object.assign({ kind: m.kind, updated: Date.now() }, d, when);
    delete data._ask; delete data._new;
    if (m.instruments) data.instrument = insSel ? insSel.value : start;
    // a title that isn't the module's own (one from the library) stays when you edit it
    // (unless you gave it a new name in the form)
    const keep = s.id && s.title && s.title !== drillTitle(s) && (data.name || "") === (s.name || "");
    data.title = keep ? s.title : drillTitle(data);
    const id = s.id || slug(data.title).slice(0, 40) + "-" + rid().slice(0, 4);
    if (!s.id) { data.created = Date.now(); data.sections = { main: { pin: true } }; }
    else if (m.onEdit) m.onEdit(s, data);
    try { await store.saveSong(id, data); close(); await reload(); toast(s.id ? "Opgeslagen" : "Toegevoegd aan ‘Nu oefenen’"); }
    catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
  };
  const del = async () => { if (await deleteItem(s)) close(); };

  const editing = !!(item && !item._new);
  const saveBtn = el("button", { class: "primary", onclick: save }, editing ? "Opslaan" : "📌 Oefenen");
  const delBtn = editing ? el("button", { class: "ghost", style: "margin-inline-start:auto;color:#b3261e", onclick: del }, "🗑 Verwijderen") : null;
  const dates = el("div", { class: "set-list opt-list" }, due.node), title = (editing ? "Bewerken: " : "Nieuw: ") + m.formName;
  if (!m.listen) {
    const ov = overlay(title, ...content, dates, el("div", { class: "row" }, saveBtn, el("button", { onclick: () => ov.remove() }, "Annuleren"), delBtn));
    close = () => ov.remove();
    return;
  }
  // with "▶ Beluister": it and Save stay in view at the bottom, however long the form is; × at the top closes it
  let playing = false;
  const hear = el("button", { type: "button", class: "form-hear" });
  const drawHear = on => { playing = on; setHearing(on); hear.textContent = ""; hear.append(icon(on ? "stop" : "play", 18), el("span", null, on ? "Stop" : "Beluister")); };
  const hush = () => { if (playing) stopMetronome(); };
  hear.onclick = () => {
    if (playing) return hush();
    const d = read();
    if (!d) return toast(m.emptyMessage);
    // viewOnly: a practice screen that keeps something (a piece's seed) must not save it: this item doesn't exist yet
    let it = Object.assign({ kind: m.kind, sections: {}, viewOnly: true }, d, m.instruments ? { instrument: insSel ? insSel.value : start } : {});
    if (typeof m.listen === "function") it = m.listen(it);
    stopMetronome();   // first: what still plays switches its own button off
    // the tempo you filled in, else the middle step of the ladder
    const tempos = m.defaultTempos ? m.defaultTempos(it) : [60, 80, 100];
    // the module's own ▶; it switches its button on and off by the class "on"
    m.practice(it, { key: "main" }).play(+it.bpm || tempos[Math.floor(tempos.length / 2)], { classList: { add: () => drawHear(true), remove: () => drawHear(false) } });
  };
  drawHear(false);
  const body = el("div", null, content);
  // changed something: what you hear is no longer what you chose
  ["input", "change", "click"].forEach(t => body.addEventListener(t, e => { if (t !== "click" || e.target.closest("button")) hush(); }, true));
  const ov = overlay(title, el("button", { type: "button", class: "sheet-info sheet-close-x", "aria-label": "Annuleren", title: "Annuleren", onclick: () => ov.dismiss() }, icon("x", 22)),
    body, dates, delBtn ? el("div", { class: "row" }, delBtn) : null, el("div", { class: "form-bar" }, saveBtn, hear));
  const gone = ov.remove.bind(ov);
  ov.remove = () => { hush(); gone(); };
  close = () => ov.remove();
}

export { MODULES, drillCards, drillForm, drillTitle, drillView, instrumentsOf, isDrill, jamOn, moduleOf, sel, unitOf };
