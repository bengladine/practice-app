import { startBand } from "../core/band.js";
import { drum, loadDrums } from "../core/drums.js";
import { el } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { INSTRUMENTS, instrumentOf } from "../core/instruments.js";
import { libraryVisible } from "../core/library.js";
import { beatMissing, stopMetronome } from "../core/metronome.js";
import { secState, setSec, songs, temposOf } from "../core/state.js";
import { PROGS, QUAL, progressionChords } from "../guitar/chords.js";
import { fretboard } from "../guitar/neck.js";
import { keyScale, scaleNotes } from "../guitar/scales.js";
import { click, loadStrings, pluck } from "../guitar/sound.js";
import { OPEN, ROOTS, SCALES, TUNINGS, mod12, noteName, pcOf } from "../guitar/theory.js";
import { keyName, keyboard } from "../piano/keyboard.js";
import { keysSound, loadKeys } from "../piano/sound.js";
import { progressionVoicings } from "../piano/voicing.js";
import { field } from "../screens/forms.js";
import { BEATS, bassSpots, beatOf, readBeat } from "./beat-data.js";
import { grooveQuery } from "./groove.js";
import { drillForm, sel } from "./index.js";
import { positionOptions } from "./scale.js";
import { strumDir } from "./strum.js";

// ================= module: jammen (kind "improviseren"; every instrument but drums) =================
// Only for the owner for now (jamOn in modules/index.js); everyone else has modules/improvise.js, which this will replace.
// A band plays in a loop, you play over it: a drum groove (or a click), a bass and chords. Without a progression only the
// drums play. The screen shows what fits the chord that sounds now: on the keyboard (piano, organ) or the neck (guitar,
// bass) its chord tones (the root red), the scale of the key, or both; for the others the names of the notes; the next
// chord is shown too, so you can aim for it. On the screen: another groove, the tempo slider (works while it plays), and
// drums / bass / chords on or off (to play that part yourself); the groove and what is off are kept (secState .jam).
// Item fields: root, prog (PROGS numerals, "" = only drums), show ("akkoord" / "ladder" / "beide"), beats (per chord: 4 = a
// whole bar / 2 = half a bar), beat (a groove as in a Drumsheet link, modules/beat-data.js; "" or missing = none), beatName,
// click (true / false: a click when there is no groove), bpm.
// Guitar and bass: two more fields: ladder ("pent" = the pentatonic, "heel" = the whole scale) and pos (a position of that
// scale, or "hals" = the whole neck).
const SHOWS = [["akkoord", "De akkoordtonen"], ["ladder", "De toonladder van het stuk"], ["beide", "Toonladder, akkoordtonen sterker"]];
const readable = beat => typeof beat === "string" && beat && readBeat(beat).length ? beat : "";
const defaults = s => ({ root: ROOTS.includes(s.root) ? s.root : "C", prog: s.prog === "" || PROGS.some(p => p[1] === s.prog) ? s.prog : PROGS[0][1],
  show: SHOWS.some(x => x[0] === s.show) ? s.show : "beide", beats: [2, 4].includes(+s.beats) ? +s.beats : 4, click: s.click !== false,
  beat: readable(s.beat), beatName: String(s.beatName || ""), bpm: +s.bpm || 80 });
