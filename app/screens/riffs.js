import { drumsOut, hush } from "../core/backing.js";
import { ask } from "../core/ask.js";
import { startBand } from "../core/band.js";
import { el, prefs, rid, savePrefs, toast } from "../core/dom.js";
import { drum, loadDrums } from "../core/drums.js";
import { mine } from "../core/homework.js";
import { note } from "../core/i18n.js";
import { icon } from "../core/icons.js";
import { audio, stopMetronome } from "../core/metronome.js";
import { cut, hushRiff, keepRec, loadRiff, openMic, recB64, riffAt, riffBeat, tryNote } from "../core/riff-audio.js";
import { lateBy } from "../core/riff-dsp.js";
import { songs } from "../core/state.js";
import { store } from "../core/store.js";
import { latency } from "../core/timing.js";
import { click, ensureAudio } from "../guitar/sound.js";
import { readBeat } from "../modules/beat-data.js";
import { TUNINGS, defaultTuning, tuningsFor } from "../guitar/theory.js";
import { chooseMic, micList, micProblem } from "../core/mic-in.js";
import { MAX_BARS, MAX_FRET, RIFFS, TECH, applyTaps, flipTech, formatNotes, notesAt, parseNotes, perBeat, playedTaps, putNote, quantize, riffFits, riffOk, riffStrings, riffTab, setLength, stepsOf, unquantize, withLen } from "../modules/riff-data.js";
import { byBest, isHidden, isOwnerUser, libraryVisible } from "../core/library.js";
import { isRiff, libraryList, riffOf, shareRiff } from "./library.js";
import { overlay, tempoBox } from "./forms.js";

// ================= adding a riff to an exercise: write it, record it or choose one =================
// Opened from "Wat speelt mee" (screens/play-along.js) with ctx:
//   meter { count, unit }; bpm: the tempo to hear it at, as the exercise says it; k: beats of the meter in one of those
//   (a 6/8 groove counts quarter notes: 2); save(data, riff) → fid: where a recording goes (homework: to the student), more: riffs
//   to choose from besides your own; beat: a groove (Drumsheet query) that fits, for the drums; add(riff)
// A riff is kept with the exercise (sections.<part>.riffs); "Mijn riffs" are those of all your exercises. A recording's sound is a
// file in your own account (store.putFile), so you have it on every device; at most maxRec() of them.
const maxRec = () => isOwnerUser() ? 30 : 10, MAX_SECS = 100;   // 32 bars of 4/4 at 80 bpm

function allRiffs(except) {
  const secs = songs.filter(s => s.id !== except).flatMap(s => Object.values(s.sections || {}))
    .concat(mine.flatMap(e => Object.values(e.progress || {}).flatMap(p => Object.values((p && p.sections) || {}))));
  const by = new Map();
  secs.flatMap(x => (x && x.riffs) || []).forEach(r => { if (riffOk(r) && !by.has(r.id)) by.set(r.id, r); });
  return [...by.values()];
}
// these riffs were taken away: their recordings go too, unless another exercise (not `except`) still has them
async function dropRiffFiles(list, except) {
  const used = allRiffs(except).map(r => r.fid);
  for (const r of list) if (r.fid && !r.fid.startsWith("hw~") && !used.includes(r.fid)) await store.deleteFile(r.fid).catch(e => console.warn("riff:", e));
}

// ---- hear a riff on its own, or with the click or drums ----
// click, drums: true / false, or a function asked on every beat (switched while it plays)
function hear(r, { bpm, k, click: tick, beat, drums = true, onStop, onStep }) {
  const on = v => typeof v === "function" ? v() : v;
  const bars = beat ? readBeat(beat) : [];
  if (bars.length) loadDrums();
  const q = bpm * k * 4 / r.unit, one = 4 / r.unit;      // quarter notes a minute; a beat in quarter notes
  return startBand({ bpm: q, countIn: false, onStop: () => { hushRiff(); onStop && onStop(); }, nextBar: i => {
    const b = bars.length ? bars[i % bars.length] : null;
    const events = Array.from({ length: r.count }, (_, n) => ({ at: n * one, play: (t, quarter, later) => {
      if (on(tick)) click(t, n === 0);
      riffBeat(r, t, quarter * one, i * r.count + n);
      if (onStep) for (let s = 0; s < perBeat(r); s++) later(t + s * quarter * one / perBeat(r), () => onStep(((i * r.count + n) * perBeat(r) + s) % stepsOf(r)));
    } })).concat(b ? b.hits.map(h => ({ at: h.at, play: (t, quarter) => { if (on(drums)) drum(t, h.v, h.dur && h.dur * quarter, drumsOut()); } })) : []);
    return { len: r.count * one, count: r.count, unit: r.unit, events };
  } });
}
// a window of this file: what plays in it stops when it closes
function sheet(title, content, onClose) {
  const ov = overlay(title, content);
  ov.querySelector(".sheet").prepend(el("button", { type: "button", class: "sheet-info sheet-close-x sheet-close", "aria-label": "Sluiten", title: "Sluiten", onclick: () => ov.dismiss() }, icon("x", 22)));
  const gone = ov.remove.bind(ov);
  let open = true;
  ov.remove = () => { if (open) { open = false; stopMetronome(); onClose && onClose(); } gone(); };
  return ov;
}
const swatch = (label, on, go) => { const b = el("button", { type: "button", class: "riff-sw", "aria-pressed": String(on) }, label); b.onclick = () => { on = !on; b.setAttribute("aria-pressed", String(on)); go(on); }; return b; };
const pickOne = (list, cur, go, label) => {
  const box = el("div", { class: "riff-row", role: "group", "aria-label": label });
  const draw = () => { box.textContent = ""; list.forEach(([v, t, off]) => box.append(el("button", { type: "button", class: "riff-sw", disabled: off ? true : null, "aria-pressed": String(v === cur), onclick: () => { cur = v; draw(); go(v); } }, t))); };
  draw(); box.set = v => { cur = v; draw(); };
  return box;
};
// how many bars: any number up to max (a function: a recording's limit follows the tempo), with the usual ones as buttons
const pickBars = (cur, go, max = () => MAX_BARS) => {
  const input = el("input", { type: "number", inputmode: "numeric", min: 1, class: "riff-bars", "aria-label": "Maten", "data-notr": "" });
  const set = v => { v = Math.max(1, Math.min(max(), Math.round(+v) || cur)); const was = cur; cur = v; draw(); if (v !== was) go(v); };
  const step = (d, label, ic) => el("button", { type: "button", class: "riff-sw", "aria-label": label, onclick: () => set(cur + d) }, icon(ic, 18));
  const less = step(-1, "Eén maat minder", "minus"), more = step(1, "Eén maat meer", "plus");
  const quick = [2, 4, 8, 16, 32].map(n => el("button", { type: "button", class: "riff-sw", onclick: () => set(n) }, String(n)));
  const draw = () => {
    input.value = cur; input.max = max(); less.disabled = cur <= 1; more.disabled = cur >= max();
    quick.forEach(b => { b.setAttribute("aria-pressed", String(+b.textContent === cur)); b.disabled = +b.textContent > max(); });
  };
  input.onchange = () => set(input.value);
  input.onfocus = () => input.select();
  input.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); set(input.value); } };
  draw();
  const box = el("div", { class: "riff-row", role: "group", "aria-label": "Maten" }, less, input, more, quick);
  box.fit = () => set(cur);
  return box;
};
const barsText = n => n === 1 ? "1 maat" : n + " maten";
const about = r => [r.fid ? "Opgenomen op " + r.shown + " bpm" : r.ins === "bass" ? "Bas" : r.sound ? "Elektrische gitaar" : "Gitaar", barsText(r.bars)];
const aboutLine = r => { const [a, b] = about(r); return el("span", { class: "hint" }, el("span", null, a), " · ", el("span", null, b), r.tuning && TUNINGS[r.tuning] ? [" · ", el("span", null, TUNINGS[r.tuning].name)] : null); };

