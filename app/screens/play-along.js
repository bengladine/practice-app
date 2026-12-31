import { drumsOut, hush, setBacking, setBackingVolume, volume } from "../core/backing.js";
import { startBand } from "../core/band.js";
import { el, prefs, savePrefs, toast } from "../core/dom.js";
import { drum, loadDrums } from "../core/drums.js";
import { icon } from "../core/icons.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { beatMissing, maatOf, meterOf, metro, metroForm, metroOpts, stopMetronome } from "../core/metronome.js";
import { hushRiff, loadRiff, riffAt, riffBeat, riffVolume, setRiffVolume } from "../core/riff-audio.js";
import { defaultTempos, secState, setSec } from "../core/state.js";
import { click } from "../guitar/sound.js";
import { beatOf, fits, groovesFor, mainMeter, readBeat } from "../modules/beat-data.js";
import { comesOut, fitOf } from "../modules/bars.js";
import { moduleOf } from "../modules/index.js";
import { pickBeat } from "../modules/jam.js";
import { RIFFS, riffFits, riffMeter, riffOk } from "../modules/riff-data.js";
import { ask } from "../core/ask.js";
import { addRiff, dropRiffFiles, riffInfo, writeRiff } from "./riffs.js";
import { libraryVisible } from "../core/library.js";
import { shareRiff } from "./library.js";

// ================= "Wat speelt mee" on the practice screen: metronome, drums and the exercise's own notes, each on or off =================
// One row of switches in the tempo card; the ⚙ next to them opens what goes with it (which groove or riff, how loud, the
// metronome's options). By default the metronome, and in a drum exercise the drums too. They work while it plays. Kept per exercise in secState .along { click, drums, own, beat, name }; how loud the drums are, and the
// groove you used last (the first choice elsewhere), per device in prefs.
// Riffs (screens/riffs.js, modules/riff-data.js): a list per exercise, secState .riffs; one of them plays (.along.riff on or
// off, .along.pick its id). tempos: the ladder, bpm(): the step you work on.
// meter: which grooves fit (beat-data.js fits). own: the app can play the exercise's notes itself (a scale, a bass line);
// off = you play (ownStart: on to begin with). groove() → the query of a drum exercise: then the drums are that groove, and play(t, btn, done) plays it here, in
// the app (core/band.js), so it can be the metronome alone. Drumsheet's own ▶ in the notation still works; one stops the other.
let band = false;             // a drum exercise plays here now
window.addEventListener("groove-play", e => { if (band && e.detail.playing && !e.detail.app) stopMetronome(); });

