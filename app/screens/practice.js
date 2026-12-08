import { app, el, prefs, put, savePrefs, toast } from "../core/dom.js";
import { recordCard } from "./record.js";
import { after, confetti, mark, pop, take } from "../core/fx.js";
import { icon } from "../core/icons.js";
import { instrumentOf } from "../core/instruments.js";
import { filesBlock, videoBlock } from "../core/media.js";
import { keepAwake, maatOf, metro, startMetronome, stopMetronome } from "../core/metronome.js";
import { kicker, pinnedParts, practiceHref, secState, setSec, temposOf } from "../core/state.js";
import { hasInlineChords, keyLabel, lyricsCard, sheetText, sheetTools, songSemis } from "../guitar/sheets.js";
import { tuningOf, tuningSuffix } from "../guitar/theory.js";
import { drillCards, drillForm, isDrill } from "../modules/index.js";
import { goBack, route } from "../router.js";
import { partSettings } from "./forms.js";
import { shareItem, shareable } from "./library.js";
import { libraryVisible } from "../core/library.js";
import { sheet } from "../piano/abc.js";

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
  const ticks = st.ticks || [];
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

  const head = el("div", { class: "top" },
    el("button", { class: "back small icon-btn", "aria-label": "Terug", title: "Terug", onclick: opts.back || goBack }, icon("left", 20)),
    el("div", { class: "grow" }, el("div", { class: "kicker", "data-notr": !isDrill(song) && song.kind !== "oefening" }, kicker(song)), el("div", { class: "ttl", style: "view-transition-name:hero-title", "data-notr": !isDrill(song) }, sec.title)),
    // share it in the exercise library (only what a module builds)
    !opts.hw && shareable(song) && libraryVisible() ? el("button", { class: "small icon-btn", "aria-label": "Delen", title: "Delen", onclick: () => shareItem(song) }, icon("share", 20)) : null,
    drill && !opts.hw ? el("button", { class: "small icon-btn", "aria-label": "Bewerken", title: "Bewerken", onclick: () => drillForm(song.kind, song) }, icon("edit", 20)) : null);

  const intro = el("section", { class: "card" });
  put(intro,
    chips.length ? el("div", { class: "chips", style: "margin:0" }, chips.map(c => el("span", { class: "chip" }, c))) : null,
    st.note ? el("p", { class: "note" }, st.note) : null,
    song.notes && !st.note ? el("p", { class: "note", style: opts.hw || song.fromLib ? "white-space:pre-line" : null, "data-notr": !!opts.hw || !!song.fromLib }, song.notes) : null,
    // a theory card from the library: its small notation example
    song.abc ? sheet(song.abc) : null,
    st.done && opts.view ? el("div", { class: "celebrate" }, "🎉 Je leerling kan dit!") : null,
    st.done && !opts.view ? celebrate(el("div", { class: "celebrate" }, drill ? "🎉 Zit erin!" : "🎉 Dit stuk kan je!"), song.id + "/" + sec.key) : null,
    opts.view ? null : el("div", { class: "row" },
      // homework: only an exercise from earlier homework can be pinned, to keep it under "Nu oefenen" (opts.keep)
      opts.hw && !opts.keep ? null : el("button", { class: "small" + (st.pin ? " pin-on" : ""), onclick: () => setSec(song, sec.key, { pin: !st.pin }) },
        icon("pin", 16), opts.keep ? (st.pin ? "Blijft in Nu oefenen" : "Blijven oefenen") : st.pin ? "Aan het oefenen" : "Oefenen"),
      st.done
        ? el("button", { class: "small", onclick: () => setSec(song, sec.key, { done: false }) }, "↺ Toch nog oefenen")
        : el("button", { class: "small primary", onclick: () => { mark("done:" + song.id + "/" + sec.key); setSec(song, sec.key, { done: true, pin: false }); } }, icon("check", 16), "Kan ik"),
      opts.hw ? null : el("button", { class: "small", onclick: () => partSettings(song, sec) }, icon("settings", 16), "Instellen")));
  const introCard = intro.childNodes.length ? intro : null;   // nothing to say (e.g. the teacher's read-only look): no empty card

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
  const steps = el("section", { class: "card" }, el("p", { class: "label" }, (drill && drill.unit === "s" ? "Tijd-trap · " : "Tempo-trap · ") + (drill ? drill.hint : "🥁 = metronoom")));
  tempos.forEach(t => {
    const tickTxt = drill && drill.tick ? drill.tick(t) : "Lukt op " + t;
    const box = el("input", { type: "checkbox", checked: ticks.includes(t), "data-step": t, disabled: !!opts.view });
    // "Lukt op 80" and the ✓ as separate texts, so the first one translates ("Lukt op {#}")
    const txt = el("span", null, tickTxt, ticks.includes(t) ? " ✓" : null);
    const mark = on => { txt.textContent = ""; txt.append(tickTxt); if (on) txt.append(" ✓"); };
    box.addEventListener("sync", () => mark(true));
    box.onchange = () => {
      const cur = (secState(song, sec.key).ticks || []).filter(x => x !== t);
      if (box.checked) cur.push(t);
      mark(box.checked);
      setSec(song, sec.key, { ticks: cur }, true);
      if (box.checked) { pop(box, 0.5); const row = box.closest(".step"); row.classList.remove("glow"); void row.offsetWidth; row.classList.add("glow"); }
      if (box.checked && tempos.every(x => cur.includes(x))) confetti(box);
      if (tempos.every(x => cur.includes(x)) && !secState(song, sec.key).done) toast("🎉 Alle tempo's gelukt! Tik op ‘✓ Kan ik’ als het erin zit.", 3500);
    };
    const btn = el("button", { onclick: () => {
      if (metro && metro.bpm === t) return stopMetronome();
      if (drill) return drill.play(t, btn);
      startMetronome(t, () => btn.classList.remove("on"), maatOf(song, sec.key));
      btn.classList.add("on");
    } }, (drill ? drill.playLabel : "🥁") + " " + t + (drill && drill.unit ? " " + drill.unit : ""));
    steps.append(el("div", { class: "step" }, btn, el("label", { class: "check" }, box, txt), box.checked || opts.view || (drill && drill.unit === "s") ? null : cleanCounter(t, box)));
  });
  // "Lukt al op …": a tempo between the steps (90 · 100 · 110 → 95). Saved as the best tempo (sections.<part>.reached,
  // and a log for later), counts as practising today, and ticks the steps at or below it.
  if (opts.view) { if (st.reached) steps.append(el("div", { class: "step reach" }, el("span", { class: "reach-lbl" }, "Lukt al op"), el("b", null, st.reached.bpm + " bpm"))); }
  else if (!(drill && drill.unit === "s")) steps.append(reachedRow());
  function reachedRow() {
    const st0 = secState(song, sec.key), best = st0.reached || null;
    const input = el("input", { type: "number", inputmode: "numeric", min: 20, max: 400, class: "reach-in", placeholder: String(tempos[0] + 5), value: best ? best.bpm : "" });
    const shown = el("span", { class: "hint", style: "margin:0" }, best ? "Beste: " + best.bpm + " bpm" : "");
    const save = () => {
      const bpm = Math.round(+input.value);
      if (!(bpm >= 20 && bpm <= 400)) return toast("Vul een tempo in, bv. " + (tempos[0] + 5));
      const st = secState(song, sec.key), ticksNow = st.ticks || [];
      const add = tempos.filter(x => x <= bpm && !ticksNow.includes(x));
      const log = (st.tempoLog || []).concat([{ at: Date.now(), bpm }]).slice(-60);
      setSec(song, sec.key, { reached: { bpm, at: Date.now() }, tempoLog: log, ticks: ticksNow.concat(add) }, !add.length);
      shown.textContent = "Beste: " + bpm + " bpm";
      pop(shown, .7);
      toast("✓ Lukt op " + bpm + " bpm" + (add.length ? " · " + add.join(", ") + " afgevinkt" : ""));
    };
    input.addEventListener("keydown", e => { if (e.key === "Enter") save(); });
    return el("div", { class: "step reach" }, el("span", { class: "reach-lbl" }, "Lukt al op"), input, el("span", null, "bpm"),
      el("button", { class: "small", onclick: save }, icon("check", 16), "Bewaar"), shown);
  }
  // "3 keer foutloos": the tempo ticks itself after three clean runs in a row; a mistake starts the count over
  // (practising correctly predicts next-day playing better than time or repetitions: docs/practice-research.md)
  function cleanCounter(t, box) {
    const CLEAN = 3;
    let n = ((secState(song, sec.key).clean || {})[t]) || 0;
    const dots = el("span", { class: "clean-dots", title: "Keer foutloos na elkaar" });
    const save = () => setSec(song, sec.key, { clean: Object.assign({}, secState(song, sec.key).clean, { [t]: n }) }, true);
    const draw = () => { dots.textContent = ""; for (let i = 0; i < CLEAN; i++) dots.append(el("i", { class: i < n ? "f" : "" })); };
    const good = el("button", { class: "small clean-btn ok", title: "Foutloos gespeeld", "aria-label": "Foutloos gespeeld", onclick: () => {
      n++; draw(); pop(dots.children[n - 1], .6);
      if (n >= CLEAN) { n = 0; save(); wrap.remove(); box.checked = true; box.onchange(); toast("✓ " + CLEAN + " keer foutloos op " + t + "!"); }
      else save();
    } }, icon("check", 16));
    const bad = el("button", { class: "small clean-btn", title: "Fout: opnieuw tellen", "aria-label": "Fout: opnieuw tellen", onclick: () => {
      if (!n) return;
      n = 0; draw(); save(); wrap.classList.remove("shake"); void wrap.offsetWidth; wrap.classList.add("shake");
    } }, icon("x", 16));
    const wrap = el("span", { class: "clean" }, dots, good, bad);
    draw();
    return wrap;
  }

  const vid = videoBlock(song, st.start, "Video");
  const videoCard = vid ? el("section", { class: "card" }, el("p", { class: "label" }, "Video"), vid) : null;

  const nav = !opts.inRoutine && pins.length > 1 && idx >= 0 ? el("div", { class: "nextnav" },
    idx > 0 ? el("a", { class: "btn small", href: practiceHref(...pins[idx - 1]), onclick: replaceNav }, "← Vorig stuk: " + pins[idx - 1][1].title) : el("span"),
    idx < pins.length - 1 ? el("a", { class: "btn small", href: practiceHref(...pins[idx + 1]), onclick: replaceNav }, "Volgend stuk: " + pins[idx + 1][1].title + " →") : el("span")) : null;

  const ladder = opts.hw && song.noTempos ? null : steps;   // homework without tempos: only ✓ Kan ik
  // record yourself and listen back (not for the games that time you in seconds)
  const recCard = opts.view || (drill && drill.unit === "s") ? null : recordCard(song, sec);
  // a module exercise can carry a sheet too (homework from the teacher, e.g. a groove with its PDF)
  if (drill) put(app, head, introCard, drill.cards, (song.files || []).length ? filesBlock(song, st.pages) : null, ladder, recCard, drill.after || [], nav);
  else put(app, head, introCard, tabCard, filesBlock(song, st.pages), ladder, recCard, videoCard,
    song.lyrics ? lyricsCard(song) : null, nav);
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