// ---- the choice ----
function addRiff(ctx) {
  stopMetronome();
  const row = (ic, title, text, go) => el("button", { type: "button", class: "riff-way sheet-close", onclick: () => { ov.remove(); go(ctx); } }, icon(ic, 24), el("span", null, el("b", null, title), el("small", null, text)), icon("right", 18));
  const ov = sheet("Riff toevoegen", el("div", { class: "riff-ways" },
    row("edit", "Riff schrijven", "Tik de noten op de hals van een bas of gitaar", writeRiff),
    row("library", "Riff kiezen", "Kant-en-klaar, of een van jou", chooseRiff),
    row("mic", "Riff opnemen", "Speel over de klik, de app zet het op de tel", recordRiff)));
}

// ▶ / ■ of one riff in a list; getCtx: { bpm, k } to hear it at
function playBtn(r, getCtx) {
  let on = false;
  const b = el("button", { type: "button", class: "riff-play sheet-close", "aria-label": "Beluister" }, icon("play", 20));
  const draw = v => { on = v; b.textContent = ""; b.append(icon(v ? "stop" : "play", 20)); b.setAttribute("aria-label", v ? "Stop" : "Beluister"); };
  b.onclick = async () => {
    if (on) return stopMetronome();
    ensureAudio();   // while it's a tap: a phone only lets sound start then
    const ctx = getCtx() || { bpm: r.shown || 80, k: 1 };
    // a recording at its own tempo when this one is too far away
    const at = riffAt(r, ctx.bpm * ctx.k) ? ctx.bpm : r.bpm / ctx.k;
    try { await loadRiff(r, at * ctx.k); } catch (e) { return toast("Afspelen lukt niet. Heb je internet?"); }
    if (!b.isConnected) return;
    hear(r, { bpm: at, k: ctx.k, click: true, onStop: () => draw(false) });
    draw(true);
  };
  return b;
}

// ---- choose ----
function chooseRiff(ctx) {
  const q = el("input", { type: "search", class: "pick-q", placeholder: "Zoeken", "aria-label": "Zoeken" }), list = el("div", { class: "riff-list" });
  const row = (r, by) => el("div", { class: "riff-item" }, playBtn(r, () => ctx),
    el("div", { class: "grow" }, el("b", { "data-notr": "" }, r.name), aboutLine(r), by ? el("span", { class: "hint", "data-notr": "" }, " · " + by) : null),
    el("button", { type: "button", class: "small sheet-close", onclick: () => { ov.remove(); ctx.add(Object.assign({}, r)); } }, "Toevoegen"));
  const all = allRiffs(), own = all.concat((ctx.more || []).filter(r => !all.some(x => x.id === r.id))).filter(r => riffFits(r, ctx.meter) && !r.id.startsWith("lib-") && !RIFFS.some(x => x.id === r.id));
  const ready = RIFFS.filter(r => riffFits(r, ctx.meter));
  // from the library (screens/library.js): null while it loads
  let shared = libraryVisible() ? null : [];
  const draw = () => {
    const w = q.value.trim().toLowerCase(), hit = (r, more) => !w || (r.name + " " + (more || "")).toLowerCase().includes(w);
    list.textContent = "";
    const part = (title, rows) => { if (rows.length) list.append(el("p", { class: "label" }, title), ...rows); };
    part("Mijn riffs", own.filter(r => hit(r)).map(r => row(r)));
    part("Uit de bibliotheek", (shared || []).filter(({ x, r }) => hit(r, (x.tags || []).join(" ") + " " + (x.author || ""))).slice(0, 60).map(({ x, r }) => row(r, x.author)));
    part("Kant-en-klaar", ready.filter(r => hit(r)).map(r => row(r)));
    if (!shared) list.append(el("p", { class: "hint" }, "Laden…"));
    else if (!list.children.length) list.append(el("p", { class: "hint" }, w ? "Niets gevonden." : "Nog geen riffs die bij deze maat passen."));
  };
  q.oninput = () => { stopMetronome(); draw(); };
  const ov = sheet("Riff kiezen", [q, list]);
  draw();
  if (!shared) libraryList().catch(e => { console.warn("riffs:", e); return []; }).then(xs => {
    shared = xs.filter(x => isRiff(x) && !isHidden(x) && !own.some(r => r.libId === x.id)).sort(byBest).map(x => ({ x, r: riffOf(x) })).filter(({ r }) => r && riffFits(r, ctx.meter));
    if (ov.isConnected) { stopMetronome(); draw(); }
  });
}

// ---- write ----
// the ways to play a note: [TECH, what the button says, its key on a computer, true: called the same everywhere]
const TECHS = [["mute", "Gedempt", "m"], ["dead", "Dode noot", "x"], ["half", "Bend ½", "n", true], ["full", "Bend 1", "b", true], ["back", "Bend en terug", "r"], ["legato", "Hammer-on / pull-off", "h", true], ["slide", "Slide", "s", true],
  ["vib", "Vibrato", "v", true], ["harm", "Flageolet", "f"], ["trem", "Tremolo", "t", true], ["accent", "Accent", "a"]];