// can something play along with this exercise? Not with jamming, the games on time, or an exercise that listens to your timing
const alongFits = drill => !drill || !(drill.free || drill.noGroove || drill.unit === "s" || (drill.tempoOnly && !drill.groove));
// the meter riffs must have to fit here (null: none do), and k: how many of their beats go in one beat of the ladder (a 6/8
// groove counts quarter notes). bar: chords that change every 1, 2 or 8 beats are still in bars of 4
function riffRoom({ meter = {}, own = false, groove = null, whole = groove }) {
  const bar = own && !meter.triplets && [1, 2, 8].includes(meter.bar) ? 4 : meter.bar || 4;
  // a groove with a few other bars in it (a song with a bar of 2/4): the meter of most bars; the riff keeps to its bar lines
  const gm = groove ? mainMeter(whole()) : null;
  const rm = gm ? { count: gm.count, unit: gm.unit === 8 ? 8 : 4 }
    : riffMeter({ bar, unit: meter.unit, triplets: meter.triplets });
  return { bar, rm, k: groove && rm ? rm.unit / 4 : 1, same: !gm || gm.same };
}
// how the riff lies over the bars of the drums: two rows of blocks (the one you hear lit), and what that means in words.
// bars(): { apart, bars } (modules/groove.js); draw(riff, at): at = the bar you hear, counted from the start
function riffFit(bars) {
  const box = el("div", { class: "riff-fit", hidden: true });
  const draw = (r, at = -1) => {
    const b = r && bars && bars();
    box.hidden = !b || !(b.apart || b.bars.length > 1);
    if (box.hidden) return;
    const f = fitOf({ apart: b.apart, bars: b.bars, riff: r.bars, at }), D = b.bars.length;
    const block = (text, on, n, notr) => el("span", { class: on ? "on" : "", style: "flex:" + n, "data-notr": notr ? "" : null }, text);
    box.textContent = "";
    // a long song: only the words
    if (f.drums.length <= 8) box.append(el("div", { class: "riff-fit-rows", "aria-hidden": "true" },
      el("b", null, "Drums"), el("div", null, f.drums.map(d => block(String(d.n), d.on, 1, true))),
      el("b", null, "Riff"), el("div", null, f.riff.map(x => block(x.whole ? "Hele riff" : "", x.on, x.bars)))));
    box.append(el("p", { class: "hint" }, b.apart ? "Beat " + b.bars[0] + " herhaalt, de riff speelt helemaal door."
      : D % r.bars && r.bars % D ? "De riff is " + r.bars + " maten en de drums " + D + ": pas na " + f.again + " maten beginnen ze weer samen." : "De riff en de drums komen precies samen uit."));
  };
  return { box, draw };
}
// what the riff screens need to add one to an exercise that isn't open here (homework, screens/teacher.js), or null
function riffStage(item) {
  const it = Object.assign({}, item, { id: "riff-stage", viewOnly: true, sections: {} }), m = moduleOf(it.kind);
  let drill = null;
  // something in it that this version can't draw: its groove, or its meter, is enough here
  try { if (m) drill = m.practice(it, { key: "main" }); } catch (e) { console.warn("riff:", e); if (it.groove) drill = { groove: () => it.groove }; }
  if (!alongFits(drill)) return null;
  const meter = maatOf(it, "main"), o = drill || { meter: { bar: meterOf(meter).bar, unit: /\/8$/.test(meter) ? 8 : 4 } };
  const { rm, k, same } = riffRoom(o);
  if (!rm) return null;
  const tempos = item.tempos && item.tempos.length ? item.tempos : m ? defaultTempos(it) : [80];
  const beat = o.groove ? (same ? o.groove() : null) : (groovesFor(o.meter || {})[0] || {}).groove || null;
  return { meter: rm, k, bpm: tempos[Math.floor((tempos.length - 1) / 2)], beat: beat && readBeat(beat).length ? beat : null };
}

