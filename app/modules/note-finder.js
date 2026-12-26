import { note as noteText } from "../core/i18n.js";
import { el, prefs, put, savePrefs, toast } from "../core/dom.js";
import { audio, metro, setMetro, stopMetronome } from "../core/metronome.js";
import { secState, setSec, temposOf } from "../core/state.js";
import { startMic, stopMic } from "../guitar/mic.js";
import { fretboard } from "../guitar/neck.js";
import { instrumentOf } from "../core/instruments.js";
import { ensureAudio, pluck } from "../guitar/sound.js";
import { TUNINGS, mod12, noteName, pcOf, tuningKeyOf, tuningOf, tuningSuffix, tuningsFor } from "../guitar/theory.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ---- note games on the neck ----
const NATURALS = ["C", "D", "E", "F", "G", "A", "B"];
const ALL_NAMES = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"];
const pick = a => a[Math.floor(Math.random() * a.length)];
function notenCards(item, sec) {
  const st = secState(item, sec.key);
  const T = tuningOf(item), ins = instrumentOf(item);
  const hi = +item.frets || 12;
  const every = T.open.map((_, i) => i);   // all strings: 6 on a guitar, 4 or 5 on a bass
  const strings = (item.strings && item.strings.length ? item.strings.filter(i => i < every.length) : every).slice().sort();
  const board = el("div", { class: "fb-wrap" });
  const newBoard = () => {
    const fb = fretboard({ root: "C", type: "majeur", pos: "hals", hi, title: "hals", tuning: item.tuning, instrument: item.instrument }, [], "geen");
    board.textContent = ""; board.append(fb.svg); return fb;
  };
  let fb = newBoard();
  const big = el("div", { class: "notebig" }, "–");
  const sub = el("div", { class: "notesub" });
  const status = el("div", { class: "row", style: "margin:6px 0 0" });
  const where = (pc, onStr) => {
    const out = [];
    (onStr || every).forEach(s => { for (let f = 0; f <= hi; f++) if (mod12(T.open[s] + f) === pc) out.push({ s, f, p: T.open[s] + f }); });
    return out;
  };

  if (item.mode === "flits") {
    const pool = item.all ? ALL_NAMES : NATURALS;
    const prompt = item.prompt || "naam";           // "naam" | "beide" | "geluid" (ear training)
    let game = null;
    const again = el("button", { class: "small", style: "display:none", onclick: () => { if (game && game.cur) { game.ignoreUntil = performance.now() + 1300; pluck(audio.currentTime + .02, game.cur.spot.p, .45, 1.2, ins); } } }, "🔊 Nog eens");
    const micBtn = el("button", { class: "small" + (prefs.mic ? " on" : "") }, prefs.mic ? "🎤 Luistert mee" : "🎤 Microfoon uit");
    const micLvl = el("span", { class: "miclvl" }, el("i"));
    const score = el("div", { class: "row", style: "margin:6px 0 0" });
    const drawScore = () => {
      score.textContent = "";
      if (!game) return;
      const avg = game.times.length ? game.times.reduce((a, b) => a + b, 0) / game.times.length : 0;
      put(score, el("span", { class: "chip" }, "Noot " + game.n),
        prefs.mic ? el("span", { class: "chip ok" }, game.ok + " goed") : null,
        prefs.mic && game.n - game.ok - (game.revealed ? 0 : 1) > 0 ? el("span", { class: "chip pin" }, (game.n - game.ok - (game.revealed ? 0 : 1)) + " te laat") : null,
        prefs.mic && avg ? el("span", { class: "chip" }, "gem. " + avg.toFixed(1) + " s") : null);
    };
    const setMic = async on => {
      if (on) {
        const ok = await startMic(onPitch, lvl => { micLvl.firstChild.style.width = Math.min(100, lvl * 400) + "%"; });
        if (!ok) { toast("Geen toegang tot de microfoon. Sta het toe in je browser en probeer opnieuw.", 4000); on = false; }
      } else stopMic();
      prefs.mic = on; savePrefs();
      micBtn.classList.toggle("on", on); micBtn.textContent = on ? "🎤 Luistert mee" : "🎤 Microfoon uit";
      micLvl.style.display = on ? "" : "none";
      drawScore();
    };
    micBtn.onclick = () => setMic(!prefs.mic);
    micLvl.style.display = prefs.mic ? "" : "none";
    let hold = { pc: -1, n: 0 };
    function onPitch(pc) {
      if (!game || !game.cur || game.revealed || performance.now() < game.ignoreUntil) return;
      // the same note a few frames in a row = really played (not a passing harmonic)
      hold = hold.pc === pc ? { pc, n: hold.n + 1 } : { pc, n: 1 };
      if (pc === game.cur.pc && hold.n >= 3) reveal(true);
    }
    function next() {
      if (!game) return;
      fb.clear();
      let name; do name = pick(pool); while (game.cur && pool.length > 1 && pcOf(name) === game.cur.pc);
      const pc = pcOf(name), s = item.withString ? pick(strings) : null;
      const spots = where(pc, s != null ? [s] : strings);
      const spot = pick(spots);
      game.cur = { name, pc, s, spots, spot };
      game.revealed = false; game.n++; game.t0 = performance.now(); hold = { pc: -1, n: 0 };
      big.textContent = prompt === "geluid" ? "🔊 ?" : noteText(name);
      sub.textContent = (prompt === "geluid" ? "Welke noot is dit? Speel hem na" : "Speel deze noot") +
        (s != null ? " op de " + noteText(T.names[s]) + "-snaar" : strings.length < every.length ? " op " + strings.map(x => noteText(T.names[x])).join(", ") : "") + ".";
      again.style.display = prompt === "naam" ? "none" : "";
      game.ignoreUntil = performance.now() + 250;
      if (prompt !== "naam") { ensureAudio(); pluck(audio.currentTime + .05, spot.p, .45, 1.2, ins); game.ignoreUntil = performance.now() + 1400; }
      drawScore();
      // with the microphone the time is the limit; without it the answer comes at ¾ of the time
      game.timer = setTimeout(() => reveal(false), (prefs.mic ? game.t : game.t * .75) * 1000);
    }
    function reveal(ok) {
      if (!game || game.revealed) return;
      clearTimeout(game.timer);
      const c = game.cur, took = (performance.now() - game.t0) / 1000;
      game.revealed = true;
      if (ok) { game.ok++; game.times.push(took); }
      big.textContent = (ok ? "✓ " : "") + noteText(c.name);
      sub.textContent = ok ? "Goed! " + took.toFixed(1) + " s" : prefs.mic ? "Te laat – hier ligt " + c.name + ":" : "Hier ligt " + c.name + ":";
      (c.s != null ? c.spots : c.spots).forEach(sp => fb.addDot(sp, ok ? "good" : "ans", c.name));
      if (!ok || prompt === "geluid") { ensureAudio(); pluck(audio.currentTime + .02, c.spot.p, .45, 1.2, ins); }
      game.ignoreUntil = performance.now() + 1500;
      drawScore();
      game.timer = setTimeout(next, prefs.mic ? 1100 : game.t * 250);
    }
    const play = (t, btn) => {
      stopMetronome();
      game = { t, n: 0, ok: 0, times: [], cur: null };
      setMetro({ bpm: t, timer: null, onStop: () => {
        if (game) clearTimeout(game.timer);
        if (game && prefs.mic && game.ok) {
          const avg = game.times.reduce((a, b) => a + b, 0) / game.times.length;
          toast(game.ok + " van " + game.n + " goed, gemiddeld " + avg.toFixed(1) + " s", 3500);
        }
        game = null; btn.classList.remove("on"); big.textContent = "–"; sub.textContent = ""; again.style.display = "none"; fb.clear(); drawScore();
      } });
      btn.classList.add("on");
      next();
    };
    if (prefs.mic) setTimeout(() => setMic(true), 0);
    const how = { naam: "Je ziet de naam van de noot.", beide: "Je ziet en hoort de noot.", geluid: "Je hoort alleen de noot (op gehoor)." }[prompt];
    const cards = [el("section", { class: "card" },
      el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, "Flitsnoot"),
        el("span", { class: "row", style: "margin:0" }, micLvl, micBtn)),
      big, sub, el("div", { class: "row", style: "margin:4px 0 0" }, again), score, board,
      el("p", { class: "hint", style: "margin-top:8px" }, how + " Speel hem; " +
        (prefs.mic ? "de microfoon hoort of hij juist is." : "daarna zie en hoor je waar hij ligt.") + " " +
        (item.all ? "Alle 12 noten, met # en b door elkaar." : "Alleen stamtonen (zonder # of b).") + " Tot fret " + hi + ". " +
        "🎤 = laat de gsm meeluisteren: juist = groen en meteen de volgende. Tip: draai je gsm voor de hele hals."))];
    return { cards, after: [], play, playLabel: "▶", unit: "s", hint: prefs.mic ? "▶ = elke noot max. … seconden" : "▶ = elke … seconden een nieuwe noot",
             tick: t => "Lukt op " + t + " s" };
  }

  // "zoeken": find every <note> on the neck
  let round = null;
  const best = st.best || {};
  const drawStatus = () => {
    status.textContent = "";
    if (!round) {
      const b = item.note && item.note !== "random" ? best[item.note] : null;
      put(status, b ? el("span", { class: "chip ok" }, "Record " + item.note + ": " + b.toFixed(1) + " s") : null,
        el("button", { class: "small", onclick: () => start(null, null) }, "⏱ Start zonder limiet"));
      return;
    }
    put(status, el("span", { class: "chip" }, round.found.size + " / " + round.spots.length + " gevonden"),
      round.miss ? el("span", { class: "chip pin" }, round.miss + " mis") : null);
  };
  const timeBox = el("div", { class: "timer" });
  function start(t, btn) {
    stopMetronome();
    fb = newBoard();
    const name = item.note && item.note !== "random" ? item.note : pick(ALL_NAMES);
    const pc = pcOf(name);
    round = { name, pc, spots: where(pc), found: new Set(), miss: 0, t0: performance.now(), limit: t, btn };
    big.textContent = "Zoek alle " + name;
    sub.textContent = "Tik ze aan op de hals (fret 0–" + hi + ")";
    fb.zones(tap);
    const timer = setInterval(() => {
      const el2 = (performance.now() - round.t0) / 1000;
      timeBox.textContent = (t ? Math.max(0, t - el2).toFixed(1) + " s over" : el2.toFixed(1) + " s");
      if (t && el2 >= t) finish(false);
    }, 100);
    setMetro({ bpm: t, timer, onStop: () => { if (round && !round.done) { round = null; big.textContent = "–"; sub.textContent = ""; timeBox.textContent = ""; drawStatus(); } btn && btn.classList.remove("on"); } });
    btn && btn.classList.add("on");
    drawStatus();
  }
  function tap(z) {
    if (!round || round.done) return;
    const p = T.open[z.s] + z.f, key = z.s + ":" + z.f;
    ensureAudio(); pluck(audio.currentTime + .01, p, .4, 1, ins);
    if (mod12(p) === round.pc) {
      if (round.found.has(key)) return;
      round.found.add(key); fb.addDot(z, "good", round.name);
      if (round.found.size === round.spots.length) finish(true);
    } else {
      round.miss++; fb.addDot(z, "bad", noteName("C", "majeur", p), 700);
    }
    drawStatus();
  }
  function finish(ok) {
    const secs_ = (performance.now() - round.t0) / 1000, r = round;
    r.done = true;
    clearInterval(metro && metro.timer); const b = r.btn; setMetro(null); b && b.classList.remove("on");
    r.spots.forEach(sp => { if (!r.found.has(sp.s + ":" + sp.f)) fb.addDot(sp, "miss", r.name); });
    timeBox.textContent = "";
    if (ok) {
      big.textContent = "✓ " + secs_.toFixed(1) + " s";
      sub.textContent = "Alle " + r.spots.length + " " + r.name + "'s gevonden" + (r.miss ? ", " + r.miss + " keer mis" : " zonder fout") + ".";
      const patch = {};
      if (!best[r.name] || secs_ < best[r.name]) { best[r.name] = secs_; patch.best = Object.assign({}, best); toast("🏆 Record voor " + r.name + "!", 2500); }
      const reached = temposOf(item, sec.key).filter(x => secs_ <= x);
      const ticks = st.ticks || [];
      const add = reached.filter(x => !ticks.includes(x));
      if (add.length) patch.ticks = ticks.concat(add);
      if (Object.keys(patch).length) setSec(item, sec.key, patch, true);
      // update the ticks on screen without leaving the game
      add.forEach(x => { const c = document.querySelector('input[data-step="' + x + '"]'); if (c) { c.checked = true; c.dispatchEvent(new Event("sync")); } });
    } else {
      big.textContent = "⏱ Tijd op";
      sub.textContent = r.found.size + " van " + r.spots.length + " gevonden. De rode cirkels zijn de gemiste " + r.name + "'s.";
    }
    round = null; drawStatus();
  }
  drawStatus();
  const cards = [el("section", { class: "card" },
    el("p", { class: "label" }, "Noten zoeken"), big, sub, timeBox, status, board,
    el("p", { class: "hint", style: "margin-top:8px" }, "Elke tik laat de noot horen. Fout? Je ziet even welke noot het wel was. " +
      "Tip: draai je gsm, dan past de hele hals op je scherm."))];
  return { cards, after: [], play: (t, btn) => start(t, btn), playLabel: "⏱", unit: "s", hint: "⏱ = binnen zoveel seconden alles vinden",
           tick: t => "Gelukt binnen " + t + " s" };
}