const MARK = { mute: "m", dead: "x", half: "½", full: "↑", back: "↓", legato: "⁀", slide: "/", vib: "~", harm: "◇", trem: "≡", accent: ">" };
const marks = fx => Object.keys(MARK).filter(k => k !== "dead" && fx & TECH[k]).map(k => MARK[k]).join("");
function writeRiff(ctx, old) {
  const { count, unit } = ctx.meter;
  const r = Object.assign({ ins: "bass", bars: 2, count, unit, notes: "", name: "" }, old || {});
  let notes = parseNotes(r.notes), step = 0, str = riffStrings(r).open.length - 1, len = 2, dot = false, chord = false, pos = 1, now = -1, undo = [], playing = false, typed = "", typedAt = 0, bpm = ctx.tempo ? ctx.tempo.bpm : ctx.bpm, drums = !!ctx.beat, rest0 = [], shown = -1;   // rest0: notes in bars you took away: back when you add them again
  const S = () => riffStrings(r), end = () => stepsOf(r), per = () => r.count * perBeat(r), wide = innerWidth >= 700, frets = innerWidth >= 1000 ? 12 : wide ? 9 : 5;
  const grid = el("div", { class: "riff-grid", tabindex: 0, role: "group", "aria-label": "Tab", "data-notr": "" });
  const neck = el("div", { class: "riff-neck", "data-notr": "" }), posTxt = el("span", { class: "hint" }), tip = el("p", { class: "hint" });
  const change = (list, to) => { undo.push([notes, step, quant, was]); if (undo.length > 60) undo.shift(); notes = list; if (to != null) step = to; draw(); };
  // the quantizer: 0 = off (tapped notes stay as you played them), 1 = sixteenths, 2 = eighths. was: where they came from, to go back
  let quant = 0, was = new Map();
  const straighten = (list, q) => {
    const raw = unquantize(list, was);
    was = new Map();
    if (!q) return raw;
    const x = quantize(raw, q, { total: end(), sec: 60 / (bpm * ctx.k) / perBeat(r), bar: per(), beat: perBeat(r) });
    was = x.was;
    return x.notes;
  };
  const setQuant = q => {
    const at = notes.findIndex(n => n[0] === step), old = [notes, step, quant, was], list = straighten(notes, q);
    undo.push(old); quant = q; notes = list; step = at < 0 ? step : list[at][0];
    draw(); grid.focus({ preventScroll: true });
  };
  // a place you go to that has no note: always a whole step
  const whole = x => Math.round(x) % end();
  const here = () => notes.find(n => n[0] === step);
  // how long the next note is: as long as the one it replaces, else what you chose
  // the ways to play it: for the note(s) on the orange spot, else for the next one. Muted and dead stay on for the ones after it
  let fx = 0, tapped = false, fill = false;     // tapped: there is a rhythm; fill: it still needs its notes
  const spot = () => notes.filter(n => n[0] === step), marked = () => notes.find(n => n[0] === step && n[1] === str) || here();
  const setTech = k => {
    const m = marked();
    if (!m) { fx = flipTech(fx, k); return draw(); }
    // all strings of a chord, but one string bends or rings as a harmonic; the note you just wrote sounds again
    const to = flipTech(m[4] || 0, k), one = ["half", "full", "back", "harm", "legato"].includes(k), on = to & TECH[k];
    let list = notes.map(n => n !== m && (one || n[0] !== step) ? n : [n[0], n[1], n[2], n[3], n === m ? to : !!((n[4] || 0) & TECH[k]) === !!on ? n[4] || 0 : flipTech(n[4] || 0, k)]);
    // it goes on to the next note: so it lasts until there (if that is in reach)
    if (on && (k === "slide" || k === "legato")) list = list.map(n => {
      if (n[0] !== step || (one && n[1] !== m[1])) return n;
      const next = Math.min(...list.filter(x => x[1] === n[1] && x[0] > step).map(x => x[0]));
      return next - step <= 8 ? withLen(n, next - step) : n;
    });
    change(list);
    if (!playing) { ensureAudio(); listenTo(notes.find(n => n[0] === step && n[1] === m[1])); }
  };
  const listenTo = n => {
    const at = notesAt(Object.assign({}, r, { notes: formatNotes(notes) }), Math.floor(n[0] / perBeat(r))).find(x => x.midi === S().open[n[1]] + n[2] && Math.abs(x.at * perBeat(r) - n[0] % perBeat(r)) < .01);
    if (at) tryNote(r, Object.assign(at, { soft: false }));
  };
  const fitLen = () => Math.min(here() ? here()[3] : dot ? len * 1.5 : len, end() - step);
  // the length buttons: for the note on the orange spot, and for the next ones
  const setLen = (l, d) => { len = l; dot = d && l > 1; if (here()) change(setLength(notes, step, dot ? len * 1.5 : len, end())); else draw(); grid.focus({ preventScroll: true }); };
  // another note in place of one that was there: on to the next one that is there (you tapped the rhythm, now you choose the notes)
  const after = at => { const next = notes.map(n => n[0]).filter(x => x > at); return next.length ? Math.min(...next) : whole(at + fitLen()); };
  const put = (s, f, stay) => {
    const l = fitLen(), old = notes.find(n => n[0] === step && n[1] === s), how = old ? old[4] || 0 : fx, off = chord && notes.find(n => n[0] === step && n[1] === s && n[2] === f);
    // heard first, then drawn: a long riff takes a moment to draw
    if (!off && !playing) { ensureAudio(); tryNote(r, { midi: S().open[s] + f, open: S().open[s], fx: how & ~TECH.slide }); }
    str = s; fill = false;
    const was0 = !!here();
    if (!off && !chord) fx &= TECH.mute | TECH.dead;     // a bend or a slide is for one note
    change(off ? notes.filter(n => n !== off) : putNote(notes, [step, s, f, l, how], chord || stay), chord || stay ? null : was0 ? after(step) : whole(step + l));
  };
  const rest = () => change(notes.filter(n => n[0] < step || n[0] >= step + len).map(n => n[0] < step && n[0] + n[3] > step ? withLen(n, step - n[0]) : n), whole(step + len));
  const wipe = () => {
    const here = notes.filter(n => n[0] === step), one = here.find(n => n[1] === str) || here[0] || notes.filter(n => n[0] < step).sort((a, b) => b[0] - a[0])[0];
    if (one) change(notes.filter(n => n !== one), one[0]);
  };
  const back = () => { const u = undo.pop(); if (u) { [notes, step, quant, was] = u; step = Math.min(step, end() - 1); draw(); } };
  const cells = [];
  function draw() {
    const top = grid.scrollTop;
    grid.textContent = ""; cells.length = 0;
    const n = S().names.length;
    for (let b = 0; b < r.bars; b++) {
      const box = el("div", { class: "riff-cells", style: "--n:" + n + ";--c:" + per() });
      S().names.forEach((_, s) => box.append(el("i", { class: "riff-line", style: "--s:" + s })));
      for (let i = 0; i < per(); i++) {
        const at = b * per() + i, c = el("button", { type: "button", tabindex: -1, class: "riff-cell" + (i % perBeat(r) === 0 ? " beat" : "") + (at === Math.floor(step) ? " cur" : ""), "aria-label": (b + 1) + "." + (i + 1), style: "--i:" + i });
        c.onclick = e => { const h = c.getBoundingClientRect(); if (e.detail) str = Math.max(0, Math.min(n - 1, Math.floor((e.clientY - h.top) / h.height * n))); const on = notes.filter(x => Math.floor(x[0]) === at); step = (on.find(x => x[1] === str) || on[0] || [at])[0]; grid.focus({ preventScroll: true }); draw(); };
        cells.push(c); box.append(c);
      }
      // how long each note sounds: a line after its number (into the next bar too)
      notes.forEach(x => {
        const a = Math.max(x[0], b * per()), z = Math.min(x[0] + x[3], (b + 1) * per());
        if (z > a) box.append(el("i", { class: "riff-len", style: "--i:" + a % per() + ";--w:" + (z - a) + ";--s:" + x[1] }));
      });
      notes.filter(x => Math.floor(x[0] / per()) === b).forEach(x => box.append(el("b", { class: "riff-num", style: "--i:" + x[0] % per() + ";--s:" + x[1] }, (x[4] || 0) & TECH.dead ? "x" : String(x[2]), x[4] ? el("sup", null, marks(x[4])) : null)));
      if (Math.floor(step / per()) === b) box.append(el("i", { class: "riff-spot", style: "--i:" + step % per() + ";--s:" + str }));
      grid.append(el("div", { class: "riff-bar" }, el("small", null, String(b + 1)), el("div", { class: "riff-names" }, S().names.map(x => el("span", null, note(x)))), box));
    }
    // a long riff scrolls in its own box, so the neck stays in reach: it goes along with the orange spot
    grid.classList.toggle("long", r.bars > 4);
    grid.scrollTop = top;
    const bar = Math.floor(step / per());
    if (bar !== shown) { shown = bar; seeBar(bar); }
    neck.textContent = "";
    const fr = [0, ...Array.from({ length: frets }, (_, i) => pos + i)], names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    S().open.forEach((o, s) => fr.forEach(f => {
      const on = notes.some(x => x[0] === step && x[1] === s && x[2] === f);
      neck.append(el("button", { type: "button", class: (f === 0 ? "open" : [3, 5, 7, 9, 12, 15, 17, 19, 21, 24].includes(f) ? "dot" : "") + (on ? " on" : ""), "aria-label": S().names[s] + " " + f, onclick: () => put(s, f), onpointerdown: e => { if (e.pointerType === "mouse" && e.button === 0) { e.preventDefault(); put(s, f); grid.focus({ preventScroll: true }); } } }, note(names[(o + f) % 12])));
    }));
    fr.forEach(f => neck.append(el("small", null, String(f))));
    neck.style.setProperty("--f", fr.length);
    posTxt.textContent = "Fret " + pos + " tot " + (pos + frets - 1);
    tip.textContent = fill ? "Kies nu de noten: tik ze één voor één aan op de hals." : chord ? "Akkoord staat aan: tik zoveel noten als je wil, dan Volgende." : "Tik op een noot: ze komt op de oranje plek, en die schuift op.";
    const l = here() ? here()[3] : dot ? len * 1.5 : len, base = [1, 2, 4, 8].find(v => v === l || v * 1.5 === l && v > 1);
    lenBox.set(base || 0); dotBtn.setAttribute("aria-pressed", String(!!base && base !== l)); dotBtn.disabled = base === 1;
    const m = marked(), f = m ? m[4] || 0 : fx;
    techs.forEach(([k, b]) => b.setAttribute("aria-pressed", String(!!(f & TECH[k]))));
    nextBtn.hidden = !chord; restBtn.hidden = chord;
    quantBox.set(quant); quantRow.hidden = !quant && !tapped && !notes.some(x => x[0] % 1 || x[3] % 1);
    // changed while it plays: heard at once
    r.notes = formatNotes(notes);
  }
  function seeBar(b) {
    const x = grid.children[b];
    if (!x || r.bars <= 4) return;
    const g = grid.getBoundingClientRect(), h = x.getBoundingClientRect();
    if (h.top < g.top) grid.scrollTop -= g.top - h.top + 10; else if (h.bottom > g.bottom) grid.scrollTop += h.bottom - g.bottom + 10;
  }
  const lit = i => { if (i >= 0 && i % per() === 0) seeBar(i / per()); if (cells[now]) cells[now].classList.remove("now"); now = i; if (cells[i]) cells[i].classList.add("now"); };
  const btn = (text, go, more) => el("button", Object.assign({ type: "button", class: "riff-sw", onclick: go }, more), text);
  const nextBtn = btn("Volgende", () => { step = tapped ? after(step) : whole(step + len); draw(); }), restBtn = btn("Rust", rest);
  const chordBtn = swatch("Akkoord", false, on => { chord = on; draw(); });
  const lenBox = pickOne([[1, "1/16"], [2, "1/8"], [4, "1/4"], [8, "1/2"]], len, v => setLen(v, false), "Lengte");
  const quantBox = pickOne([[0, "Uit"], [2, "1/8"], [1, "1/16"]], 0, setQuant, "Quantize");
  const quantRow = el("div", { class: "riff-row", hidden: true }, el("b", { "data-notr": "" }, "Quantize"), quantBox);
  const dotBtn = btn("•", () => { const on = dotBtn.getAttribute("aria-pressed") === "true", l = here() ? here()[3] : dot ? len * 1.5 : len; setLen(on ? l / 1.5 : [2, 4, 8].includes(l) ? l : len, !on); }, { "aria-label": "Met punt (anderhalve keer zo lang)", title: "Met punt (anderhalve keer zo lang)" });
  const techs = TECHS.map(([k, name, key, own]) => [k, btn([el("i", { "aria-hidden": "true" }, MARK[k]), el("span", own ? { "data-notr": "" } : null, name), wide ? el("kbd", { "data-notr": "" }, key.toUpperCase()) : null], () => { setTech(k); grid.focus({ preventScroll: true }); }, { "aria-pressed": "false" })]);
  const soundBox = pickOne([["", "Akoestisch"], ["clean", "Elektrisch"], ["drive", "Distortion"]], r.sound || "", v => {
    if (v) r.sound = v; else delete r.sound;
    prefs.riffSound = v; savePrefs(); loadRiff(r); hushRiff();
  }, "Klank");
  const drawSound = () => { soundBox.hidden = r.ins !== "guitar"; };
  // tuning: the frets stay, the notes follow; a string that isn't there anymore takes its notes along
  const tune = el("select", { onchange: () => {
    if (tune.value === defaultTuning(r.ins)) delete r.tuning; else r.tuning = tune.value;
    undo = []; [notes, rest0] = [notes, rest0].map(a => a.filter(n => n[1] < S().open.length)); str = Math.min(str, S().open.length - 1); draw();
  } });
  const drawTune = () => { tune.textContent = ""; tuningsFor(r.ins).forEach(([k, t]) => tune.append(el("option", { value: k, selected: k === (r.tuning || defaultTuning(r.ins)) }, t.name))); };
  drawTune();
  const move = d => { pos = Math.max(1, Math.min(MAX_FRET - frets + 1, pos + d)); draw(); };
  const hearBtn = el("button", { type: "button", class: "form-hear" });
  const drawHear = on => { playing = on; hearBtn.textContent = ""; hearBtn.append(icon(on ? "stop" : "play", 18), el("span", null, on ? "Stop" : "Beluister")); };
  const listen = async () => {
    if (playing) return stopMetronome();
    ensureAudio();
    await Promise.race([loadRiff(r), new Promise(ok => setTimeout(ok, 3000))]).catch(() => {});   // its real sound from the first note
    if (playing || !grid.isConnected) return;
    // r itself: what you change is heard right away
    hear(r, { bpm, k: ctx.k, click: !drums, beat: drums ? ctx.beat : null, onStep: lit, onStop: () => { drawHear(false); lit(-1); } });
    drawHear(true);
  };
  hearBtn.onclick = listen;
  const name = el("input", { type: "text", "data-notr": "", maxlength: 40, value: r.name });
  const share = libraryVisible() && !r.libId ? el("input", { type: "checkbox" }) : null;
  const used = allRiffs().map(x => x.name), free = () => { let i = 1; while (used.includes("Riff " + i)) i++; return "Riff " + i; };
  name.placeholder = free();
  const save = () => {
    if (tapping) stopMetronome();
    if (!notes.length) return toast("Schrijf eerst een paar noten.");
    const out = { id: old && !old.id.startsWith("lib-") && !RIFFS.some(x => x.id === old.id) ? old.id : rid(), name: name.value.trim() || free(), ins: r.ins, bars: r.bars, count, unit, notes: formatNotes(notes) };
    if (r.sound) out.sound = r.sound;
    if (r.tuning) out.tuning = r.tuning;
    ["fromLib", "libId"].forEach(k => { if (old && old[k]) out[k] = old[k]; });
    ov.remove();
    if (ctx.tempo && bpm !== ctx.tempo.bpm) ctx.tempo.set(bpm);
    ctx.add(out);
    if (share && share.checked) shareRiff(out, id => ctx.add(Object.assign(out, { libId: id })));
  };
  const setBars = n => { r.bars = n; const all = notes.concat(rest0); rest0 = all.filter(x => x[0] >= end()); notes = all.filter(x => x[0] < end()).map(x => withLen(x, Math.min(x[3], end() - x[0]))); undo = []; step = Math.min(step, end() - 1); draw(); };
  grid.onkeydown = e => {
    const n = S().names.length, k = e.key;
    if (e.ctrlKey || e.metaKey ? k !== "z" : e.altKey) return;
    if (k === "z" && (e.ctrlKey || e.metaKey)) back();
    else if (/^\d$/.test(k)) {
      // two figures quickly after each other: 1, 2 → 12
      const t = Date.now(), both = t - typedAt < 900 && +(typed + k) <= MAX_FRET ? typed + k : k;
      if (both.length > 1) { const u = undo.pop(); if (u) [notes, step] = u; }
      typed = both; typedAt = t; put(str, +both, true);
    } else {
      typed = "";
      if (k === "ArrowRight") step = Math.min(Math.round(step + len), ...notes.map(n => n[0]).filter(x => x > step)) % end();
      else if (k === "ArrowLeft") step = (Math.max(Math.round(step - len), ...notes.map(n => n[0]).filter(x => x < step)) + end()) % end();
      else if (k === "ArrowUp") str = Math.max(0, str - 1);
      else if (k === "ArrowDown") str = Math.min(n - 1, str + 1);
      else if (k === "Backspace" || k === "Delete") wipe();
      else if (k === " ") listen();
      else if (k.toLowerCase() === "x" && !marked()) { const keep = fx; fx = TECH.dead; put(str, 0, true); fx = keep; }
      else if (TECHS.some(t => t[2] === k.toLowerCase())) setTech(TECHS.find(t => t[2] === k.toLowerCase())[0]);
      else return;
      draw();
    }
    e.preventDefault(); e.stopPropagation();
  };
  // ---- tapping the rhythm: along with the click, from the bar you're in, one bar counted in ----
  const pad = el("div", { class: "riff-pad", hidden: true }), padBig = el("b"), padBtn = el("div", { class: "riff-pad-tap", role: "button", "aria-label": "Tik het ritme mee" }, padBig, el("span", null, "Kort tikken is een korte noot, vasthouden een lange."), wide ? el("span", null, "Een toets op je toetsenbord werkt ook.") : null);
  let tapping = false;
  const tapRhythm = async () => {
    stopMetronome(); ensureAudio();
    await Promise.race([Promise.all([loadRiff(r), drums ? loadDrums() : null]), new Promise(ok => setTimeout(ok, 3000))]).catch(() => {});
    if (tapping || !grid.isConnected) return;
    const bar = Math.floor(step / per()), from = bar * per(), n = r.bars - bar, total = n * per(), beatLen = 60 / (bpm * ctx.k), sec = beatLen / perBeat(r);
    const bs = drums && ctx.beat ? readBeat(ctx.beat) : [], one = 4 / unit, taps = [], down = new Map(), pool = [...new Set(notes.filter(x => x[0] >= from).map(x => x[0]))].sort((a, b) => a - b);
    let t0 = 0, drop = false;
    tapping = true;
    // when it happened, on the clock of the sound you heard then
    const when = e => (audio.currentTime - Math.max(0, Math.min(.2, (performance.now() - e.timeStamp) / 1000)) - (audio.outputLatency || audio.baseLatency || 0) - t0) / sec;
    // in the tab while you play: where a note starts, and how it grows as long as you hold it
    const show = (t, till) => {
      const a = Math.max(0, t.on), z = Math.min(total, Math.max(a + .5, till));
      t.els = t.els || [];
      for (let b = Math.floor(a / per()), i = 0; b * per() < z; b++, i++) {
        const x = Math.max(a, b * per()), w = Math.min(z, (b + 1) * per()) - x;
        if (!t.els[i]) { t.els[i] = el("i", { class: "riff-hit" + (i ? " more" : "") }); cells[from + b * per()].parentNode.append(t.els[i]); }
        t.els[i].style.setProperty("--i", x - b * per()); t.els[i].style.setProperty("--w", w);
      }
    };
    const press = (e, id) => {
      if (down.has(id)) return;
      padBtn.classList.add("on");
      const on = t0 ? when(e) : -9;
      down.set(id, null);
      if (on < -Math.max(1, .15 / sec) || on >= total) return;
      const t = { on, off: null }, at = pool[Math.min(taps.length, pool.length - 1)], open = S().open;
      down.set(id, t); taps.push(t);
      (at == null ? [[0, str, 0, 1]] : notes.filter(x => x[0] === at)).forEach(x => tryNote(r, { midi: open[x[1]] + x[2], open: open[x[1]], fx: (x[4] || 0) & (TECH.mute | TECH.dead | TECH.harm) }));
      show(t, on);
    };
    const release = (e, id) => { const t = down.get(id); if (t) { t.off = when(e); show(t, t.off); } down.delete(id); if (!down.size) padBtn.classList.remove("on"); };
    padBtn.onpointerdown = e => { e.preventDefault(); try { padBtn.setPointerCapture(e.pointerId); } catch (x) { /* let go already */ } press(e, e.pointerId); };
    padBtn.onpointerup = padBtn.onpointercancel = e => release(e, e.pointerId);
    padBtn.oncontextmenu = e => e.preventDefault();
    const key = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key === "Tab") return;
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape") { drop = true; return stopMetronome(); }
      if (e.type === "keyup") release(e, e.code); else if (!e.repeat) press(e, e.code);
    };
    document.addEventListener("keydown", key, true); document.addEventListener("keyup", key, true);
    pad.hidden = false; body.classList.add("tapping"); padBig.textContent = String(count);
    let timer = null;
    startBand({ bpm: bpm * ctx.k * one, countIn: false, onStop: () => {
      clearInterval(timer);
      document.removeEventListener("keydown", key, true); document.removeEventListener("keyup", key, true);
      const now = t0 ? when({ timeStamp: performance.now() }) : 0;
      taps.forEach(t => { if (t.off == null) t.off = Math.max(t.on, now); });
      tapping = false; pad.hidden = true; body.classList.remove("tapping"); padBtn.classList.remove("on"); lit(-1);
      const got = drop ? [] : playedTaps(taps, total, sec);
      if (!got.length) return draw();
      // stopped halfway: the bars you didn't get to stay as they are
      const last = got[got.length - 1], to = now >= total - 1 ? end() : from + (Math.floor(last.at / per()) + 1) * per();
      last.len = Math.min(last.len, to - from - last.at);
      tapped = true;
      fill = !pool.length;
      const res = applyTaps(notes, got, from, to, [str, 0]);
      change(res.notes, from + got[0].at);
      if (quant) { const i = notes.findIndex(x => x[0] === step), q = straighten(notes, quant); step = q[i][0]; notes = q; }
      const first = here(); if (first) str = first[1];
      draw();
      if (res.lost) toast("Noten zonder tik zijn weg: " + res.lost + ".", 4000);
    }, nextBar: i => {
      const pre = i === 0, b = bs.length ? bs[(bar + i - 1 + bs.length) % bs.length] : null;
      return { len: count * one, count, unit, events: i > n ? [] : Array.from({ length: count }, (_, k) => ({ at: k * one, play: (t, q, later) => {
        if (i === 1 && k === 0) t0 = t;
        if (pre || !b) click(t, k === 0, pre ? "count" : "");
        later(t, () => { padBig.textContent = pre ? String(count - k) : "Tik het ritme mee"; });
        if (!pre) for (let s = 0; s < perBeat(r); s++) later(t + s * sec, () => lit(from + ((i - 1) * count + k) * perBeat(r) + s));
      } })).concat(!pre && b ? b.hits.map(h => ({ at: h.at, play: (t, q) => drum(t, h.v, h.dur && h.dur * q, drumsOut()) })) : []) };
    } });
    timer = setInterval(() => {
      if (!t0) return;
      const now = when({ timeStamp: performance.now() });
      down.forEach(t => { if (t) show(t, Math.min(now, total)); });
      if (now > total + .5) stopMetronome();
    }, 40);
  };
  pad.append(padBtn, el("button", { type: "button", class: "riff-sw", onclick: () => stopMetronome() }, icon("stop", 18), "Klaar"));
  const body = el("div", { class: "riff-write" },
    el("div", { class: "riff-row" },
      pickOne([["bass", "Bas"], ["guitar", "Gitaar"]], r.ins, v => { r.ins = v; delete r.tuning; delete r.sound; if (v === "guitar") { r.sound = prefs.riffSound == null ? "clean" : prefs.riffSound; if (!r.sound) delete r.sound; } soundBox.set(r.sound || ""); drawSound(); loadRiff(r); drawTune(); notes = []; rest0 = []; undo = []; step = 0; str = S().open.length - 1; draw(); }, "Instrument"),
      ctx.beat ? swatch("Drums", drums, on => { drums = on; if (playing) { stopMetronome(); listen(); } }) : null),
    soundBox,
    el("div", { class: "riff-row" }, el("span", { class: "label" }, "Maten"), pickBars(r.bars, setBars)),
    // with a groove in homework: the groove's own tempo, kept with the riff; else only to hear it at
    tempoBox(bpm, v => { bpm = v; if (playing) { stopMetronome(); listen(); } }),
    ctx.tempo ? el("p", { class: "hint riff-tempo-hint" }, "Dit wordt ook het tempo van de groove.") : null,
    el("label", { class: "field riff-tune" }, "Stemming", tune),
    grid,
    pad,
    el("div", { class: "riff-row" }, lenBox, dotBtn, btn([icon("tap", 18), "Ritme tikken"], tapRhythm)),
    quantRow,
    el("p", { class: "hint riff-tip" }, "Tik op een noot in de tab om haar lengte of speelwijze te veranderen."),
    el("div", { class: "riff-row riff-tech", role: "group", "aria-label": "Speelwijze" }, techs.map(([, b]) => b)),
    el("div", { class: "riff-row" }, chordBtn, restBtn, nextBtn, btn(icon("trash", 18), wipe, { "aria-label": "Wissen", title: "Wissen" }), btn(icon("reply", 18), back, { "aria-label": "Ongedaan maken", title: "Ongedaan maken" })),
    el("div", { class: "riff-pos" }, btn(icon("left", 18), () => move(-1), { "aria-label": "Lager" }), posTxt, btn(icon("right", 18), () => move(1), { "aria-label": "Hoger" })),
    neck, tip,
    wide ? el("p", { class: "hint" }, "Typen kan ook: cijfers voor de fret, pijltjes om te bewegen, Backspace om te wissen, spatie om te luisteren.") : null,
    el("label", { class: "field" }, "Naam", name),
    share ? el("label", { class: "check riff-show" }, share, el("span", null, "Ook delen in de bibliotheek")) : null);
  const ov = sheet("Riff schrijven", [body, el("div", { class: "form-bar riff-bar-foot" }, el("button", { type: "button", class: "primary sheet-close", onclick: save }, "Riff gebruiken"), hearBtn)]);
  loadRiff(r); drawSound(); drawHear(false); draw();
  if (wide) grid.focus({ preventScroll: true });
}