const progName = prog => (PROGS.find(p => p[1] === prog) || [, , prog])[2];
const insOf = s => instrumentOf(Object.assign({ kind: "improviseren" }, s));
const NECKS = { guitar: { open: OPEN }, bass: { open: TUNINGS.bas.open, tuning: "bas" } };
const chordsOf = d => d.prog ? progressionVoicings(d) : [];
const beatName = d => d.beatName || (beatOf(d.beat) || { name: "Groove" }).name;
const scaleFor = (d, chords) => keyScale(d, chords, /blues/i.test(progName(d.prog)));
// guitar and bass: the scale you play, five notes or all of them (a blues keeps its blue note)
const gtrScale = (d, chords) => { const t = scaleFor(d, chords); return d.ladder === "heel" || t === "blues" ? t : SCALES[t].minor ? "pentmin" : "pentmaj"; };
const gtrDefaults = (s, chords) => {
  const d = Object.assign(defaults(s), { ladder: s.ladder === "heel" ? "heel" : "pent" });
  const n = SCALES[gtrScale(d, chords || chordsOf(d))].iv.length;
  return Object.assign(d, { pos: s.pos === "hals" || (+s.pos >= 1 && +s.pos <= n) ? String(s.pos) : "1" });
};
const SHOWS_GTR = SHOWS.map(([k, t]) => [k, k === "ladder" ? "De toonladder" : t]);
const LADDERS = [["pent", "Pentatonisch (5 noten)"], ["heel", "De hele toonladder"]];
const LO = 48, HI = 83;                                            // C3 … B5: room for the right hand to roam

