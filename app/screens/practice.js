import { app, el, prefs, put, savePrefs, toast } from "../core/dom.js";
import { recordCard } from "./record.js";
import { after, confetti, mark, pop, take } from "../core/fx.js";
import { icon } from "../core/icons.js";
import { instrumentOf } from "../core/instruments.js";
import { filesBlock, videoBlock } from "../core/media.js";
import { keepAwake, maatOf, meterOf, metro, setTempoHook, startMetronome, stopMetronome } from "../core/metronome.js";
import { markPractised, deleteItem, kicker, pinnedParts, practiceHref, secState, setSec, temposOf } from "../core/state.js";
import { hasInlineChords, keyLabel, lyricsCard, sheetText, sheetTools, songSemis } from "../guitar/sheets.js";
import { tuningOf, tuningSuffix } from "../guitar/theory.js";
import { drillCards, drillForm, isDrill, jamOn } from "../modules/index.js";
import { goBack, route } from "../router.js";
import { partSettings, popMenu, songForm, tempoBox } from "./forms.js";
import { partsCard } from "./drum-form.js";
import { dueCard, stepDate } from "./due.js";
import { parseSections } from "../guitar/tab.js";
import { shareMenu } from "./library.js";
import { sheet } from "../piano/abc.js";
import { alongFits, playAlong } from "./play-along.js";
import { riffOk } from "../modules/riff-data.js";
import { PLAY_MIN, playLine, trackPlaying } from "../core/playtime.js";

