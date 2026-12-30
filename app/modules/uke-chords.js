import { ownOn } from "../core/backing.js";
import { el, pad, put, toast, todayKey } from "../core/dom.js";
import { audio, metro, stopMetronome } from "../core/metronome.js";
import { secState, setSec } from "../core/state.js";
import { PROGS, QUAL, parseRoman, progName, progShort, progTokens } from "../guitar/chords.js";
import { chordCell } from "../guitar/neck.js";
import { click, ensureAudio, startSeq, strum } from "../guitar/sound.js";
import { NOTES_F, NOTES_S, ROOTS, mod12, pcOf, tuningKeyOf, tuningOf, tuningSuffix, tuningsFor } from "../guitar/theory.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: ukulele chords =================
// Two modes, like the guitar's: "wisselen" = change between chords you pick, "schema" = a progression (the guitar's
// list, guitar/chords.js PROGS) in a key. Shapes: the ones every ukulele chart has for G C E A (and low G, same
// fingering); otherwise (another tuning, a rarer chord) worked out: every chord tone, a stretch of at most 4 frets,
// as low on the neck as can be. ▶ strums each chord for its beats with a click; "1 minuut wisselen" as on guitar.
// Item fields: mode, chords (names), root + prog (schema), beats, tuning.
const STD = {
  C: "0003", Cm: "0333", C7: "0001", Cmaj7: "0002", Cm7: "3333", Csus4: "0013",
  D: "2220", Dm: "2210", D7: "2223", Dm7: "2213", Dmaj7: "2224", Dsus4: "0230",
  E: "1402", Em: "0432", E7: "1202", Em7: "0202",
  F: "2010", Fm: "1013", F7: "2310", Fmaj7: "5500",
  G: "0232", Gm: "0231", G7: "0212", Gm7: "0211", Gmaj7: "0222", Gsus4: "0233",
  A: "2100", Am: "2000", A7: "0100", Am7: "0000", Amaj7: "1100", Asus4: "2200",
  Bb: "3211", Bbm: "3111", Bb7: "1211", B: "4322", Bm: "4222", B7: "2322", Bm7: "2222"
};
const COMMON = ["C", "Am", "F", "G", "G7", "Dm", "Em", "D", "A", "A7", "C7", "E7", "D7", "Bb", "Bm", "E"];
const SUF = { "": "maj", m: "min", "7": "7", m7: "m7", maj7: "maj7", dim: "dim", aug: "aug", sus2: "sus2", sus4: "sus4", m7b5: "m7b5" };
const parseName = n => { const m = String(n).match(/^([A-G][#b]?)(.*)$/); return m && SUF[m[2]] != null ? { root: m[1], pc: pcOf(m[1]), q: SUF[m[2]] } : null; };
const sameNote = (a, b) => pcOf(a) === pcOf(b);

// a playable shape: every chord tone (a 7th chord may leave out the fifth), at most 4 frets apart
function findShape(pc, q, open) {
  const iv = QUAL[q].iv, tones = iv.map(x => mod12(pc + x)), need = iv.length >= 4 ? tones.filter((_, i) => i !== 2) : tones;
  let best = null;
  for (let base = 1; base <= 10; base++) {
    const opts = open.map(o => [0, base, base + 1, base + 2, base + 3].filter((f, i, a) => a.indexOf(f) === i && tones.includes(mod12(o + f))));
    const walk = (s, frets) => {
      if (s === open.length) {
        const held = frets.filter(f => f > 0), span = held.length ? Math.max(...held) - Math.min(...held) : 0;
        if (span > 3) return;
        const notes = frets.map((f, i) => mod12(open[i] + f));
        if (!need.every(t => notes.includes(t))) return;
        const score = frets.reduce((a, b) => a + b, 0) + span * 2;
        if (!best || score < best.score) best = { frets: frets.slice(), score };
        return;
      }
      opts[s].forEach(f => { frets.push(f); walk(s + 1, frets); frets.pop(); });
    };
    walk(0, []);
  }
  return best ? best.frets : null;
}
// "Am" → { name, frets, open } for this tuning
function shapeOf(name, tun) {
  const T = TUN(tun), c = parseName(name);
  if (!c) return null;
  if (T.std) {
    const key = Object.keys(STD).find(k => { const x = parseName(k); return x && x.q === c.q && sameNote(x.root, c.root); });
    if (key) return { name, frets: STD[key].split("").map(Number), open: T.open };
  }
  const frets = findShape(c.pc, c.q, T.open);
  return frets ? { name, frets, open: T.open } : null;
}
const TUN = tun => { const T = tuningOf({ instrument: "ukulele", tuning: tun }), k = tuningKeyOf({ instrument: "ukulele", tuning: tun }); return { open: T.open, std: k === "uke" || k === "ukelowg" }; };
function progChords(d) {
  const toks = progTokens(d).map(parseRoman);
  if (!toks.length || toks.some(t => !t)) return [];
  const minor = toks[0].qual === "min" || toks[0].qual === "m7";
  const names = /b/.test(d.root) || (minor ? ["D", "G", "C", "F"] : ["F"]).includes(d.root) ? NOTES_F : NOTES_S;
  return toks.map(t => { const n = names[mod12(pcOf(d.root) + t.semis)] + QUAL[t.qual].sym, sh = shapeOf(n, d.tuning); return sh ? Object.assign(sh, { roman: t.roman }) : null; }).filter(Boolean);
}
const chordsOf = d => d.mode === "schema" ? progChords(d) : (d.chords || []).map(n => shapeOf(n, d.tuning)).filter(Boolean);

const ukeChordsModule = {
  id: "ukeChords", kind: "ukeakkoorden", instrument: "ukulele",
  addLabel: "♯ Akkoorden (ukulele)", formName: "akkoorden (ukulele)", emptyMessage: "Kies minstens één akkoord of een schema",
  icon: "♯", kicker: s => s.mode === "schema" ? "Akkoordenschema · ukulele" : "Akkoorden · ukulele",
  title: d => (d.mode === "schema" ? (progTokens(d).length > 5 && progShort(d) ? progShort(d) : progTokens(d).join("–")) + " in " + d.root
    : (d.chords || []).join(" – ") + " wisselen") + tuningSuffix(Object.assign({ instrument: "ukulele" }, d)),
  listen: true,
  practice(item, sec) {
    const st = secState(item, sec.key), chords = chordsOf(item), beats = +item.beats || 4, schema = item.mode === "schema";
    const grid = el("div", { class: "chords" });
    const cells = chords.map(c => { const cell = chordCell(c, () => cells.forEach(x => x.classList.toggle("now", x === cell))); if (c.roman) cell.prepend(el("div", { class: "roman" }, c.roman)); grid.append(cell); return cell; });
    const beatBox = el("div", { class: "beats" });
    for (let b = 0; b < beats; b++) beatBox.append(el("i"));
    const mark = (ci, b) => { cells.forEach((c, i) => c.classList.toggle("now", i === ci)); [...beatBox.children].forEach((x, i) => x.classList.toggle("f", i === b)); };
    const play = (t, btn) => {
      startSeq(t, 1, (i, time, later) => {
        if (i === 0 && metro && metro.visual) metro.visual.bar = beats;
        const ci = Math.floor(i / beats) % chords.length, b = i % beats;
        click(time, b === 0);
        if (b === 0 && ownOn()) strum(chords[ci].frets, time, .3, 60 / t * beats - .05, chords[ci].open);
        later(time, () => mark(ci, b));
      }, () => { btn.classList.remove("on"); mark(-1, -1); });
      btn.classList.add("on");
    };
    if (!chords.length) return { cards: [el("p", { class: "error" }, "Geen akkoorden gevonden. Tik op ✏️ om iets anders te kiezen.")], after: [], play: () => {}, playLabel: "▶", hint: "" };
    // one-minute changes, as on guitar: how many clean changes in 60 seconds
    const runs = st.runs || [], best = st.best || 0;
    const oneMin = el("section", { class: "card" });
    const drawOneMin = () => {
      oneMin.textContent = "";
      put(oneMin, el("p", { class: "label" }, "1 minuut wisselen"),
        el("p", { class: "hint", style: "margin-top:0" }, "Wissel zo vaak je kan tussen " + chords.map(c => c.name).join(" en ") + " in 60 seconden. Tik bij elke goede wissel op +1."),
        el("div", { class: "row" }, el("button", { class: "primary", onclick: startOneMin }, "⏱ Start"),
          best ? el("span", { class: "chip ok" }, "Record: " + best) : null,
          runs.length ? el("span", { class: "hint", style: "margin:0" }, "Laatste: " + runs.slice(-5).map(r => r.n).join(", ")) : null));
    };
    function startOneMin() {
      stopMetronome();
      let n = 0, left = 60;
      const count = el("div", { class: "bigcount" }, "0"), time = el("div", { class: "timer" }, "1:00");
      oneMin.textContent = "";
      put(oneMin, el("p", { class: "label" }, "1 minuut wisselen"), time, count, el("button", { class: "plus", onclick: () => { n++; count.textContent = n; } }, "+1 wissel"),
        el("button", { class: "small ghost", style: "margin-top:8px", onclick: () => { clearInterval(iv); drawOneMin(); } }, "Stoppen"));
      ensureAudio(); click(audio.currentTime + .05, true);
      const iv = setInterval(() => {
        left--; time.textContent = "0:" + pad(left);
        if (left > 0) return;
        clearInterval(iv); ensureAudio(); click(audio.currentTime + .05, true); click(audio.currentTime + .3, true);
        toast(n > best && best ? "🎉 Nieuw record: " + n + "!" : n + " wissels in 1 minuut", 3500);
        setSec(item, sec.key, { runs: runs.concat([{ at: todayKey, n }]).slice(-20), best: Math.max(best, n) });
      }, 1000);
    }
    drawOneMin();
    const T = tuningOf(Object.assign({ instrument: "ukulele" }, item));
    return {
      cards: [el("section", { class: "card" },
        el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, schema ? (progName(item) || "Akkoordenschema") + " · in " + item.root : "Akkoorden"), beatBox),
        grid,
        el("p", { class: "hint", style: "margin-top:8px" }, "Tik op een akkoord om het te horen. Elk akkoord " + beats + " tel" + (beats > 1 ? "len" : "") + ". Snaren van links naar rechts: " + T.names.join(" ") + ". ○ = open snaar."))],
      after: !schema && chords.length > 1 ? [oneMin] : [], play, playLabel: "▶", hint: "▶ = metronoom, wisselt elke " + beats + " tellen", own: true, meter: { bar: beats }
    };
  },
  preview(item) {
    const box = el("div", { class: "chords" });
    chordsOf(item).forEach(c => { const cell = chordCell(c); if (c.roman) cell.prepend(el("div", { class: "roman" }, c.roman)); box.append(cell); });
    return box;
  },
  form(s, preview) {
    let mode = s.mode === "schema" ? "schema" : "wisselen", chosen = (s.chords || ["C", "Am", "F", "G"]).slice();
    const tun = sel(tuningsFor("ukulele").map(([k, v]) => [k, v.name]), tuningKeyOf(Object.assign({}, s, { instrument: "ukulele" })));
    const beats = sel([["1", "1 tel"], ["2", "2 tellen"], ["4", "4 tellen (1 maat)"], ["8", "8 tellen (2 maten)"]], String(s.beats || 4));
    const chips = el("div", { class: "chips", style: "margin:4px 0 8px" });
    const root = sel(ROOTS.map(r => [r, r]), "C"), qual = sel(Object.entries(SUF).map(([k, q]) => [k, k === "" ? "majeur" : k === "m" ? "mineur" : k]), "");
    const addBtn = el("button", { type: "button", class: "small" }, "＋ Toevoegen");
    const keyRoot = sel(ROOTS.map(r => [r, r]), s.root || "C");
    const prog = el("select");
    [...new Set(PROGS.map(p => p[3]))].forEach(g => prog.append(put(el("optgroup", { label: g }), PROGS.filter(p => p[3] === g).map(p => el("option", { value: p[1], selected: p[1] === (s.prog || "I V vi IV") }, p[2])))));
    const cur = () => mode === "schema" ? { mode, root: keyRoot.value, prog: prog.value, beats: +beats.value, tuning: tun.value } : { mode, chords: chosen.slice(), beats: +beats.value, tuning: tun.value };
    const draw = () => {
      chips.textContent = "";
      [...new Set(COMMON.concat(chosen))].forEach(n => chips.append(el("button", { type: "button", class: "small" + (chosen.includes(n) ? " on" : ""),
        onclick: () => { chosen = chosen.includes(n) ? chosen.filter(x => x !== n) : chosen.concat(n); draw(); } }, n)));
      wis.style.display = mode === "wisselen" ? "" : "none"; sch.style.display = mode === "schema" ? "" : "none";
      segW.classList.toggle("on", mode === "wisselen"); segS.classList.toggle("on", mode === "schema");
      preview.textContent = ""; preview.append(ukeChordsModule.preview(cur()));
    };
    addBtn.onclick = () => { const n = root.value + qual.value; if (!shapeOf(n, tun.value)) return toast("Geen vorm gevonden voor " + n); if (!chosen.includes(n)) chosen.push(n); draw(); };
    const wis = el("div", null, el("p", { class: "hint", style: "margin:0" }, "Tik de akkoorden aan die je wil wisselen."), chips,
      el("div", { class: "row", style: "margin:0 0 8px;align-items:flex-end" }, field("Grondtoon", root), field("Soort", qual), addBtn));
    const sch = el("div", null, el("div", { class: "grid2" }, field("Toonsoort", keyRoot), field("Schema", prog)));
    const segW = el("button", { type: "button", onclick: () => { mode = "wisselen"; draw(); } }, "Wisselen"), segS = el("button", { type: "button", onclick: () => { mode = "schema"; draw(); } }, "Schema");
    keyRoot.onchange = prog.onchange = tun.onchange = beats.onchange = draw;
    draw();
    return { content: [el("div", { class: "seg" }, segW, segS), wis, sch, el("div", { class: "grid2" }, field("Elk akkoord", beats), field("Stemming", tun)), preview],
      read: () => { const d = cur(); return d.mode === "wisselen" && !d.chords.length ? null : d.mode === "schema" && !progChords(d).length ? null : d; } };
  }
};

export { COMMON, findShape, shapeOf, ukeChordsModule };