// ---- record ----
function recordRiff(ctx) {
  if (!ctx.save && new Set(allRiffs().map(r => r.fid).filter(Boolean)).size >= maxRec()) return toast("Je hebt al " + maxRec() + " opgenomen riffs. Verwijder er eerst een.", 4000);
  const { count, unit } = ctx.meter, secsOf = (n, t) => n * count * 60 / (t * ctx.k);
  let { bars, tick, drums } = ctx.take || { bars: 2, tick: !ctx.beat, drums: !!ctx.beat };
  let bpm = ctx.bpm, mic = null, busy = false, closed = false;
  const tempo = el("b", { class: "jam-bpm", "data-notr": "" }), big = el("div", { class: "riff-count", "aria-live": "polite" }), what = el("p", { class: "hint" });
  const recBtn = el("button", { type: "button", class: "primary sheet-close" });
  const barsBox = pickBars(bars, v => { bars = v; }, () => Math.max(1, Math.min(MAX_BARS, Math.floor(MAX_SECS / secsOf(1, bpm)))));
  const setBpm = v => { bpm = Math.max(40, Math.min(240, v)); tempo.textContent = bpm + " bpm"; barsBox.fit(); };
  const idle = () => { big.textContent = ""; big.classList.remove("on"); big.append(icon("mic", 40)); what.textContent = "Eén maat aftellen, dan spelen"; recBtn.textContent = ""; recBtn.append(icon("mic", 18), " Opnemen"); set.inert = false; };
  const closeMic = () => { if (mic) mic.stop(); mic = null; };
  // the microphone is open from the start, so you see that it hears you before you play
  const lvl = el("div", { class: "riff-lvl", role: "img", "aria-label": "Microfoon" }, el("i")), micTxt = el("p", { class: "hint" }), micSel = el("select", { class: "riff-mic", "aria-label": "Microfoon" });
  let heard = 0, since = 0, opening = null;
  const drawMics = async id => {
    const list = await micList();
    micSel.textContent = ""; list.forEach(d => micSel.append(el("option", { value: d.id, selected: d.id === id, "data-notr": "" }, d.name)));
    micSel.hidden = list.length < 2;
  };
  const open = () => opening = opening || (async () => {
    closeMic(); heard = 0; since = Date.now();
    try {
      const m = await openMic();
      if (closed) { m.stop(); return false; }
      mic = m; since = Date.now();
      await drawMics(m.id);
      return true;
    } catch (e) {
      // the one you chose stays chosen, with why it doesn't open; you can pick another
      console.warn("microfoon:", e); micTxt.textContent = micProblem(e); await drawMics(prefs.mic); return false;
    }
  })().finally(() => { opening = null; });
  micSel.hidden = true;
  micSel.onchange = async () => { chooseMic(micSel.value); if (opening) await opening; open(); };
  const meter = setInterval(() => {
    if (closed) return clearInterval(meter);
    if (!mic) return void (lvl.firstChild.style.width = "0");
    const p = mic.level();
    heard = Math.max(heard, p);
    lvl.firstChild.style.width = Math.max(0, Math.min(100, (20 * Math.log10(p + 1e-6) + 66) * 1.6)) + "%";   // −66 dB … −3 dB
    const t = heard < .0008 && Date.now() - since > 4000 ? "Ik hoor niets. Kies een andere microfoon, of kijk of hij aanstaat in de instellingen van je computer." : "Speel iets: de balk moet bewegen.";
    if (micTxt.textContent !== t) micTxt.textContent = t;
  }, 90);
  const start = async () => {
    if (busy) return stopMetronome();
    ensureAudio(); stopMetronome();
    busy = true;
    if (opening) await opening;
    if (!mic && !await open()) { busy = false; if (!closed) toast(micTxt.textContent, 5000); return; }
    if (closed) return closeMic();
    mic.start();
    const one = 4 / unit, beatLen = 60 / (bpm * ctx.k), beats = bars * count, bs = drums ? readBeat(ctx.beat) : [], cfg = { bars, bpm };
    if (bs.length) await loadDrums();
    if (closed) return closeMic();
    let t0 = 0, done = false, timer = null;
    const lat = latency();
    set.inert = true; recBtn.textContent = ""; recBtn.append(icon("stop", 18), " Stop"); big.classList.add("on");
    startBand({ bpm: bpm * ctx.k * one, countIn: false, onStop: () => {
      clearInterval(timer); busy = false;
      if (mic) { const x = done && !closed ? mic.take(t0 + lat - .3, t0 + lat + beats * beatLen + .6) : null; if (x) return checkRiff(ctx, x, Object.assign({ tick, drums }, cfg), ov); }
      if (!closed) idle();
    }, nextBar: i => {
      const pre = i === 0, b = bs.length ? bs[(i - 1 + bs.length) % bs.length] : null;
      return { len: count * one, count, unit, events: i > bars ? [] : Array.from({ length: count }, (_, n) => ({ at: n * one, play: (t, q, later) => {
        if (i === 1 && n === 0) t0 = t;
        if (pre || tick || !bs.length) click(t, n === 0, pre ? "count" : "");
        later(t, () => { big.textContent = pre ? String(count - n) : (i - 1) * count + n + 1 + " / " + beats; what.textContent = pre ? "Eén maat aftellen, dan spelen" : "Opname loopt"; });
      } })).concat(!pre && b ? b.hits.map(h => ({ at: h.at, play: (t, q) => drum(t, h.v, h.dur && h.dur * q, drumsOut()) })) : []) };
    } });
    timer = setInterval(() => { if (t0 && audio.currentTime > t0 + lat + beats * beatLen + .8) { done = true; stopMetronome(); } }, 40);
  };
  recBtn.onclick = start;
  const step = (d, label, ic) => el("button", { type: "button", class: "fp-step", "aria-label": label, onclick: () => setBpm(bpm + d) }, icon(ic, 18));
  const set = el("div", null,
    el("p", { class: "label" }, "Maten"), barsBox,
    el("div", { class: "row jam-tempo" }, el("span", { class: "label grow", style: "margin:0" }, "Tempo"), step(-5, "Langzamer", "minus"), tempo, step(5, "Sneller", "plus")),
    ctx.beat ? [el("p", { class: "label" }, "Je hoort"), el("div", { class: "riff-row" }, swatch("Metronoom", tick, v => { tick = v; }), swatch("Drums", drums, v => { drums = v; }))] : null);
  const ov = sheet("Riff opnemen", [el("p", { class: "label" }, "Microfoon"), micSel, lvl, micTxt, set, big, what, el("p", { class: "hint" }, "Zet een koptelefoon op, liefst met een draad: dan komt de klik niet in je opname."), el("div", { class: "form-bar riff-bar-foot" }, recBtn)], () => { closed = true; closeMic(); });
  setBpm(bpm); idle(); open();
}