// ================= practice screen (one part) =================
// opts.inRoutine: shown as a step of a routine (the routine bar does next/previous, so no ← / → between pinned parts)
// opts.hw: an exercise from your teacher (screens/homework.js): no editing, pinning or settings
// opts.view: the teacher looks at a student's homework exercise (screens/preview.js): what they ticked, read only;
//   opts.back = where ← goes
// "Kan ik" just tapped: the green line pops in with confetti (once; core/fx.js)
function celebrate(node, key) { if (take("done:" + key)) after(() => { pop(node, 0.7); confetti(node); }); return node; }
function practiceScreen(song, sec, opts = {}) {
  const st = secState(song, sec.key);
  const tempos = temposOf(song, sec.key);
  // a drill stores the tuning key ("dropd"): show its name, and nothing for standard
  // tuning, capo and chord tools only for guitar; the key for every instrument but drums
  const gtr = instrumentOf(song) === "guitar", tonal = instrumentOf(song) !== "drums";
  const chips = [isDrill(song) ? (tuningSuffix(song) ? tuningOf(song).name : null) : gtr ? song.tuning : null, gtr && song.capo ? "Capo " + song.capo : null, tonal && (!gtr || !hasInlineChords(song.tab) || !songSemis(song)) ? keyLabel(song.key, gtr ? song.capo : 0) : null,
                 maatOf(song, sec.key) !== "4/4" ? maatOf(song, sec.key) + "-maat" : null].filter(Boolean);
  const drill = isDrill(song) ? drillCards(song, sec) : null;
  // ← / → only between pinned parts of this same song (not to other songs or exercises)
  const pins = opts.hw ? [] : pinnedParts().filter(([s]) => s.id === song.id);
  const idx = pins.findIndex(([s, x]) => s.id === song.id && x.key === sec.key);
  app.className = "wide";
  // a drum song or exercise without a pasted tab (screens/drum-form.js): its whole is called by its own title, and its
  // parts are added here
  const drumSong = !isDrill(song) && instrumentOf(song) === "drums" && !parseSections(song.tab).length;
  const secTitle = drumSong && sec.key === "geheel" ? song.title : sec.title;

  const head = el("div", { class: "top" },
    el("button", { class: "back small icon-btn", "aria-label": "Terug", title: "Terug", onclick: opts.back || goBack }, icon("left", 20)),
    el("div", { class: "grow" }, el("div", { class: "kicker", "data-notr": !isDrill(song) && song.kind !== "oefening" }, drumSong && sec.key === "geheel" && song.artist ? song.artist : kicker(song)), el("div", { class: "ttl", style: "view-transition-name:hero-title", "data-notr": !isDrill(song) }, secTitle)),
    // what you need now and then (on your list, settings, edit, share, delete) is behind ⋯
    opts.hw || opts.view ? null : el("button", { class: "small icon-btn", "aria-label": "Meer", title: "Meer", "aria-haspopup": "menu", "aria-expanded": "false",
      onclick: e => { e.currentTarget.setAttribute("aria-expanded", "true"); moreMenu(e.currentTarget); } }, icon("more", 20)));
  function moreMenu(anchor) {
    const s0 = secState(song, sec.key);
    popMenu(anchor, [
      s0.done ? null : s0.pin ? ["pin", "Uit ‘Nu oefenen’ halen", () => setSec(song, sec.key, { pin: false })] : ["pin", "Op ‘Nu oefenen’ zetten", () => setSec(song, sec.key, { pin: true, done: false })],
      ["settings", "Instellen", () => partSettings(song, sec)],
      ["edit", "Bewerken", () => drill ? drillForm(song.kind, song) : songForm(song)],
      ...shareMenu(song),
      ["info", "Hoe telt oefenen?", () => toast("Speel " + PLAY_MIN + " minuten op een oefenscherm (of vink iets af): dan telt vandaag als oefendag.", 5000)],
      ["trash", "Verwijderen", () => deleteItem(song)]]);
  }

  // playing counts as practising (core/playtime.js): the line says how far today is
  const line = opts.view ? null : playLine();
  const started = opts.view ? () => {} : trackPlaying(head, line, () => markPractised(song, sec.key));
  const intro = el("section", { class: "card" });
  put(intro,
    chips.length ? el("div", { class: "chips", style: "margin:0" }, chips.map(c => el("span", { class: "chip" }, c))) : null,
    st.note ? el("p", { class: "note" }, st.note) : null,
    song.notes && !st.note ? el("p", { class: "note", style: opts.hw || song.fromLib ? "white-space:pre-line" : null, "data-notr": !!opts.hw || !!song.fromLib }, song.notes) : null,
    // a theory card from the library: its small notation example
    song.abc ? sheet(song.abc) : null,
    st.done && opts.view ? el("div", { class: "celebrate" }, "🎉 Je leerling kan dit!") : null,
    st.done && !opts.view ? celebrate(el("div", { class: "celebrate" }, drill ? "🎉 Zit erin!" : "🎉 Dit stuk kan je!"), song.id + "/" + sec.key) : null);
  // at the bottom, where you're done playing: "Ik kan dit" (→ Kan ik), or back to practising
  // (homework: always on the list; earlier homework, opts.keep, is pinned again)
  function doneCard() {
    if (opts.view) return null;
    const listed = !(opts.hw && !opts.keep);
    const b = st.done
      ? el("button", { type: "button", class: "done-row is-done", onclick: () => setSec(song, sec.key, listed ? { done: false, pin: true } : { done: false }) },
          icon("check", 20), el("span", { class: "grow" }, "Kan ik"), el("span", { class: "hint" }, "Toch nog oefenen"))
      : el("button", { type: "button", class: "done-row", onclick: () => { mark("done:" + song.id + "/" + sec.key); setSec(song, sec.key, { done: true, pin: false }); } },
          icon("check", 20), el("span", { class: "grow" }, "Ik kan dit"));
    return el("section", { class: "card flat done-card" }, b);
  }
  const introCard = [...intro.childNodes].some(n => n) && intro.childNodes.length ? intro : null;   // nothing to say (e.g. the teacher's read-only look): no empty card

  // tab text, with a size switch (remembered on this device)
  let tabCard = null;
  if (sec.text) {
    const sheet = hasInlineChords(sec.text);
    const pre = el("pre", { class: "tab" + (sheet ? " sheet" : ""), style: "font-size:" + (prefs.font || 15) + "px" }, sheetText(song, sec.text));
    const size = d => { prefs.font = Math.max(10, Math.min(26, (prefs.font || 15) + d)); savePrefs(); pre.style.fontSize = prefs.font + "px"; };
    tabCard = el("section", { class: "card" },
      el("div", { class: "row", style: "margin:0;justify-content:space-between" },
        el("span", { class: "label", style: "margin:0" }, sheet ? "Akkoorden & tekst" : "Tab"),
        el("span", { class: "sizer" }, el("button", { class: "small", onclick: () => size(-1) }, "A−"), el("button", { class: "small", onclick: () => size(1) }, "A+"))),
      gtr ? sheetTools(song, sec.text, () => route()) : null, pre);
  }

  // tempo ladder
  // the ladder's buttons: play at that tempo (■ on the one playing: tap to stop); for a groove in the Drumsheet player
  // (tempoOnly) they only choose the tempo (the player is another site, with its own ▶), so the chosen one is marked
  const tempoOnly = !!(drill && drill.tempoOnly);
  // "Wat speelt mee" (screens/play-along.js; with a drum exercise for everyone, else only the owner for now, like Jammen): metronome, drums and the exercise's own
  // notes on or off. A drum exercise then also plays in the app. Not for jamming, the games on time, or an exercise that
  // listens to your timing
  let along = null;
  let pick = null;                     // the step you tapped to work on (this visit only)
  let own = null;                      // a tempo of your own, between or beyond the steps (this visit only)
  const ticked = () => secState(song, sec.key).ticks || [];
  // (and for everyone with homework that has a riff from the teacher: to play it, not to add one)
  const given = (song.riffs || []).filter(riffOk);
  // a drum exercise: for everyone (its metronome, drums, riffs and tempo in the app)
  if ((((jamOn() || (drill && drill.groove)) && !opts.view) || given.length) && !(opts.hw && song.noTempos) && alongFits(drill)) {
    const { bar } = meterOf(maatOf(song, sec.key));
    // the step you work on now: the first one not done yet, or the one you tapped
    const bpm = () => own != null ? own : pick != null ? pick : tempos.find(t => !ticked().includes(t)) || tempos[0];
    along = playAlong(song, sec.key, Object.assign({ tempos, bpm, given, anyway: !!song.riffAnyway, add: (jamOn() || !!(drill && drill.groove)) && !opts.view }, drill ? drill : { meter: { bar, unit: /\/8$/.test(maatOf(song, sec.key)) ? 8 : 4 } }));
    if (drill && drill.playsHere) drill.playsHere();
    if (drill) [].concat(drill.cards || []).forEach(c => c && c.querySelectorAll && c.querySelectorAll("[data-tick]").forEach(b => { b.hidden = true; }));
  }
  const pickOnly = tempoOnly && !along;   // the tempo buttons only choose
  // a tempo ladder speaks for itself; one in seconds says what it is (ⓘ: how it works)
  const timed = !!drill && drill.unit === "s", ladHelp = timed ? el("p", { class: "hint lad-help", hidden: true }, drill.hint) : null;
  const steps = el("section", { class: "card ladder" + (pickOnly ? " tempo-pick" : ""), "aria-label": timed ? "Tijd-trap" : "Tempo-trap" },
    timed ? el("div", { class: "lad-head" }, el("p", { class: "label" }, "Tijd-trap"),
      el("button", { type: "button", class: "lib-info", "aria-label": "Uitleg", "aria-expanded": "false", onclick: e => {
        ladHelp.hidden = !ladHelp.hidden; e.currentTarget.setAttribute("aria-expanded", String(!ladHelp.hidden)); } }, icon("info", 18))) : null, ladHelp);
  // One control per row: the tempo (play it), then its state. The current step (the first one not done yet, or the
  // one you tapped) counts "3× foutloos" with ✓ / ✗; the others only say "Gehaald" or "Nog niet" (a tap makes it the
  // current one). A time ladder (seconds) has no count: there ✓ ticks the step at once.
  const counting = !(drill && drill.unit === "s");
  // an end date: the card at the top, and the day each step is due (core/due.js)
  const dated = !!song.due && !opts.hw && !opts.view && !st.done;
  const rows = el("div", { class: "ladder-rows" });
  steps.append(rows);
  if (along) rows.before(along.box);
  // any tempo, not only the steps: in the row above the ladder and in the metronome's options (core/metronome.js). Its ▶ (not shown) is a step
  // like the others; the tempo row above the ladder plays it, or the step you work on
  const ownStep = el("div", { class: "step own-step", hidden: true }), stepNow = () => pick != null ? pick : tempos.find(t => !ticked().includes(t)) || tempos[0];
  let ownSoon = 0;
  const setTempo = pickOnly || (drill && (drill.unit === "s" || drill.free)) || opts.view ? null : v => {
    const was = steps.querySelector(".lad-play.on"), playing = !!was && !!metro;
    own = tempos.includes(v) ? null : v;
    if (own == null) pick = v;
    if (!playing) drawRows();
    // while it plays: on at the new tempo, once you stop tapping
    clearTimeout(ownSoon);
    if (playing) ownSoon = setTimeout(() => {
      if (!steps.isConnected) return;
      const on = !!metro;
      if (on) stopMetronome();
      drawRows();
      if (on) (own != null ? ownStep : rows.querySelector('.step[data-t="' + v + '"]')).querySelector(".lad-play").click();
    }, 400);
  };
  const nowPlaying = () => steps.querySelector(".lad-play.on");
  const tempoNow = () => { const on = nowPlaying(); return on ? +on.closest("[data-t]").dataset.t : own != null ? own : stepNow(); };
  setTempoHook(setTempo && { here: () => steps.isConnected, set: setTempo, get: tempoNow, bar: () => along ? along.beats() : meterOf(maatOf(song, sec.key)).bar });
  // the tempo row: − 90 bpm + and ▶; at a tempo of your own there is "Dit lukt" under it
  const ownRow = el("div", { class: "own-row", hidden: true });
  if (setTempo) {
    const box = tempoBox(stepNow(), setTempo);
    const go = el("button", { type: "button", class: "primary tempo-play", onclick: () => (nowPlaying() || (own != null ? ownStep : rows.querySelector('.step[data-t="' + stepNow() + '"]')).querySelector(".lad-play")).click() });
    const sync = () => { const on = !!nowPlaying(); box.set(tempoNow()); go.textContent = ""; go.append(icon(on ? "stop" : "play", 22)); go.setAttribute("aria-label", on ? "Stop" : "Afspelen"); };
    box.classList.add("lad-tempo");
    box.append(go);
    rows.before(box, ownRow, ownStep);
    const see = new MutationObserver(sync);
    [rows, ownStep].forEach(x => see.observe(x, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] }));
    sync();
  }
  function tick(t, on) {
    const cur = ticked().filter(x => x !== t);
    if (on) cur.push(t);
    pick = null;
    setSec(song, sec.key, { ticks: cur }, true);
    drawRows();
    const row = rows.querySelector('.step[data-t="' + t + '"]');
    if (on && row) { row.classList.remove("glow"); void row.offsetWidth; row.classList.add("glow"); pop(row.querySelector(".lad-state") || row, .5); }
    if (on && tempos.every(x => cur.includes(x))) confetti(row || rows);
    if (on && tempos.every(x => cur.includes(x)) && !secState(song, sec.key).done) toast("🎉 Alle tempo's gelukt! Tik onderaan op ‘Ik kan dit’ als het erin zit.", 3500);
  }
  function playBtn(t) {
    const btn = el("button", { class: "lad-play", onclick: () => {
      started();
      if (metro && metro.bpm === t) return stopMetronome();
      // the step you play is the one you work on
      if (setTempo && tempos.includes(t) && t !== stepNow()) {
        if (metro) stopMetronome();
        pick = t; own = null; drawRows();
        return rows.querySelector('.step[data-t="' + t + '"] .lad-play').click();
      }
      if (own != null && t !== own) { own = null; drawOwn(); }   // a step of the ladder again
      if (along) along.warn(t);
      // a drum exercise: the notation goes to this tempo too (and stops, if it was playing by its own ▶)
      if (along && tempoOnly) {
        if (drill.current() !== t || document.querySelector("iframe.groove-frame.playing")) drill.play(t, btn);
        return along.play(t, btn);
      }
      if (drill) return drill.play(t, btn);
      startMetronome(t, () => btn.classList.remove("on"), maatOf(song, sec.key));
      btn.classList.add("on");
    } }, pickOnly ? t + " bpm" : (along ? "▶" : drill ? drill.playLabel : "🥁") + " " + t + (drill && drill.unit ? " " + drill.unit : ""), pickOnly ? null : icon("stop", 16));
    if (pickOnly && (drill.current() || tempos[0]) === t) btn.classList.add("on");
    if (!pickOnly && metro && metro.bpm === t) btn.classList.add("on");
    // the state for screen readers follows the look ("on" = playing, or the chosen tempo)
    const pressed = () => btn.setAttribute("aria-pressed", String(btn.classList.contains("on")));
    pressed(); new MutationObserver(pressed).observe(btn, { attributes: true, attributeFilter: ["class"] });
    return btn;
  }
  function drawOwn() {
    if (!setTempo) return;
    ownStep.textContent = "";
    if (own != null) { ownStep.dataset.t = own; ownStep.append(playBtn(own)); }
    ownRow.hidden = own == null;
    ownRow.textContent = "";
    if (own != null) ownRow.append(el("span", { class: "grow" }, el("span", null, "Eigen tempo"), el("b", { "data-notr": "" }, " " + own)),
      el("button", { type: "button", class: "small", onclick: () => { if (reach(own)) drawRows(); } }, icon("check", 16), "Dit lukt"));
  }
  function drawRows() {
    const done = ticked();
    const cur = pick != null ? pick : tempos.find(t => !done.includes(t));
    rows.textContent = "";
    tempos.forEach((t, i) => {
      const ok = done.includes(t), isCur = t === cur && !opts.view;
      // modules that tick a step themselves (the note finder): input[data-step] + a "sync" event
      const hook = el("input", { type: "checkbox", hidden: true, "data-step": t, checked: ok, tabindex: -1, "aria-hidden": "true" });
      hook.addEventListener("sync", () => tick(t, true));
      const tickTxt = drill && drill.tick ? drill.tick(t) : null;
      let right;
      if (isCur && counting) right = cleanCounter(t, ok);
      else if (isCur) right = el("span", { class: "lad-cur" },
        el("button", { class: "small clean-btn ok", title: "Gelukt", "aria-label": "Gelukt", onclick: () => tick(t, !ok) }, icon(ok ? "x" : "check", 16)));
      else right = el("button", { type: "button", class: "lad-state" + (ok ? " ok" : ""), disabled: !!opts.view,
        title: opts.view ? null : "Hieraan werken", onclick: () => { pick = t; own = null; drawRows(); } },
        el("span", { class: "lad-txt" }, ok ? (tickTxt ? tickTxt : "Gehaald") : "Nog niet"), el("span", { class: "lad-dot" }, ok ? icon("check", 14) : null));
      rows.append(el("div", { class: "step" + (isCur ? " cur" : "") + (ok ? " ok" : ""), "data-t": t }, playBtn(t),
        dated && !ok ? stepDate(song, i, tempos.length) : null, right, hook));
    });
    drawOwn();
  }
  // "3× foutloos": the tempo ticks itself after three clean runs in a row; a mistake starts the count over
  // (practising correctly predicts next-day playing better than time or repetitions: docs/practice-research.md)
  function cleanCounter(t, ok) {
    const CLEAN = 3;
    let n = ((secState(song, sec.key).clean || {})[t]) || 0;
    const dots = el("span", { class: "clean-dots", title: "Keer foutloos na elkaar" });
    const save = () => setSec(song, sec.key, { clean: Object.assign({}, secState(song, sec.key).clean, { [t]: n }) }, true);
    const draw = () => { dots.textContent = ""; for (let i = 0; i < CLEAN; i++) dots.append(el("i", { class: i < n ? "f" : "" })); };
    const good = el("button", { class: "small clean-btn ok", title: "Foutloos gespeeld", "aria-label": "Foutloos gespeeld", onclick: () => {
      n++; draw(); pop(dots.children[n - 1], .6);
      if (n >= CLEAN) { n = 0; save(); toast("✓ " + CLEAN + " keer foutloos op " + t + "!"); tick(t, true); }
      else save();
    } }, icon("check", 16));
    const bad = el("button", { class: "small clean-btn", title: "Fout: opnieuw tellen", "aria-label": "Fout: opnieuw tellen", onclick: () => {
      if (!n) return;
      n = 0; draw(); save(); wrap.classList.remove("shake"); void wrap.offsetWidth; wrap.classList.add("shake");
    } }, icon("x", 16));
    const wrap = el("span", { class: "clean" },
      el("span", { class: "lad-count" }, el("span", { class: "lad-txt" }, "3× foutloos"), dots), good, bad);
    draw();
    // a step you had already: you can take the tick back
    return ok ? el("span", { class: "lad-cur" }, wrap, el("button", { type: "button", class: "linkish lad-undo", onclick: () => tick(t, false) }, "Nog niet gehaald")) : wrap;
  }
  drawRows();
  const shown = el("p", { class: "hint lad-best" });
  // "Lukt al op …": a tempo between the steps (90 · 100 · 110 → 95). Saved as the best tempo (sections.<part>.reached,
  // and a log for later), counts as practising today, and ticks the steps at or below it.
  if (opts.view) { if (st.reached) steps.append(el("div", { class: "step reach" }, el("span", { class: "reach-lbl" }, "Lukt al op"), el("b", null, st.reached.bpm + " bpm"))); }
  else if (!(drill && drill.unit === "s")) {
    const best = secState(song, sec.key).reached;
    if (setTempo) { shown.textContent = best ? "Beste: " + best.bpm + " bpm" : ""; steps.append(shown); } else {
    const row = reachedRow(); row.hidden = true;
    const open = el("button", { type: "button", class: "linkish lad-other", onclick: () => { row.hidden = false; open.hidden = true; row.querySelector("input").focus(); } },
      "Lukt het op een ander tempo?", best ? el("span", { class: "hint" }, " · beste " + best.bpm + " bpm") : null);
    steps.append(open, row); }
  }
  function reach(bpm) {
    if (!(bpm >= 20 && bpm <= 400)) return toast("Vul een tempo in, bv. " + (tempos[0] + 5));
    const st = secState(song, sec.key), ticksNow = st.ticks || [];
    const add = tempos.filter(x => x <= bpm && !ticksNow.includes(x));
    const log = (st.tempoLog || []).concat([{ at: Date.now(), bpm }]).slice(-60);
    setSec(song, sec.key, { reached: { bpm, at: Date.now() }, tempoLog: log, ticks: ticksNow.concat(add) }, !add.length || !!setTempo);
    shown.textContent = "Beste: " + bpm + " bpm";
    pop(shown, .7);
    toast("✓ Lukt op " + bpm + " bpm" + (add.length ? " · " + add.join(", ") + " afgevinkt" : ""));
    return true;
  }
  function reachedRow() {
    const best = secState(song, sec.key).reached || null;
    const input = el("input", { type: "number", inputmode: "numeric", min: 20, max: 400, class: "reach-in", placeholder: String(tempos[0] + 5), value: best ? best.bpm : "" });
    shown.textContent = best ? "Beste: " + best.bpm + " bpm" : "";
    const save = () => reach(Math.round(+input.value));
    input.addEventListener("keydown", e => { if (e.key === "Enter") save(); });
    return el("div", { class: "step reach" }, el("span", { class: "reach-lbl" }, "Lukt al op"), input, el("span", null, "bpm"),
      el("button", { class: "small", onclick: save }, icon("check", 16), "Bewaar"), shown);
  }
  const vid = videoBlock(song, st.start, "Video");
  const videoCard = vid ? el("section", { class: "card" }, el("p", { class: "label" }, "Video"), vid) : null;

  const nav = !opts.inRoutine && pins.length > 1 && idx >= 0 ? el("div", { class: "nextnav" },
    idx > 0 ? el("a", { class: "btn small", href: practiceHref(...pins[idx - 1]), onclick: replaceNav }, "← Vorig stuk: " + pins[idx - 1][1].title) : el("span"),
    idx < pins.length - 1 ? el("a", { class: "btn small", href: practiceHref(...pins[idx + 1]), onclick: replaceNav }, "Volgend stuk: " + pins[idx + 1][1].title + " →") : el("span")) : null;

  const ladder = opts.hw && song.noTempos ? null : steps;   // homework without tempos: only ✓ Kan ik
  // jamming (drill.free) has its own tempo slider instead of the ladder's ▶: one main button at the bottom plays at that tempo.
  // Every other exercise starts with the ▶ of a step
  let bigPlay = null;
  const free = drill && drill.free;
  if (ladder && free && !opts.view) {
    const label = () => { const on = free.on(); bigPlay.textContent = ""; bigPlay.append(icon(on ? "stop" : "play", 18), on ? " Stop" : " Speel op " + free.bpm() + " " + (drill.unit || "bpm")); };
    bigPlay = el("button", { class: "primary big-play", onclick: () => { started(); free.toggle(); setTimeout(label, 50); } });
    new MutationObserver(label).observe(steps, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
    free.changed = label;
    label();
  }
  // record yourself and listen back (not for the games that time you in seconds)
  const recCard = opts.view || (drill && drill.unit === "s") ? null : recordCard(song, sec);
  // a module exercise can carry a sheet too (homework from the teacher, e.g. a groove with its PDF)
  // a play button in the exercise itself (▶ in the notation, the scale, the chords…) starts it too
  if (drill) [].concat(drill.cards || []).forEach(c => c && c.addEventListener && c.addEventListener("click", e => { if (e.target.closest("button")) started(); }));
  const foot = bigPlay ? el("div", { class: "play-foot" }, line, bigPlay) : line;
  const when = dated ? dueCard(song, st, tempos) : null;
  if (drill) put(app, head, when, introCard, drill.cards, (song.files || []).length ? filesBlock(song, st.pages) : null, ladder, drill.after || [], recCard, nav, foot, doneCard());
  else put(app, head, when, introCard, drumSong && sec.key === "geheel" && !opts.hw && !opts.view ? partsCard(song) : null, tabCard, filesBlock(song, st.pages), ladder, recCard, videoCard,
    song.lyrics ? lyricsCard(song) : null, nav, foot, doneCard());
  if (!opts.view) keepAwake(true);
}
// prev/next replaces the current history entry, so "back" still goes straight to the list
function replaceNav(e) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;   // new tab: let the browser do it
  e.preventDefault();
  history.replaceState(history.state, "", e.currentTarget.getAttribute("href"));
  route();
}

export { practiceScreen, replaceNav };