// ================= module: note finder =================
const noteFinderModule = {
  id: "note-finder", kind: "noten", instrument: "guitar", instruments: ["guitar", "bass", "ukulele"], byInstrument: true,
  addLabel: "🎯 Noten op de hals", formName: "noten op de hals", emptyMessage: "Kies een toonladder",
  icon: "🎯", kicker: () => "Noten op de hals", unit: "s",
  defaultTempos: s => s.mode === "flits" ? [5, 3, 2] : [60, 40, 25],
  title: d => (d.mode === "flits" ? (d.prompt === "geluid" ? "Noten op gehoor · " : "Flitsnoot · ") + ((d.strings || []).length && d.strings.length < tuningOf(d).open.length ? (d.strings.length === 1 ? tuningOf(d).names[d.strings[0]] + "-snaar" : "snaren " + d.strings.slice().sort().map(x => tuningOf(d).names[x]).join(" ")) : "alle snaren")
      : (d.note && d.note !== "random" ? "Alle " + d.note + "'s vinden" : "Willekeurige noot vinden")) + tuningSuffix(d),
  practice: (item, sec) => notenCards(item, sec),
  preview: item => el("p", { class: "hint", style: "margin:0" }, item.mode === "flits" ? "Elke paar seconden een noot, jij speelt hem." : "Tik zo snel mogelijk alle plaatsen aan."),
  form(s, preview, ins) {
    let read;
    const content = [];
    let mode = s.mode || "zoeken";
    const note = sel([["random", "Elke ronde een andere"]].concat(ALL_NAMES.map(n => [n, noteText(n)])), s.note || "F#");
    const frets = sel([["5", "tot fret 5"], ["12", "tot fret 12"], ["15", "tot fret 15"]], String(s.frets || 12));
    const all = el("input", { type: "checkbox", checked: !!s.all });
    const withStr = el("input", { type: "checkbox", checked: s.withString !== false });
    const T = tuningOf(Object.assign({}, s, { instrument: ins }));
    let strs = (s.strings && s.strings.length ? s.strings.filter(i => i < T.open.length) : T.open.map((_, i) => i)).slice();
    const strBox = el("div", { class: "chips", style: "margin:4px 0 0" });
    const tun = sel(tuningsFor(ins).map(([k, v]) => [k, v.name]), tuningKeyOf(Object.assign({}, s, { instrument: ins })));
    const drawStr = () => { strBox.textContent = ""; const n = TUNINGS[tun.value].names.length; strs = strs.filter(i => i < n); if (!strs.length) strs = TUNINGS[tun.value].names.map((_, i) => i); TUNINGS[tun.value].names.forEach((_, i) => strBox.append(el("button", { type: "button", class: "small" + (strs.includes(i) ? " on" : ""),
      onclick: () => { strs = strs.includes(i) ? strs.filter(x => x !== i) : strs.concat(i); if (!strs.length) strs = [i]; drawStr(); } }, noteText(TUNINGS[tun.value].names[i])))); };
    tun.onchange = drawStr;
    drawStr();
    const zoekPanel = el("div", null, el("div", { class: "grid2" }, field("Noot", note), field("Hals", frets)),
      el("p", { class: "hint" }, "Je krijgt een lege hals en tikt alle plaatsen van die noot aan. De tijd-trap (bv. 60 → 40 → 25 s) vinkt zichzelf af als je het binnen de tijd haalt."));
    const frets2 = sel([["5", "tot fret 5"], ["12", "tot fret 12"], ["15", "tot fret 15"]], String(s.frets || 12));
    const promptSel = sel([["naam", "Ik zie de naam (bv. F#)"], ["beide", "Ik zie én hoor de noot"], ["geluid", "Ik hoor hem alleen (op gehoor)"]], s.prompt || "naam");
    const flitsPanel = el("div", null,
      field("Hoe krijg je de noot?", promptSel),
      el("label", { class: "field" }, "Snaren", strBox),
      el("label", { class: "check", style: "margin:6px 0" }, withStr, "Zeg ook op welke snaar (bv. ‘F# op de A-snaar’)"),
      el("label", { class: "check", style: "margin:6px 0 12px" }, all, "Ook noten met # en b (anders alleen C D E F G A B)"),
      field("Hals", frets2),
      el("p", { class: "hint" }, "Elke paar seconden krijg je een noot. Speel hem; pas daarna zie je waar hij ligt. In het oefenscherm kan je 🎤 aanzetten: dan hoort je gsm of je de juiste noot speelt."));
    const segZ = el("button", { type: "button" }, "🔍 Zoek ze allemaal"), segF = el("button", { type: "button" }, "⚡ Flitsnoot");
    const setMode = m => { mode = m; segZ.classList.toggle("on", m === "zoeken"); segF.classList.toggle("on", m === "flits");
      zoekPanel.style.display = m === "zoeken" ? "" : "none"; flitsPanel.style.display = m === "flits" ? "" : "none"; };
    segZ.onclick = () => setMode("zoeken"); segF.onclick = () => setMode("flits");
    setMode(mode);
    content.push(el("div", { class: "seg" }, segZ, segF), zoekPanel, flitsPanel, field("Stemming", tun));
    read = () => Object.assign(mode === "zoeken" ? { mode, note: note.value, frets: +frets.value }
      : { mode, strings: strs.slice().sort(), withString: withStr.checked, all: all.checked, frets: +frets2.value, prompt: promptSel.value }, { tuning: tun.value });
    return { content, read };
  },
  // switching between "zoeken" and "flits" changes what the tempo/time ladder means: start it over
  onEdit(old, data) {
    if (old.mode !== data.mode) data.sections = { main: Object.assign({}, secState(old, "main"), { tempos: null, ticks: [] }) };
  }
};

export { ALL_NAMES, NATURALS, noteFinderModule, notenCards, pick };