// given: riffs the teacher sent with it (always there, not to change); one that doesn't come out with the bars that play can't be
// switched on, unless the teacher says so (anyway). add: you may add your own
function playAlong(item, key, { meter = {}, own = false, ownStart = false, groove = null, whole = groove, bars: barsNow = null, watch = null, clickOn = true, tempos = [80], bpm = () => tempos[0], given = [], anyway = false, add: mayAdd = true }) {
  const box = el("div", { class: "along" });
  const saved = secState(item, key), old = saved.groove || {};      // .groove: the Groove switch this replaced
  const s = Object.assign({ click: !!groove || (!old.on && clickOn), drums: !!groove || !!old.on, own: ownStart, riff: false, beat: old.beat || "", name: old.name || "" }, saved.along);
  // the grooves to choose from (not in a drum exercise: that is the groove)
  const list = groove ? [] : groovesFor(meter), last = prefs.grooveLast || {};
  const ok = b => typeof b === "string" && b && fits(b, meter);
  if (list.length && !ok(s.beat)) Object.assign(s, ok(last.beat) && !meter.triplets ? { beat: last.beat, name: last.name || "" } : { beat: list[0].groove, name: "" });
  const canDrum = groove ? readBeat(whole()).length > 0 : list.length > 0;
  if (!canDrum) s.drums = false;
  const { bar, rm, k, same } = riffRoom({ meter, own, groove, whole });
  let riffs = (saved.riffs || []).filter(riffOk);
  const usable = () => given.concat(riffs).filter(r => riffFits(r, rm)), riff = () => usable().find(r => r.id === s.pick) || usable()[0] || null;
  const blocked = r => !!r && !anyway && !!barsNow && given.includes(r) && !comesOut(barsNow(), r.bars);
  const riffOn = () => { const r = s.riff && riff(); return r && !blocked(r) ? r : null; };
  const nameOf = () => (beatOf(s.beat) || { name: s.name || "Groove" }).name;
  const mine = [];                      // from the library: not in the list

  const ins = INSTRUMENTS[instrumentOf(item)] || INSTRUMENTS.guitar;
  const tiles = [["click", "Metronoom", "metronome"], canDrum ? ["drums", "Drums", "drum"] : null, own ? ["own", ins.name, ins.ic] : null, rm && (mayAdd || usable().length) ? ["riff", "Riff", "i-bass"] : null].filter(Boolean);
  const head = el("button", { type: "button", class: "along-head", title: "Opties", "aria-label": "Opties", "aria-expanded": "false", onclick: () => { more.hidden = !more.hidden; head.setAttribute("aria-expanded", String(!more.hidden)); } }, icon("settings", 22));
  const row = el("div", { class: "along-tiles", role: "group", "aria-label": "Wat speelt mee" });
  const chips = el("div", { class: "jam-beats", role: "group", "aria-label": "Groove" });
  const vol = el("input", { type: "range", min: 0, max: 1, step: .05, value: volume(), class: "mtr-slider", "aria-label": "Volume",
    oninput: () => setBackingVolume(+vol.value), onchange: savePrefs });
  const drumSet = el("div", { class: "along-drums" }, el("label", { class: "groove-vol" }, el("b", null, "Drums"), icon("volume", 16), vol), list.length ? chips : null);
  const riffChips = el("div", { class: "jam-beats", role: "group", "aria-label": "Riff" }), riffBox = el("div");
  const riffVol = el("input", { type: "range", min: 0, max: 1, step: .05, value: riffVolume(), class: "mtr-slider", "aria-label": "Volume",
    oninput: () => { setRiffVolume(+riffVol.value); }, onchange: savePrefs });
  const riffSet = el("div", { class: "along-drums" }, el("label", { class: "groove-vol" }, el("b", null, "Riff"), icon("volume", 16), riffVol), riffChips, riffBox);
  const lies = riffFit(barsNow);
  // how they lie over each other: only when they don't come out together
  const drawFit = n => { const r = riffOn(); lies.draw(r, n); if (r && barsNow && comesOut(barsNow(), r.bars)) lies.box.hidden = true; };
  const why = el("p", { class: "hint", hidden: true });
  const more = el("div", { class: "along-more", hidden: true }, drumSet, riffSet, lies.box, why,
    el("button", { type: "button", class: "small ghost along-opts", onclick: metroForm }, icon("settings", 18), "Metronoomopties"));
  box.append(el("div", { class: "along-bar" }, row, head), more);
  if (watch) watch(() => { if (blocked(riff())) hushRiff(); show(); });

  const show = () => {
    const now = riff(), no = blocked(now), isOn = k => k === "riff" ? !!riffOn() : !!s[k];
    if (!now) s.riff = false;
    row.textContent = "";
    tiles.forEach(([k, name, ic]) => row.append(el("button", { type: "button", class: "along-tile", "aria-pressed": String(isOn(k)), onclick: () => { if (k === "riff" && !now) return add(); if (k === "riff" && no) return toast(why.textContent, 4000); s[k] = !s[k]; if (k === "drums" && !s.drums) hush(); if (k === "riff" && !s.riff) hushRiff(); changed(); row.querySelector('[data-k="' + k + '"]').focus(); }, "data-k": k },
      icon(k === "riff" && !now ? "plus" : ic, 16), el("b", null, name), k === "riff" && no ? el("small", null, "Past niet") : null)));
    drumSet.hidden = !s.drums;
    why.hidden = !no;
    why.textContent = no ? "Deze riff komt niet gelijk uit met de maten die je nu speelt. Kies andere maten om hem aan te zetten." : "";
    // another riff may fit: those stay to choose from. Your own can be changed while they're off
    riffSet.hidden = !now || !(mayAdd || (no ? usable().length > 1 : s.riff));
    if (!riffSet.hidden) drawRiffs(now);
    // one riff to choose from, and none to add: no list of one
    riffChips.hidden = !mayAdd && usable().length < 2;
    drawFit();
    setBacking(box, { click: s.click, own: own ? s.own : true, drums: s.drums && !groove ? s.beat : null, riff: s.riff && !groove ? now : null, bar });
    if (s.drums) loadDrums();
  };
  const changed = () => {
    show();
    if (s.drums && !groove) { prefs.grooveLast = { beat: s.beat, name: s.name }; savePrefs(); }
    setSec(item, key, { along: Object.assign({}, s) }, true);
  };
  // ---- riffs ----
  const setRiffs = list => { riffs = list; setSec(item, key, { riffs }, true); };
  const ctx = () => ({ meter: rm, bpm: bpm(), k, beat: groove ? (canDrum && same ? groove() : null) : list.length ? s.beat : null, add: r => {
    // the same one again (or changed in the editor): in its place
    setRiffs(riffs.some(x => x.id === r.id) ? riffs.map(x => x.id === r.id ? r : x) : riffs.concat(r));
    s.pick = r.id; changed();
  } });
  const add = () => addRiff(ctx());
  function drawRiffs(now) {
    riffChips.textContent = "";
    usable().forEach(r => riffChips.append(el("button", { type: "button", "aria-pressed": String(r === now), "data-notr": "", onclick: () => { hushRiff(); s.pick = r.id; changed(); } }, r.name)));
    if (mayAdd) riffChips.append(el("button", { type: "button", "aria-label": "Riff toevoegen", onclick: add }, icon("plus", 16), "Riff"));
    riffBox.textContent = "";
    riffBox.append(riffInfo(now, bpm() * k), given.includes(now) ? "" : el("div", { class: "riff-row" },
      now.fid ? null : el("button", { type: "button", class: "small ghost", onclick: () => { stopMetronome(); writeRiff(ctx(), now); } }, icon("edit", 16), "Bewerken"),
      now.fid || now.libId || now.id.startsWith("lib-") || RIFFS.some(r => r.id === now.id) || !libraryVisible() ? null
        : el("button", { type: "button", class: "small ghost", onclick: () => shareRiff(now, id => ctx().add(Object.assign({}, now, { libId: id }))) }, icon("library", 16), "Delen"),
      el("button", { type: "button", class: "small ghost", onclick: async () => {
        if (!await ask("Deze riff verwijderen?", { yes: "Verwijderen", danger: true })) return;
        hushRiff(); setRiffs(riffs.filter(r => r.id !== now.id)); s.pick = ""; changed(); dropRiffFiles([now]);
      } }, icon("trash", 16), "Verwijderen")));
    // ready before you press ▶, at every tempo of the ladder
    loadRiff(now).then(() => { if (now.fid) tempos.filter(t => riffAt(now, t * k)).forEach((t, i) => setTimeout(() => loadRiff(now, t * k), 60 * i)); }).catch(() => {});
  }
  const choose = (b, n) => { s.beat = b; s.name = n; draw(); changed(); };
  function draw() {
    if (!beatOf(s.beat) && !mine.some(o => o.groove === s.beat)) mine.unshift({ name: nameOf(), groove: s.beat });
    const left = chips.scrollLeft;
    chips.textContent = "";
    mine.concat(list).forEach(b => chips.append(el("button", { type: "button", "aria-pressed": String(b.groove === s.beat), "data-notr": "",
      onclick: () => choose(b.groove, mine.includes(b) ? b.name : "") }, b.name)));
    if (libraryVisible()) chips.append(el("button", { type: "button", onclick: () => pickBeat((q, n) => { choose(q, n); chips.scrollLeft = 0; }, ok) }, icon("library", 16), "Uit de bibliotheek"));
    chips.scrollLeft = left;
  }
  if (list.length) draw();
  show();

  // a drum exercise, played here: its groove in a loop, with the switches above and the metronome's options. Asked for bar by
  // bar, so other bars or another variation come in at the next bar.
  function play(t, btn, done) {
    let q = "", bars = [], from = 0, r = null, cur = t;
    const o0 = metroOpts();
    const started = startBand({ bpm: t, countIn: o0.countIn, onStop: () => { band = false; hush(); hushRiff(); drawFit(); btn.classList.remove("on"); done && done(); }, nextBar: i => {
      const g = groove();
      if (g !== q) { q = g; bars = readBeat(q); from = i; }
      // nothing to read (it can't play the drums): clicks in its meter
      const b = bars.length ? bars[(i - from) % bars.length] : { len: rm.count * 4 / rm.unit, count: rm.count, unit: rm.unit, hits: [] }, o = metroOpts(), beat = 4 / b.unit;
      if (o.speed && r && i && i % Math.max(1, o.every) === 0) {
        cur = Math.min(o.upTo > 0 ? Math.min(300, t + o.upTo) : 300, cur + Math.max(1, o.step));
        r.setBpm(cur);
        if (metro) metro.bpm = t;       // the ladder's button stays the one you started
      }
      const quiet = o.gap && i % (Math.max(1, o.on) + Math.max(1, o.off)) >= Math.max(1, o.on);
      // the riff goes bar by bar: a shorter bar cuts it off, a longer one leaves it silent. Other bars: it starts over with them
      const now = riffOn(), n = i - from, base = n * rm.count, fit = (b.unit === 8) === (rm.unit === 8);
      const thirds = b.unit === 8 && b.count % 3 === 0 && b.count > 3;
      const events = quiet ? [] : Array.from({ length: b.count }, (_, k) => ({ at: k * beat, play: (x, quarter) => {
        if (s.click && !beatMissing(k, b.count)) click(x, k === 0 || (thirds && k % 3 === 0));
        if (now && fit && k < rm.count && riffOn() === now) riffBeat(now, x, quarter * beat, base + k);
      } }))
        .concat(b.hits.map(h => ({ at: h.at, play: (x, quarter) => s.drums && drum(x, h.v, h.dur && h.dur * quarter, drumsOut()) })));
      if (barsNow) events.push({ at: 0, play: (x, quarter, later) => later(x, () => { if (band && r === started) drawFit(n); }) });
      return { len: b.len, count: b.count, unit: b.unit, events };
    } });
    r = started; band = true;
    btn.classList.add("on");
    window.dispatchEvent(new CustomEvent("groove-play", { detail: { playing: true, app: true } }));   // a routine's timer starts
  }
  // you press a tempo that a recorded riff can't follow: say why it stays silent
  const warn = t => { const r = riffOn(); if (r && r.fid) loadRiff(r, t * k).catch(() => {}); if (r && r.fid && !riffAt(r, t * k)) toast("Opgenomen op " + r.shown + " bpm: te ver van dit tempo om mee te spelen.", 4000); };
  // beats in a bar, for the metronome's options
  const beats = () => { const b = groove && readBeat(groove())[0]; return b ? b.count : rm ? rm.count : bar; };
  return { box, play, warn, beats };
}

export { alongFits, playAlong, riffFit, riffRoom, riffStage };