// ---- what you see: draw(i) shows chord i ----
// neckFor(d, ins)(i): the neck for chord i. In a position the frets shown stay the same, only the colours change.
function neckFor(d, ins) {
  const { open, tuning } = NECKS[ins];
  const chords = progressionVoicings(d), scale = gtrScale(d, chords), sc = SCALES[scale], key = pcOf(d.root);
  const inScale = x => sc.iv.includes(x) || x === sc.blue;
  const box = scaleNotes(d.root, scale, d.pos, open).map(n => n.f), hals = d.pos === "hals";
  const lo = hals ? 0 : Math.min(...box), hi = hals ? 15 : Math.max(...box);
  return i => {
    const c = chords[i], tones = QUAL[c.qual].iv.map(x => mod12(c.pc + x)), notes = [];
    open.forEach((o, s) => { for (let f = lo; f <= hi; f++) {
      const p = o + f, pc = mod12(p), n = { s, f, p, d: mod12(pc - key) };
      if (tones.includes(pc) && d.show !== "ladder") notes.push(Object.assign(n, { cls: pc === c.pc ? "root" : "", txt: noteName(c.name.match(/^[A-G][#b]?/)[0], c.qual, p) }));
      else if (inScale(n.d) && d.show !== "akkoord") notes.push(Object.assign(n, { cls: d.show === "ladder" ? (n.d === 0 ? "root" : "") : "soft", txt: d.show === "ladder" ? noteName(d.root, scale, p) : "" }));
    } });
    return fretboard({ root: d.root, type: scale, pos: d.pos, win: [lo === 0 ? 0 : lo - 1, Math.max(hi, lo + 3)], title: "hals", tuning, instrument: ins }, notes, "geen");
  };
}
// the keyboard: scale notes faint, chord tones strong, the chord's root red
function keysFor(d) {
  const chords = chordsOf(d), scale = scaleFor(d, chords), sIv = SCALES[scale].iv.concat(SCALES[scale].blue != null ? [SCALES[scale].blue] : []);
  const keyPc = pcOf(d.root), flats = /b/.test(chords[0].name);
  return i => {
    const c = chords[i], tones = QUAL[c.qual].iv.map(x => mod12(c.pc + x)), marks = {};
    for (let m = LO; m <= HI; m++) {
      const pc = mod12(m), inChord = tones.includes(pc), inScale = sIv.some(x => mod12(keyPc + x) === pc);
      if (inChord && d.show !== "ladder") marks[m] = { cls: pc === c.pc ? "root" : "in", label: keyName(m, flats) };
      else if (inScale && d.show !== "akkoord") marks[m] = { cls: d.show === "ladder" && pc === keyPc ? "root" : "soft", label: "" };
    }
    return keyboard(LO, HI, marks);
  };
}
// the other instruments: the names of the notes
function namesFor(d) {
  const chords = chordsOf(d), scale = scaleFor(d, chords), sc = SCALES[scale], key = pcOf(d.root);
  const row = (label, names, cls) => [el("p", { class: "hint", style: "margin:8px 0 4px" }, label), el("div", { class: "chips jam-notes" + (cls || "") }, names.map(n => el("span", { class: "chip" }, n)))];
  return i => {
    const c = chords[i], root = c.name.match(/^[A-G][#b]?/)[0];
    return el("div", null, row("De akkoordtonen", QUAL[c.qual].iv.map(x => noteName(root, c.qual, c.pc + x)), " tones"),
      row("De toonladder", sc.iv.map(x => noteName(d.root, scale, key + x))));
  };
}

// ---- the band ----
const STRUM = "D-DU-UDU";
// nextBar for core/band.js. get() = what plays now ({ beat, click, off }: they can change while it plays); onChord(i)
function bandBars(d, ins, chords, get, onChord) {
  const keys = ins === "piano" || ins === "organ", gtr = ins === "guitar", { note, chord } = keysSound(ins === "organ" ? "organ" : "piano");
  const shapes = gtr && chords.length ? progressionChords({ root: d.root, prog: d.prog, style: "open" }) : [];
  const blues = !!chords.length && scaleFor(d, chords) === "blues", cache = {};
  let slot = 0;                                                    // chords played so far
  return b => {
    const now = get(), bars = now.beat ? cache[now.beat] || (cache[now.beat] = readBeat(now.beat)) : [], bar = bars.length ? bars[b % bars.length] : null;
    const len = bar ? bar.len : 4, events = [], add = (part, at, play) => events.push({ at, play: (t, q, later) => { if (!get().off.includes(part)) play(t, q, later); } });
    if (bar) bar.hits.forEach(h => add("drums", h.at, (t, q) => drum(t, h.v, h.dur && h.dur * q)));
    else if (now.click) for (let i = 0; i < len; i++) add("drums", i, t => { if (!beatMissing(i, len)) click(t, i === 0); });
    if (chords.length) for (let k = 0, n = d.beats === 2 ? 2 : 1, span = len / n; k < n; k++) {
      const ci = slot++ % chords.length, c = chords[ci], from = k * span, half = span >= 3 ? (span === 3 ? 1 : span / 2) : 0;
      events.push({ at: from, play: (t, q, later) => later(t, () => onChord(ci)) });
      // the bass: with a groove on the bass drum, otherwise the root on 1 and the fifth on 3
      if (keys && !bar) add("bass", from, (t, q) => note(t, c.lh[0], .42, q * span * .95));
      else {
        const low = 28 + mod12(c.pc - 4), up = low + QUAL[c.qual].iv[2], fifth = up <= 40 ? up : low;
        const spots = bar ? bassSpots(bar, from, from + span) : half ? [0, half] : [0];
        spots.forEach((p, i) => add("bass", from + p, (t, q) => pluck(t, half && p >= half ? fifth : low, i ? .42 : .5, q * Math.min(1.6, (i + 1 < spots.length ? spots[i + 1] : span) - p), "bass")));
      }
      // the chords: a strummed guitar (D – DU – UDU; swung on a triplet groove or a blues), or the piano / organ
      if (gtr) for (let i = 0; i < span * 2; i++) {
        const x = STRUM[i % 8], late = i % 2 && (bar ? bar.triplets : blues) ? 1 / 6 : 0;
        if (x !== "-" && shapes[ci]) add("chords", from + i / 2 + late, (t, q) => strumDir({ frets: shapes[ci].frets, open: OPEN }, t, x === "D", x === "D" ? .15 : .1, q * .9));
      } else {
        add("chords", from, (t, q) => chord(t, c.rh, .32, q * Math.min(1.9, half || span)));
        if (half) add("chords", from + half, (t, q) => chord(t, c.rh, .26, q * 1.8));
      }
    }
    return { len, count: bar ? bar.count : 4, unit: bar ? bar.unit : 4, events };
  };
}

// made with this module (improvise.js doesn't have a groove, "only drums", or these instruments)
const isJam = s => !!s && (!!s.beat || s.prog === "" || ["bass", "ukulele", "cello", "voice"].includes(s.instrument));
// an exercise to jam over groove q (the library's "Jam hierover")
const jamItem = (q, name, ins, bpm) => {
  const o = { kind: "improviseren", instrument: ins, root: "A", prog: "", show: "beide", beats: 4, click: true, beat: q, beatName: String(name || "").slice(0, 60), bpm: Math.max(30, Math.min(240, Math.round(bpm) || 90)) };
  if (NECKS[ins]) Object.assign(o, { ladder: "pent", pos: "1" });
  return Object.assign(o, { title: jamModule.title(o) });
};
// a groove of the library: onPick(query, name, bpm)
const pickBeat = (onPick, ok = () => true) => import("../screens/library.js").then(l => l.pickFromLibrary("drums", x => onPick(grooveQuery(x.groove), x.title, +x.bpm || 0),
  x => x.kind === "groove" && !!readable(grooveQuery(x.item.groove)) && ok(grooveQuery(x.item.groove))));

const jamModule = {
  id: "improvise", kind: "improviseren", instrument: "piano", instruments: ["piano", "organ", "guitar", "bass", "ukulele", "cello", "voice"], byInstrument: true,
  addLabel: "🎷 Jammen", formName: "jammen", emptyMessage: "Kies een akkoordenschema",
  icon: "🎷", kicker: s => "Jammen · " + INSTRUMENTS[insOf(s)].name.toLowerCase(),
  title: s => { const d = defaults(s); return d.prog ? progName(d.prog).replace(/\s*\(.*\)$/, "") + " · " + d.root : d.beat ? beatName(d) : "Enkel drums"; },   // "Jammen" is in the kicker
  defaultTempos: s => { const b = +s.bpm || 80; return [...new Set([Math.round(b * .7 / 5) * 5, Math.round(b * .85 / 5) * 5, b])]; },
  listen: true,
  practice(item, sec) {
    const ins = insOf(item), neck = !!NECKS[ins], chords = chordsOf(defaults(item)), d = neck && chords.length ? gtrDefaults(item, chords) : defaults(item);
    const key = (sec && sec.key) || "main", st = secState(item, key), saved = st.jam || {};
    // what plays: the item's groove, or the one you chose here; a bass player starts without the band's bass
    const now = { beat: saved.beat != null ? readable(saved.beat) : d.beat, click: d.click || saved.beat === "", off: Array.isArray(saved.off) ? saved.off.slice() : ins === "bass" ? ["bass"] : [] };
    let name = saved.beat ? saved.beatName || "" : d.beatName;
    const keep = () => { if (item.id) setSec(item, key, { jam: { beat: now.beat, beatName: name, off: now.off } }, true); };
    const load = () => { if (now.beat) loadDrums(); };
    load();
    if (chords.length) { loadStrings("bass"); if (ins === "guitar") loadStrings("guitar"); else loadKeys(ins === "organ" ? "organ" : "piano"); }

    // ---- the chord that sounds, and what fits it ----
    let draw = () => {}, first;
    if (chords.length) {
      const names = !neck && ins !== "piano" && ins !== "organ", view = neck ? neckFor(d, ins) : names ? namesFor(d) : keysFor(d);
      const chordNow = el("div", { class: "imp-now" }), next = el("div", { class: "imp-next" }), box = el("div", { class: neck ? "fb-wrap" : names ? "" : "kb-wrap" });
      draw = i => {
        const left = box.scrollLeft, v = view(i);          // the whole neck scrolls sideways: stay where you are
        box.textContent = ""; box.append(v.svg || v); box.scrollLeft = left;
        chordNow.textContent = chords[i].name; next.textContent = "→ " + chords[(i + 1) % chords.length].name;
      };
      draw(0);
      const label = d.root + " " + SCALES[neck ? gtrScale(d, chords) : scaleFor(d, chords)].name;
      first = el("section", { class: "card" },
        el("p", { class: "label", style: "margin-top:0" }, progName(d.prog)),
        el("div", { class: "row imp-head", style: "align-items:baseline;gap:14px;margin:0 0 8px", "data-notr": "" }, chordNow, next),
        box,
        names ? null : el("p", { class: "hint", style: "margin-top:8px" }, d.show === "akkoord" ? "Gekleurd = de noten van het akkoord dat nu klinkt (rood = grondtoon)."
          : d.show === "ladder" ? (neck ? "Gekleurd = de toonladder (" + label + ")." : "Gekleurd = de toonladder (" + label + "); die past over het hele schema.")
          : "Licht = de toonladder (" + label + "), sterk = de noten van het akkoord dat nu klinkt (rood = grondtoon)."),
        el("p", { class: "hint", style: names ? "margin-top:14px" : null }, neck && ins !== "bass" ? "Begin met twee of drie noten en laat stiltes vallen. Eindig je zin op een sterke noot, net als het akkoord wisselt: dan klinkt het alsof je solo de akkoorden volgt."
          : "Begin eenvoudig: speel alleen de grondtoon of de akkoordtonen, mee in het ritme. Daarna kleine melodietjes met de toonladder, en eindig op een akkoordtoon als het akkoord wisselt."));
    } else {
      const mine = item.id && !item.viewOnly && songs.some(s => s.id === item.id);
      first = el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, "Enkel drums"),
        el("p", { class: "hint" }, "Speel wat je wil over de beat: een riff, een toonladder of een solo."),
        mine ? el("div", { class: "row" }, el("button", { type: "button", class: "small", onclick: () => { stopMetronome(); drillForm(item.kind, item); } }, icon("plus", 16), "Akkoorden toevoegen")) : null);
    }

    // ---- the band: groove, who plays, tempo ----
    let run = null, bpm = temposOf(item, key).find(t => !(st.ticks || []).includes(t)) || temposOf(item, key)[0];
    const chips = el("div", { class: "jam-beats", role: "group", "aria-label": "Groove" });
    const own = [];                                                  // grooves that aren't in the list: the item's, the library's
    const remember = (beat, n) => { if (beat && !beatOf(beat) && !own.some(o => o.groove === beat)) own.unshift({ name: n || "Groove", groove: beat }); };
    remember(d.beat, beatName(d)); remember(now.beat, name);
    const choose = (beat, n) => { now.beat = beat; now.click = true; name = n; remember(beat, n); load(); drawChips(); keep(); };
    const chip = (text, beat, n, notr) => el("button", { type: "button", "aria-pressed": String(now.beat === beat && (!!beat || now.click)), "data-notr": notr, onclick: () => choose(beat, n) }, text);
    const drawChips = () => {
      const left = chips.scrollLeft;
      chips.textContent = "";
      chips.append(...own.map(o => chip(o.name, o.groove, o.name, "")), ...BEATS.map(b => chip(b.name, b.groove, "", "")), chip("Tik op de tel", "", "", null));
      if (libraryVisible() && item.id) chips.append(el("button", { type: "button", onclick: () => pickBeat((q, n) => { choose(q, n); chips.scrollLeft = 0; }) }, icon("library", 16), "Uit de bibliotheek"));
      chips.scrollLeft = left;
    };
    drawChips();
    const parts = chords.length ? el("div", { class: "jam-parts", role: "group" }, [["drums", "Drums"], ["bass", "Bas"], ["chords", "Akkoorden"]].map(([k, t]) => {
      const b = el("button", { type: "button", "aria-pressed": String(!now.off.includes(k)), onclick: () => {
        now.off = now.off.includes(k) ? now.off.filter(x => x !== k) : now.off.concat(k);
        b.setAttribute("aria-pressed", String(!now.off.includes(k))); set(); keep();
      } });
      const set = () => { b.textContent = ""; b.append(icon(now.off.includes(k) ? "mute" : "volume", 16), el("span", null, t)); };
      set();
      return b;
    })) : null;
    if (!parts) now.off = [];
    const MIN = 30, MAX = 240, shown = el("b", { class: "jam-bpm", "data-notr": "" });
    const slider = el("input", { type: "range", min: MIN, max: MAX, step: 1, class: "mtr-slider", "aria-label": "Tempo" });
    // the ladder's ▶ of this tempo is "on" while it plays
    const mark = () => { const root = shown.closest("main") || document; root.querySelectorAll(".ladder .lad-play").forEach(b => b.classList.toggle("on", !!run && +b.closest(".step").dataset.t === bpm)); };
    const setBpm = v => {
      bpm = Math.max(MIN, Math.min(MAX, Math.round(v)));
      shown.textContent = bpm + " bpm"; slider.value = bpm;
      if (run) { run.setBpm(bpm); mark(); }
      if (free.changed) free.changed();
    };
    slider.oninput = () => setBpm(+slider.value);
    const start = btn => {
      const bars = bandBars(d, ins, chords, () => now, draw);
      run = null;
      const r = startBand({ bpm, countIn: true, nextBar: bars, onStop: () => { run = null; if (btn) btn.classList.remove("on"); mark(); draw(0); if (free.changed) free.changed(); } });
      run = r;
      if (btn) btn.classList.add("on");
      mark();
      if (free.changed) free.changed();
    };
    // for the big ▶ at the bottom (screens/practice.js): plays at the slider's tempo
    const free = { bpm: () => bpm, on: () => !!run, toggle: () => run ? stopMetronome() : start(null) };
    setBpm(bpm);
    const step = (dir, label, ic) => el("button", { type: "button", class: "fp-step", "aria-label": label, onclick: () => setBpm(bpm + dir) }, icon(ic, 18));
    const band = el("section", { class: "card jam-band" },
      el("p", { class: "label", style: "margin-top:0" }, "Groove"), chips, parts,
      el("div", { class: "row jam-tempo" }, el("span", { class: "label grow", style: "margin:0" }, "Tempo"), step(-1, "Langzamer", "minus"), shown, step(1, "Sneller", "plus")), slider);
    // a step of the ladder: that tempo (at once when it plays already)
    const play = (t, btn) => { setBpm(t); if (!run) start(btn); };
    return { cards: [first, band], play, playLabel: "🎷", hint: "🎷 = het schema in een lus op dat tempo", free };
  },
  preview: item => {
    const d = defaults(item), chords = chordsOf(d), ins = insOf(item), what = d.beat ? beatName(d) : "";
    const line = el("p", { class: "hint", "data-notr": "" }, [chords.map(c => c.name).join(" – "), what].filter(Boolean).join(" · "));
    return NECKS[ins] && chords.length ? el("div", null, line, neckFor(gtrDefaults(item), ins)(0).svg) : line;
  },
  // another groove or instrument in the form: what you chose on the screen starts over
  onEdit(old, data) {
    if ((old.beat || "") !== (data.beat || "") || (data.instrument && data.instrument !== old.instrument)) data.sections = { main: Object.assign({}, secState(old, "main"), { jam: null }) };
  },
  form(s, preview, ins) {
    const neck = NECKS[ins], keys = ins === "piano" || ins === "organ", fresh = s.prog === undefined && s.beat === undefined;
    const d0 = neck && s.prog !== "" ? gtrDefaults(s) : defaults(s);
    const root = sel(ROOTS.map(r => [r, r]), d0.root), prog = sel([...PROGS.map(p => [p[1], p[2]]), ["", "Enkel drums, zonder akkoorden"]], d0.prog), show = sel(neck ? SHOWS_GTR : SHOWS, d0.show);
    const beats = sel([["4", "4 tellen per akkoord"], ["2", "2 tellen per akkoord"]], String(d0.beats));
    const bpm = el("input", { type: "number", min: 30, max: 240, value: d0.bpm });
    const ladder = neck ? sel(LADDERS, d0.ladder || "pent") : null, pos = neck ? el("select") : null;
    // the grooves: the item's own one (from the library), the app's, the ones in your list; or a click, or nothing
    const list = BEATS.map(b => ({ name: b.name, groove: b.groove, bpm: b.bpm }));
    const addOwn = (groove, name, b) => { if (readable(groove) && !list.some(x => x.groove === groove)) list.push({ name, own: name, groove, bpm: b }); };
    addOwn(d0.beat, beatName(d0), d0.bpm);
    (songs || []).filter(x => x.kind === "groove").forEach(x => addOwn(x.groove, String(x.title || "Groove").slice(0, 60), +x.bpm || 0));
    const beat = el("select"), start = fresh ? BEATS[0].groove : d0.beat;
    const drawBeats = val => { beat.textContent = ""; beat.append(...list.map((x, i) => el("option", { value: String(i), selected: x.groove === val, "data-notr": "" }, x.name)),
      el("option", { value: "tik", selected: !val && d0.click }, "Tik op de tel"), el("option", { value: "geen", selected: !val && !d0.click }, "Geen drums")); };
    drawBeats(start);
    let picked = start ? String(list.findIndex(x => x.groove === start)) : d0.click ? "tik" : "geen";
    const cur = () => {
      const g = list[+(beat.value || picked)] && !["tik", "geen"].includes(beat.value) ? list[+(beat.value || picked)] : null, free = prog.value === "";
      const o = { root: root.value, prog: prog.value, show: show.value, beats: +beats.value, beat: g ? g.groove : "", beatName: (g && g.own) || "",
        click: beat.value !== "geen", bpm: Math.max(30, Math.min(240, Math.round(+bpm.value) || 80)) };
      if (neck) Object.assign(o, { ladder: ladder.value, pos: (!free && pos.value) || d0.pos || "1" });
      return o;
    };
    const chordRows = el("div"), draw = () => {
      const d = cur();
      chordRows.hidden = !d.prog;
      if (neck && d.prog) {     // the positions of the scale that goes with this progression
        pos.textContent = "";
        positionOptions(d.root, gtrScale(d, chordsOf(d)), neck.open).filter(o => o[0] !== "oct").forEach(([k, t]) => pos.append(el("option", { value: k, selected: k === d.pos }, t)));
      }
      preview.textContent = ""; preview.append(jamModule.preview(Object.assign(cur(), { instrument: ins })));
    };
    chordRows.append(...[neck ? el("div", { class: "grid2" }, field("Toonsoort", root), field("Toonladder", ladder)) : field("Toonsoort", root),
      neck ? el("div", { class: "grid2" }, field("Positie", pos), field("Op de hals", show)) : keys ? field("Op het klavier", show) : null, field("Duur", beats)].filter(Boolean));
    // another groove brings its own tempo, unless you typed one
    let typed = !fresh;
    bpm.addEventListener("input", () => { typed = true; });
    beat.onchange = () => { picked = beat.value; const g = list[+beat.value]; if (g && g.bpm && !typed) bpm.value = g.bpm; draw(); };
    const lib = libraryVisible() ? el("button", { type: "button", class: "small", style: "margin:-6px 0 14px", onclick: () => pickBeat((q, n, b) => {
      addOwn(q, String(n || "Groove").slice(0, 60), b); drawBeats(q); beat.onchange(); }) }, icon("library", 16), "Uit de bibliotheek") : null;
    [root, prog, ladder, pos].forEach(x => { if (x) x.onchange = draw; }); draw();
    return { content: [field("Schema", prog), chordRows, field("Groove", beat), ...(lib ? [lib] : []),
      field("Doeltempo (bpm)", bpm, "De trap gaat 70% → 85% → 100%."), preview], read: cur };
  }
};

export { isJam, jamItem, jamModule, pickBeat };
