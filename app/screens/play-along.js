import { drumsOut, hush, setBacking, setBackingVolume, volume } from "../core/backing.js";
import { startBand } from "../core/band.js";
import { el, prefs, savePrefs } from "../core/dom.js";
import { drum, loadDrums } from "../core/drums.js";
import { icon } from "../core/icons.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { libraryVisible } from "../core/library.js";
import { metro, metroForm, metroOpts, stopMetronome } from "../core/metronome.js";
import { secState, setSec } from "../core/state.js";
import { click } from "../guitar/sound.js";
import { beatOf, fits, groovesFor, readBeat } from "../modules/beat-data.js";
import { pickBeat } from "../modules/jam.js";

// ================= "Wat speelt mee" on the practice screen: metronome, drums and the exercise's own notes, each on or off =================
// One line in the tempo card that says what is on; tap it and the switches fold open. By default only the metronome. They
// work while it plays. Kept per exercise in secState .along { click, drums, own, beat, name }; how loud the drums are, and the
// groove you used last (the first choice elsewhere), per device in prefs.
// meter: which grooves fit (beat-data.js fits). own: the app can play the exercise's notes itself (a scale, a bass line);
// off = you play (ownStart: on to begin with). groove() → the query of a drum exercise: then the drums are that groove, and play(t, btn, done) plays it here, in
// the app (core/band.js), so it can be the metronome alone. Drumsheet's own ▶ in the notation still works; one stops the other.
let band = false;             // a drum exercise plays here now
window.addEventListener("groove-play", e => { if (band && e.detail.playing && !e.detail.app) stopMetronome(); });

function playAlong(item, key, { meter = {}, own = false, ownStart = false, groove = null, clickOn = true }) {
  const box = el("div", { class: "along" });
  const saved = secState(item, key), old = saved.groove || {};      // .groove: the Groove switch this replaced
  const s = Object.assign({ click: !old.on && clickOn, drums: !!old.on, own: ownStart, beat: old.beat || "", name: old.name || "" }, saved.along);
  // the grooves to choose from (not in a drum exercise: that is the groove)
  const list = groove ? [] : groovesFor(meter), last = prefs.grooveLast || {};
  const ok = b => typeof b === "string" && b && fits(b, meter);
  if (list.length && !ok(s.beat)) Object.assign(s, ok(last.beat) && !meter.triplets ? { beat: last.beat, name: last.name || "" } : { beat: list[0].groove, name: "" });
  const canDrum = groove ? readBeat(groove()).length > 0 : list.length > 0;
  if (!canDrum) s.drums = false;
  // chords that change every 1, 2 or 8 beats: still bars of 4 for the count-in and the metronome's options
  const bar = own && !meter.triplets && [1, 2, 8].includes(meter.bar) ? 4 : meter.bar || 4;
  const nameOf = () => (beatOf(s.beat) || { name: s.name || "Groove" }).name;
  const mine = [];                      // from the library: not in the list

  const ins = INSTRUMENTS[instrumentOf(item)] || INSTRUMENTS.guitar;
  const tiles = [["click", "Metronoom", "metronome"], canDrum ? ["drums", "Drums", "drum"] : null, own ? ["own", ins.name, ins.ic] : null].filter(Boolean);
  const sum = el("span", { class: "along-sum" });
  const head = el("button", { type: "button", class: "along-head", "aria-expanded": "false", onclick: () => { more.hidden = !more.hidden; head.setAttribute("aria-expanded", String(!more.hidden)); } },
    el("b", null, "Wat speelt mee"), sum, icon("down", 18));
  const row = el("div", { class: "along-tiles", role: "group", "aria-label": "Wat speelt mee" });
  const chips = el("div", { class: "jam-beats", role: "group", "aria-label": "Groove" });
  const vol = el("input", { type: "range", min: 0, max: 1, step: .05, value: volume(), class: "mtr-slider", "aria-label": "Volume",
    oninput: () => setBackingVolume(+vol.value), onchange: savePrefs });
  const drumSet = el("div", { class: "along-drums" }, list.length ? chips : null, el("label", { class: "groove-vol" }, icon("volume", 18), vol));
  const more = el("div", { class: "along-more", hidden: true }, row, drumSet,
    el("button", { type: "button", class: "small ghost along-opts", onclick: metroForm }, icon("settings", 18), "Metronoomopties"));
  box.append(head, more);

  const show = () => {
    sum.textContent = "";
    const on = tiles.filter(([k]) => s[k]);
    if (!on.length) sum.append(el("span", null, "Niets"));
    on.forEach(([k, name], i) => sum.append(i ? ", " : "", el("span", null, name)));
    row.textContent = "";
    tiles.forEach(([k, name, ic]) => row.append(el("button", { type: "button", class: "along-tile", "aria-pressed": String(!!s[k]), onclick: () => { s[k] = !s[k]; if (k === "drums" && !s.drums) hush(); changed(); row.querySelector('[data-k="' + k + '"]').focus(); }, "data-k": k },
      icon(ic, 24), el("b", null, name), el("small", null, s[k] ? "Aan" : k === "own" ? "Jij speelt" : "Uit"))));
    drumSet.hidden = !s.drums;
    setBacking(box, { click: s.click, own: own ? s.own : true, drums: s.drums && !groove ? s.beat : null, bar });
    if (s.drums) loadDrums();
  };
  const changed = () => {
    show();
    if (s.drums && !groove) { prefs.grooveLast = { beat: s.beat, name: s.name }; savePrefs(); }
    setSec(item, key, { along: Object.assign({}, s) }, true);
  };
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
    const started = startBand({ bpm: t, countIn: o0.countIn, onStop: () => { band = false; btn.classList.remove("on"); done && done(); }, nextBar: i => {
      const g = groove();
      if (g !== q) { q = g; bars = readBeat(q); from = i; }
      // nothing to read (it can't play the drums): bars of 4/4 clicks
      const b = bars.length ? bars[(i - from) % bars.length] : { len: 4, count: 4, unit: 4, hits: [] }, o = metroOpts(), beat = 4 / b.unit;
      if (o.speed && r && i && i % Math.max(1, o.every) === 0) {
        cur = Math.min(o.upTo > 0 ? Math.min(300, t + o.upTo) : 300, cur + Math.max(1, o.step));
        r.setBpm(cur);
        if (metro) metro.bpm = t;       // the ladder's button stays the one you started
      }
      const quiet = o.gap && i % (Math.max(1, o.on) + Math.max(1, o.off)) >= Math.max(1, o.on);
      const thirds = b.unit === 8 && b.count % 3 === 0 && b.count > 3;
      const events = quiet ? [] : Array.from({ length: b.count }, (_, k) => ({ at: k * beat, play: x => s.click && click(x, k === 0 || (thirds && k % 3 === 0)) }))
        .concat(b.hits.map(h => ({ at: h.at, play: (x, quarter) => s.drums && drum(x, h.v, h.dur && h.dur * quarter, drumsOut()) })));
      return { len: b.len, count: b.count, unit: b.unit, events };
    } });
    r = started; band = true;
    btn.classList.add("on");
    window.dispatchEvent(new CustomEvent("groove-play", { detail: { playing: true, app: true } }));   // a routine's timer starts
  }
  return { box, play };
}

export { playAlong };