// ---- check what you recorded: is it on the beat? ----
// x: samples from .3 s before the first beat to .6 s after the last; shift: seconds it is late
function checkRiff(ctx, x, { bars, bpm, tick, drums }, before) {
  const { count, unit } = ctx.meter, beats = bars * count, beatLen = 60 / (bpm * ctx.k), secs = beats * beatLen, RATE = 24000, LEAD = .3;
  let top = 0; for (let i = 0; i < x.length; i++) top = Math.max(top, Math.abs(x[i]));
  if (top < .0008) { toast("Ik hoorde niets. Staat je microfoon aan?", 4000); before.remove(); return recordRiff(Object.assign({}, ctx, { bpm, take: { bars, tick, drums } })); }
  before.remove();
  const auto = lateBy(x, LEAD, beatLen / perBeat({ unit }), perBeat({ unit }));
  let shift = auto, playing = false, saving = false;
  const r = { id: rid(), name: "", bars, count, unit, bpm: bpm * ctx.k, shown: bpm, fid: "riff-" + rid() };
  const cv = el("canvas", { class: "riff-wave", width: 680, height: 120, role: "img", "aria-label": "Opname" });
  const draw = () => {
    const g = cv.getContext("2d"), W = cv.width, H = cv.height, css = getComputedStyle(document.documentElement), from = LEAD + shift;
    g.clearRect(0, 0, W, H);
    for (let b = 0; b <= beats; b++) { g.fillStyle = css.getPropertyValue(b % count ? "--line" : "--accent") || "#a33"; g.fillRect(Math.min(W - 2, b / beats * W), 0, 2, H); }
    g.fillStyle = css.getPropertyValue("--ink") || "#111";
    for (let px = 0; px < W; px += 3) { let p = 0; const a = Math.floor((from + px / W * secs) * RATE), z = Math.floor((from + (px + 3) / W * secs) * RATE); for (let i = a; i < z; i++) p = Math.max(p, Math.abs(x[i] || 0)); const h = Math.max(1, p / top * H * .46); g.fillRect(px, H / 2 - h, 2, h * 2); }
  };
  const ready = () => { const y = cut(x, LEAD + shift, secs); keepRec(r.fid, y); return y; };
  const hearBtn = el("button", { type: "button", class: "form-hear" });
  const drawHear = on => { playing = on; hearBtn.textContent = ""; hearBtn.append(icon(on ? "stop" : "play", 18), el("span", null, on ? "Stop" : "Beluister")); };
  const listen = () => { if (playing) return stopMetronome(); hear(r, { bpm, k: ctx.k, click: () => tick, beat: ctx.beat, drums: () => drums, onStop: () => drawHear(false) }); drawHear(true); };
  hearBtn.onclick = listen;
  // the same bars, tempo and switches again
  const retake = () => { ov.remove(); recordRiff(Object.assign({}, ctx, { bpm, take: { bars, tick, drums } })); };
  const slide = el("input", { type: "range", min: -150, max: 150, step: 5, value: 0, class: "mtr-slider", "aria-label": "Past het niet precies op de tel?" });
  slide.oninput = () => { shift = auto - slide.value / 1000; draw(); };
  slide.onchange = ready;
  const used = allRiffs().map(q => q.name), free = () => { let i = 1; while (used.includes("Riff " + i)) i++; return "Riff " + i; };
  const name = el("input", { type: "text", "data-notr": "", maxlength: 40, placeholder: free() });
  const save = el("button", { type: "button", class: "primary sheet-close" }, "Riff gebruiken");
  save.onclick = async () => {
    if (saving) return;
    saving = true; save.disabled = true; stopMetronome();
    r.name = name.value.trim() || free();
    try { const data = await recB64(ready()); if (ctx.save) { r.fid = await ctx.save(data, r); keepRec(r.fid, ready()); } else await store.putFile(r.fid, { name: r.name, mime: "audio/x-practime-riff", size: Math.round(data.length * 3 / 4) }, data); }
    catch (e) { saving = false; save.disabled = false; return toast("Opslaan mislukt: " + (e.code || e.message)); }
    ov.remove(); ctx.add(r);
  };
  const ov = sheet("Controleer je opname", [cv,
    el("p", { class: "hint" }, "De lijnen zijn de tellen. De app herhaalt precies dit stuk."),
    el("button", { type: "button", class: "riff-again sheet-close", onclick: retake }, icon("mic", 18), "Opnieuw opnemen"),
    el("p", { class: "label" }, "Past het niet precies op de tel?"), slide,
    el("div", { class: "riff-ends" }, el("small", null, "Vroeger"), el("small", null, "Later")),
    el("p", { class: "label" }, "Je hoort"),
    el("div", { class: "riff-row" }, swatch("Metronoom", tick, v => { tick = v; }), ctx.beat ? swatch("Drums", drums, v => { drums = v; if (!v) hush(); }) : null),
    el("label", { class: "field" }, "Naam", name),
    el("p", { class: "hint" }, ctx.save ? "Je leerling krijgt deze opname mee met het huiswerk." : "Bewaard op je account, dus ook op je andere toestellen."),
    el("div", { class: "form-bar riff-bar-foot" }, save, hearBtn)]);
  // closing without keeping it asks first: a take can't be got back
  ov.canClose = () => ask("Deze opname weggooien?", { yes: "Weggooien", danger: true });
  ready(); drawHear(false); draw();
}

// the tab, for who wants to see it (a drummer usually doesn't): a tick box, remembered on this device
function tabBox(r) {
  const pre = el("pre", { class: "tab" + (r.bars > 8 ? " long" : ""), "data-notr": "", hidden: !prefs.riffTab }, riffTab(r, innerWidth > 700 ? 2 : 1));
  const box = el("input", { type: "checkbox", checked: !!prefs.riffTab, onchange: () => { prefs.riffTab = box.checked; savePrefs(); pre.hidden = !box.checked; } });
  return el("div", null, el("label", { class: "check riff-show" }, box, el("span", null, "Toon de tab")), pre);
}
// the tab of a written riff, or what a recording can do at this tempo (beats a minute)
const riffInfo = (r, bpm) => r.fid
  ? el("p", { class: "hint" }, riffAt(r, bpm) ? "Opgenomen op " + r.shown + " bpm" : "Opgenomen op " + r.shown + " bpm: te ver van dit tempo om mee te spelen.")
  : tabBox(r);

// the riffs that go with a homework exercise (screens/teacher.js): hear, change, take away, add. list is changed in place;
// stage() → { meter, k, bpm, beat }, null (nothing can play along with this exercise) or undefined (the form isn't filled in yet)
function riffRows(list, stage, ctx, changed) {
  const box = el("div", { class: "riff-list" });
  const at = () => Object.assign({}, ctx, stage(), { add: r => { const i = list.findIndex(x => x.id === r.id); if (i < 0) list.push(r); else list[i] = r; draw(); changed(r); } });
  const open = go => { const st = stage(); if (st) go(Object.assign(at(), st)); else if (st === null) toast("Bij deze oefening kan geen riff meespelen.", 4000); };
  const draw = () => {
    box.textContent = "";
    list.forEach(r => box.append(el("div", { class: "riff-item" }, playBtn(r, () => stage() ? at() : null),
      el("div", { class: "grow" }, el("b", { "data-notr": "" }, r.name), aboutLine(r)),
      r.fid ? "" : el("button", { type: "button", class: "ghost icon-btn", "aria-label": "Bewerken", title: "Bewerken", onclick: () => open(c => { stopMetronome(); writeRiff(c, r); }) }, icon("edit", 18)),
      el("button", { type: "button", class: "ghost icon-btn", "aria-label": "Weg", title: "Weg", onclick: () => { stopMetronome(); list.splice(list.indexOf(r), 1); draw(); changed(); } }, icon("x", 18)))));
    box.append(el("button", { type: "button", class: "hw-add", onclick: () => open(addRiff) }, icon("plus", 20), "Riff toevoegen"));
  };
  draw();
  return box;
}

export { aboutLine, addRiff, allRiffs, dropRiffFiles, playBtn, riffRows, riffInfo, writeRiff };
