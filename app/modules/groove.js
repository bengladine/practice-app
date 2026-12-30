import { el, toast } from "../core/dom.js";
import { confetti, pop } from "../core/fx.js";
import { icon } from "../core/icons.js";
import { isIOS } from "../core/install.js";
import { secState, setSec, temposOf } from "../core/state.js";
import { field, tempoBox } from "../screens/forms.js";
import { apartOf, barsOf, flipJoin, groupName, groupOk, groupsOf, hasChoice, isApart } from "./bars.js";
import { GROOVES } from "./groove-presets.js";

// ================= module: groove (drums, played and written in Drumsheet) =================
// A groove is the query of a Drumsheet / Groove Scribe link ("TimeSig=4/4&Div=16&Tempo=90&Measures=1&H=|x-x-…|&S=…&K=…"),
// stored as item.groove. Drumsheet (drumsheet.app, Ben's own, GPL v2) draws and plays it in an <iframe>; this app only
// passes links and listens to its messages, so no Drumsheet code is copied in here.
// The form shows the full Drumsheet editor; after every change Drumsheet posts { type: "drumsheet-groove", url }
// to this page (js/hostBridge.js in Drumsheet, which only sends to the origins it lists). Pasting a link works too.
// testing both apps locally: localStorage.drumsheetLocal = "http://localhost:8000" (only on localhost)
const DRUMSHEET = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem("drumsheetLocal")) || "https://drumsheet.app";

// the groove part of any Drumsheet / Groove Scribe / GrooveEmbed link (or a bare query); null if it isn't one
function grooveQuery(link) {
  let q = String(link || "").trim();
  if (!q) return null;
  const i = q.indexOf("?");
  if (i >= 0) q = q.slice(i + 1);
  // Drumsheet's Share writes "|" as %7C (chat apps cut links at a "|")
  q = q.replace(/#.*$/, "").replace(/%7C/gi, "|");
  return /(^|&)(H|S|K|T\d|Measures|TimeSig)=/.test(q) ? q : null;
}
const grooveParam = (q, k) => { const m = String(q || "").match(new RegExp("(?:^|&)" + k + "=([^&]*)", "i")); return m ? decodeURIComponent(m[1]) : null; };
const withTempo = (q, bpm) => /(^|&)Tempo=\d+/.test(q) ? q.replace(/((?:^|&)Tempo=)\d+/, "$1" + bpm) : q + "&Tempo=" + bpm;
// only bars ks (1-based, in order) of a Drumsheet link: notes are "|bar1|bar2|…|" per instrument, Meters and Grid per bar
function pickMeasures(url, ks) {
  const q = url.indexOf("?");
  if (q < 0) return url;
  const parts = url.slice(q + 1).split("&").filter(Boolean).map(p => { const i = p.indexOf("="); return i < 0 ? [p, ""] : [p.slice(0, i), p.slice(i + 1)]; });
  const timeSig = decodeURIComponent((parts.find(([k]) => k === "TimeSig") || [, "4/4"])[1]);
  const out = [];
  for (const [key, val] of parts) {
    if (key === "Measures") { out.push([key, String(ks.length)]); continue; }
    if (key === "Meters") { const all = decodeURIComponent(val).split(/[,|]/), m = ks.map(k => all[k - 1] || timeSig); if (m.some(x => x !== timeSig)) out.push([key, m.join(",")]); continue; }
    if (key === "Grid") { const all = val.split(","); if (ks.every(k => all[k - 1])) out.push([key, ks.map(k => all[k - 1]).join(",")]); continue; }
    if (/^(H|S|K|K2|T[1-4]|Stickings)$/.test(key)) { const bars = decodeURIComponent(val).split("|"); out.push([key, "|" + ks.map(k => bars[k] || "").join("|") + "|"]); continue; }
    out.push([key, val]);
  }
  return url.slice(0, q) + "?" + out.map(([a, b]) => a + "=" + b).join("&");
}
// which bars belong together: tap between two bars to join them or to part them. value(): as item.apart
function groupPicker(n, value, onPick) {
  const row = el("div", { class: "bar-groups", role: "group", "aria-label": "Welke maten horen samen?" });
  const draw = () => {
    row.textContent = "";
    groupsOf(n, value()).forEach(g => g.forEach(k => {
      const joined = k !== g[0];
      if (k > 1) row.append(el("button", { type: "button", "aria-pressed": String(joined), "data-k": k, "aria-label": "Maat " + (k - 1) + " en " + k + " samen", onclick: () => {
        onPick(flipJoin(n, value(), k)); draw(); row.querySelector('[data-k="' + k + '"]').focus();
      } }, joined ? "–" : icon("plus", 14)));
      row.append(el("span", { class: g.length > 1 ? "in" : "", "data-notr": "" }, String(k)));
    }));
  };
  draw();
  return el("div", { class: "bar-groups-box" }, row, el("p", { class: "hint" }, "Tik tussen twee maten om ze samen te nemen of weer los te maken."));
}
const grooveInfo = q => {
  const bars = +grooveParam(q, "Measures") || 1;
  return (grooveParam(q, "TimeSig") || "4/4") + " · " + bars + (bars === 1 ? " maat" : " maten");
};
// Notation grows with the width: ≈ 0.14 × width per staff line + ~85px for the controls (as in the drum homework).
// 4/4 puts one bar per line, shorter meters two.
function sizeGroove(f) {
  const q = f.dataset.q || "", ts = grooveParam(q, "TimeSig") || "4/4";
  const hide = f.dataset.hide ? f.dataset.hide.split(",").map(Number) : [];
  const bars = Math.max(1, (+grooveParam(q, "Measures") || 1) - hide.length);
  // every run of hidden bars is a thin stub row in the player (Drumsheet js/barSelect.js)
  const stubs = hide.filter((k, i) => k - 1 !== hide[i - 1]).length * 26;
  const lines = /^4\//.test(ts) ? bars : Math.ceil(bars / 2);
  const extra = /[RLB]/.test(grooveParam(q, "Stickings") || "") ? 20 : 0;
  // per line: the staff (0.14 × width) plus room for the bar's hide / solo buttons above it (Drumsheet makes room
  // when a line has nothing over the staff)
  f.style.height = Math.round(85 + (0.157 * (f.offsetWidth || 340) + extra) * lines + stubs) + "px";
}
window.addEventListener("resize", () => document.querySelectorAll("iframe.groove-frame").forEach(sizeGroove));
// the bars you chose per groove (key: the item), kept while the app is open
const barPick = {};
function grooveFrame(q, bpm, title, key, hide) {
  // Select=1: bar numbers above the bars, tap a bar to play (loop) only that one, a second bar for the stretch in
  // between, and next to every number 👁 (hide that bar) and ◎ (solo: only that bar) (Drumsheet js/barSelect.js);
  // Play=2-4 = the bars chosen before (kept when the tempo changes); Hide=2,3 = the bars the student hid
  const sel = key && barPick[key];
  hide = key && hide && hide.length ? hide : [];
  const f = el("iframe", { class: "groove-frame", title: title || "Groove", "data-q": q, "data-key": key || "", "data-hide": hide.join(","), allow: "autoplay; fullscreen", allowfullscreen: true,
    src: DRUMSHEET + "/GrooveEmbed.html?" + withTempo(q, bpm) + (key ? "&Select=1" + (hide.length ? "&Hide=" + hide.join(",") : "") + (sel ? "&Play=" + sel.from + "-" + sel.to : "") : "") });
  f.addEventListener("load", () => sizeGroove(f));
  requestAnimationFrame(() => sizeGroove(f));
  return f;
}
// "⤢ Groter": the groove fills the screen (also on an iPhone, where a frame can't go fullscreen itself); the same
// frame is enlarged, so it keeps playing and keeps its chosen bars. ✕ or Esc makes it small again.
function bigButton(box) {
  const close = el("button", { class: "small groove-close", onclick: () => toggle(false) }, "✕ Sluiten");
  const esc = e => {
    if (!box.isConnected) return document.removeEventListener("keydown", esc);   // screen left while big (the router unlocks scrolling)
    if (e.key === "Escape") toggle(false);
  };
  const toggle = on => {
    box.classList.toggle("groove-big", on);
    document.body.classList.toggle("no-scroll", on);
    if (on) { box.prepend(close); document.addEventListener("keydown", esc); }
    else { close.remove(); document.removeEventListener("keydown", esc); }
  };
  return el("button", { class: "small ghost", onclick: () => toggle(true) }, "⤢ Groter");
}
// bpm: the tempo on screen (the tempo ladder's), not the one saved in the groove itself
const drumsheetLink = (q, bpm) => el("a", { class: "ext", href: DRUMSHEET + "/?" + (bpm ? withTempo(q, bpm) : q), target: "_blank", rel: "noopener" }, "Open in Drumsheet ↗");

// the line under a groove on its practice screen: how to choose bars, or "▶ Alleen maat 1–3 · ✕ Alle maten"
function barsLine(key) {
  const line = el("p", { class: "hint bars", "data-key": key, style: "margin:6px 0 0" });
  const show = () => {
    const sel = barPick[key];
    line.textContent = "";
    if (!sel) return line.append("Tik op een maatnummer om alleen die maat te spelen, en op een tweede voor een stuk (bv. 1–3).", " ",
      "Naast elk nummer: 👁 verbergt de maat, ◎ toont alleen die maat (solo).");
    line.append(el("b", null, "▶ Alleen maat " + (sel.from === sel.to ? sel.from : sel.from + "–" + sel.to)), " ",
      el("button", { class: "small ghost", onclick: () => {
        delete barPick[key]; show();
        if (onBars[key]) onBars[key]();
        document.querySelectorAll("iframe.groove-frame").forEach(f => { if (f.dataset.key === key && f.contentWindow) f.contentWindow.postMessage({ type: "drumsheet-play", from: null }, DRUMSHEET); });
      } }, "✕ Alle maten"));
  };
  line._show = show;
  show();
  return line;
}
// the tempo each groove was last set to on its practice screen (kept while the app is open)
const grooveTempo = {};
// messages from Drumsheet (js/hostMessages.js there), only from drumsheet.app:
// "drumsheet-groove" = the editor's current link → the form that is open now;
// "drumsheet-play" = an embedded groove starts / stops → its card shows it, and a "groove-play" event
// ({ detail: { playing } }) lets others follow (a routine's timer starts when you press ▶ in the groove).
let onDrumsheet = null;
const onBars = {};   // per item: its practice screen, when you choose bars in the player
const onHide = {};   // per item: its practice screen, when the student hides bars in the player
window.addEventListener("message", e => {
  if (e.origin !== DRUMSHEET || !e.data) return;
  if (e.data.type === "drumsheet-groove" && onDrumsheet) return onDrumsheet(e.data.url);
  const frame = [...document.querySelectorAll("iframe.groove-frame")].find(f => f.contentWindow === e.source);
  if (!frame) return;
  // "drumsheet-bars" = the bars tapped in the player ({from, to}, from null = all)
  if (e.data.type === "drumsheet-bars" && frame.dataset.key) {
    const key = frame.dataset.key;
    if (e.data.from) barPick[key] = { from: +e.data.from, to: +(e.data.to || e.data.from) }; else delete barPick[key];
    document.querySelectorAll(".bars").forEach(l => { if (l.dataset.key === key && l._show) l._show(); });
    if (onBars[key]) onBars[key]();
    return;
  }
  // "drumsheet-hide" = 👁 or ◎ tapped in the player ({hide: [2, 3]}); the player has already redrawn itself
  if (e.data.type === "drumsheet-hide" && frame.dataset.key && Array.isArray(e.data.hide)) {
    const hide = e.data.hide.map(Number).filter(k => k >= 1);
    frame.dataset.hide = hide.join(",");
    sizeGroove(frame);
    if (onHide[frame.dataset.key]) onHide[frame.dataset.key](hide);
    return;
  }
  if (e.data.type !== "drumsheet-play") return;
  const playing = !!e.data.playing;
  frame.classList.toggle("playing", playing);
  const card = frame.closest(".card"), now = card && card.querySelector(".groove-now");
  if (now) now.textContent = (playing ? "▶ speelt · " : "") + now.dataset.text;
  window.dispatchEvent(new CustomEvent("groove-play", { detail: { playing } }));
});

const grooveModule = {
  id: "groove", kind: "groove", instrument: "drums",
  addLabel: "🥁 Groove (drums)", formName: "groove", emptyMessage: "Maak een groove in Drumsheet of plak een Drumsheet-link",
  icon: "🥁", kicker: () => "Groove · drums",
  title: d => d.name || "Groove · " + grooveInfo(d.groove),
  defaultTempos: s => {
    const b = +s.bpm || 80;
    return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])];
  },
  practice(item, sec) {
    const tempos = temposOf(item, sec.key);
    const bpm = grooveTempo[item.id] || tempos[0];
    const total = barsOf(item.groove), st = () => secState(item, sec.key);
    // several bars: one groove, or beats to practise one by one (modules/bars.js)
    const apart = () => isApart(item, st()), groups = () => groupsOf(total, apartOf(item, st()));
    const beat = () => groups().find(g => g.includes(st().beatNow)) || groups()[0];   // the bars you work on
    const watchers = [], tell = () => watchers.forEach(fn => fn());
    const now = el("p", { class: "hint groove-now", style: "margin:0 0 8px" });
    const box = el("div");
    // bars the student hid in the player (👁 / ◎ there; secState .hide, saved with the exercise: for homework in
    // their progress, so the teacher's 👀 view shows the same sheet)
    const hidden = () => (st().hide || []).filter(k => k >= 1 && k <= total);
    const dsLink = el("span");
    let quiet = false;                   // the app plays it: the tempo is with the main button, not here too
    const show = t => {
      grooveTempo[item.id] = t;
      dsLink.textContent = ""; dsLink.append(drumsheetLink(item.groove, t));
      now.dataset.text = now.textContent = quiet ? "" : "Tempo " + t + " bpm · speel met ▶ in de groove.";
      box.textContent = ""; box.append(apart() ? grooveFrame(only(beat()), t, item.title) : grooveFrame(item.groove, t, item.title, item.id, hidden()));
    };
    const only = ks => pickMeasures("?" + item.groove, ks).slice(1);
    show(bpm);
    const label = el("p", { class: "label" });
    const drawLabel = () => { const h = apart() ? 0 : hidden().length; label.textContent = "Groove · " + grooveInfo(item.groove) + (h ? " · " + h + " verborgen" : ""); label.hidden = !h && item.title === label.textContent; };   // the title already says it
    drawLabel();
    const bars = total > 1 ? barsLine(item.id) : null;
    const status = el("div", { class: "row hide-bars", style: "margin:8px 0 0;align-items:center;gap:6px" });
    // the hidden bars are small stubs on the sheet itself (tap one to bring it back); here: solo, and "Toon alle maten"
    const drawStatus = () => {
      const h = hidden(), left = total - h.length;
      status.textContent = "";
      status.hidden = !h.length || apart();
      if (status.hidden) return;
      if (left === 1) {
        const k = Array.from({ length: total }, (_, i) => i + 1).find(x => !h.includes(x));
        status.append(el("b", null, "◎ Solo: maat " + k));
      }
      status.append(el("button", { class: "small primary", onclick: () => change([]) }, "👁 Toon alle maten"));
    };
    // after a change: the chosen bars start over; redraw = this page made the change, so the player gets it again
    const changed = () => { delete barPick[item.id]; if (bars) bars._show(); drawLabel(); drawStatus(); tell(); };
    const change = hide => { setSec(item, sec.key, { hide }, true); changed(); show(grooveTempo[item.id] || bpm); };
    onBars[item.id] = tell;
    onHide[item.id] = hide => {
      if (!document.body.contains(status)) return delete onHide[item.id];
      setSec(item, sec.key, { hide: hide.filter(k => k <= total) }, true); changed();
    };
    drawStatus();
    // together or one by one, and then: which beat, and the ones that work
    const modes = el("div", { class: "bars-mode", role: "group", "aria-label": "Maten samen of apart" });
    const beats = el("div", { class: "beats", role: "group", "aria-label": "Kies een beat" });
    const works = el("button", { type: "button", class: "beat-ok", onclick: () => {
      const g = beat(), was = st().beatsOk || [], on = !groupOk(g, was), list = was.filter(x => !g.includes(x)).concat(on ? g : []);
      setSec(item, sec.key, { beatsOk: list }, true);
      drawBeats();
      if (!on) return;
      pop(works, .5);
      if (groups().every(x => groupOk(x, list))) { confetti(works); toast("🎉 Alle beats lukken!", 3000); }
    } });
    const picker = el("div", { hidden: true }), together = el("button", { type: "button", class: "small ghost", "aria-expanded": "false", onclick: () => {
      picker.hidden = !picker.hidden; together.setAttribute("aria-expanded", String(!picker.hidden)); picker.textContent = "";
      if (!picker.hidden) picker.append(groupPicker(total, () => apartOf(item, st()), v => choose({ apart: v, beatNow: beat()[0] })));
    } }, "Maten samennemen");
    let groupsWas = item.apart || true;   // your groups, for when you come back from "together"
    // on screen it is one line: ‹ beat 3 › and ✓. Together or apart, all the numbers and the groups open under it
    const go = d => { const gs = groups(), i = gs.findIndex(g => g.includes(beat()[0])); choose({ beatNow: gs[(i + d + gs.length) % gs.length][0] }); };
    const prev = el("button", { type: "button", "aria-label": "Vorige beat", onclick: () => go(-1) }, icon("left", 20)), next = el("button", { type: "button", "aria-label": "Volgende beat", onclick: () => go(1) }, icon("right", 20));
    const panel = el("div", { class: "beat-panel", hidden: true }, modes, beats, together, picker);
    const mid = el("button", { type: "button", class: "beat-mid", "aria-expanded": "false", onclick: () => { panel.hidden = !panel.hidden; mid.setAttribute("aria-expanded", String(!panel.hidden)); } });
    const bar = el("div", { class: "beat-bar" }, prev, mid, next, works);
    const drawBeats = () => {
      if (apart()) groupsWas = apartOf(item, st());
      const a = apart(), done = st().beatsOk || [], now = beat(), ok = groupOk(now, done), k = groupName(now);
      modes.textContent = ""; beats.textContent = ""; works.textContent = "";
      [["Samen", false], ["Apart", true]].forEach(([name, on]) => modes.append(el("button", { type: "button", "aria-pressed": String(a === on), onclick: () => a !== on && choose({ apart: on && groupsWas }) }, name)));
      beats.hidden = works.hidden = together.hidden = prev.hidden = next.hidden = !a;
      mid.textContent = "";
      const gs = groups();
      mid.append(el("b", null, a ? "Beat " + k : "Samen"), el("span", { class: "hint" }, a ? [el("span", { "data-notr": "" }, gs.filter(g => groupOk(g, done)).length + "/" + gs.length), icon("check", 14)] : total + " maten"), icon("down", 16));
      if (!a) picker.hidden = true;
      if (bars) bars.hidden = a;
      if (!a) return;
      groups().forEach(g => { const name = groupName(g), good = groupOk(g, done);
        beats.append(el("button", { type: "button", "aria-pressed": String(name === k), "aria-label": (good ? "✓ " : "") + "Beat " + name, onclick: () => name !== k && choose({ beatNow: g[0] }) },
          el("span", { "data-notr": "" }, name), good ? icon("check", 16) : null)); });
      works.setAttribute("aria-pressed", String(ok));
      works.append(icon("check", 20));
      const say = ok ? "Beat " + k + " lukt" : "Beat " + k + " lukt? Vink af";
      works.setAttribute("aria-label", say); works.title = say;
    };
    // another beat: what plays in the app goes on with it at the next bar (groove() below), the notation shows it now
    const choose = patch => {
      setSec(item, sec.key, patch, true);
      const at = beats.contains(document.activeElement) ? ".beats" : modes.contains(document.activeElement) ? ".bars-mode" : "";
      const nav = [prev, next].find(b => b === document.activeElement);
      drawBeats(); changed(); show(grooveTempo[item.id] || bpm);
      if (nav) nav.focus();
      if (at) (at === ".beats" ? beats : modes).querySelector('[aria-pressed="true"]')?.focus();
    };
    drawBeats();
    const cards = [el("section", { class: "card" },
      hasChoice(item) ? [bar, panel] : null, label, now, box, status, bars,
      el("div", { class: "row", style: "margin:6px 0 0;align-items:center" }, bigButton(box), dsLink))];
    // the bars the player has now: without the hidden ones, or only the ones you tapped (for "Wat speelt mee", which plays them in the app)
    const playing = () => {
      if (apart()) return beat();
      const pick = barPick[item.id], h = hidden(), all = Array.from({ length: total }, (_, i) => i + 1), ks = all.filter(k => pick ? k >= pick.from && k <= pick.to : !h.includes(k));
      return ks.length ? ks : all;
    };
    const chosen = () => { const ks = playing(); return ks.length < total ? only(ks) : item.groove; };
    // a tempo button reloads the groove at that tempo (the player is another site: it starts with its own ▶)
    const play = (t, btn) => {
      show(t);
      btn.closest(".card").querySelectorAll(".step button").forEach(b => b.classList.toggle("on", b === btn));
      box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    return { cards, play, playLabel: "", hint: "Kies een tempo en speel met ▶ in de groove", tempoOnly: true, current: () => grooveTempo[item.id], groove: chosen,
      // for the riffs: the whole groove (its meter), which bars play now, and to hear when that changes
      whole: () => item.groove, bars: () => { const bars = playing(); return { apart: apart() && bars.length === 1, bars }; }, watch: fn => watchers.push(fn),
      playsHere: () => { quiet = true; now.dataset.text = now.textContent = ""; } };
  },
  preview: item => el("div", null,
    el("p", { class: "hint", style: "margin:0 0 6px" }, grooveInfo(item.groove) + (item.bpm ? " · " + item.bpm + " bpm" : "")),
    grooveFrame(item.groove, +item.bpm || 80, item.title)),
  form(s, preview) {
    let q = s.groove || "";
    const name = el("input", { value: s.name || "", placeholder: "bv. Rock beat 1, Bossa nova" });
    const link = el("input", { value: q ? DRUMSHEET + "/?" + q : "", placeholder: "https://drumsheet.app/?…" });
    const status = el("p", { class: "hint", style: "margin:4px 0 8px" });
    const editorBox = el("div", { class: "ds-editor" });
    // the tempo, without opening Drumsheet again: it is in the link, and the ladder follows it
    const bpmNow = () => +grooveParam(q, "Tempo") || 80;
    let drawSoon = 0;
    const setTempo = v => {
      if (!q) return;
      q = withTempo(q, v); link.value = DRUMSHEET + "/?" + q; drawTempo();
      status.textContent = "✓ " + grooveInfo(q) + " · " + v + " bpm";
      clearTimeout(drawSoon); drawSoon = setTimeout(() => { if (!open && preview.isConnected) drawPreview(); }, 500);   // the player loads again: once
    };
    const tempoIn = tempoBox(bpmNow(), setTempo), steps = el("p", { class: "hint tempo-steps" }), tempoRow = el("div", { class: "groove-tempo" }, tempoIn, steps);
    const drawTempo = () => {
      tempoRow.hidden = !q; tempoIn.set(bpmNow());
      const l = grooveModule.defaultTempos({ bpm: bpmNow() });
      steps.textContent = "De trap begint op " + l[0] + " bpm en gaat naar " + l[l.length - 1] + " bpm.";
    };
    // several bars: one groove, or beats to practise one by one (modules/bars.js)
    let apart = s.apart || false, last = s.apart || true;   // last: the groups, kept when you look at "together"
    const barsHead = el("p", { class: "label" }), barsOpts = el("div", { class: "bars-opts", role: "radiogroup" }), partsBox = el("div"), barsBox = el("div", { class: "bars-choice" }, barsHead, barsOpts, partsBox);
    const drawBars = () => {
      const n = barsOf(q);
      barsBox.hidden = !q || n < 2;
      barsHead.textContent = "Deze " + n + " maten zijn…";
      barsOpts.textContent = "";
      [[false, "Samen één groove", "Ze spelen achter elkaar door."], [true, "Apart te oefenen", "Losse beats in één oefening."]].forEach(([v, name, sub]) => barsOpts.append(
        el("button", { type: "button", role: "radio", "aria-checked": String(!!apart === v), onclick: () => { apart = v ? last : false; drawBars(); barsOpts.querySelector('[aria-checked="true"]').focus(); } },
          el("span", { class: "grow" }, el("b", null, name), el("small", null, sub)), el("i", { "aria-hidden": "true" }))));
      partsBox.textContent = "";
      if (apart && n > 1) partsBox.append(groupPicker(n, () => apart, v => { apart = last = v; tell(); }));
      tell();
    };
    const tell = () => {
      barsBox.dispatchEvent(new Event("groove-bars", { bubbles: true }));   // screens/teacher.js: how the riff fits
    };
    const drawPreview = () => {
      preview.textContent = "";
      if (q) preview.append(grooveFrame(q, +grooveParam(q, "Tempo") || 80, "Voorbeeld"));
    };
    const take = (url, from) => {
      const nq = grooveQuery(url);
      if (!nq) { status.textContent = "Dat is geen Drumsheet- of Groove Scribe-link."; return; }
      q = nq; link.value = DRUMSHEET + "/?" + q; drawBars(); drawTempo();
      status.textContent = (from === "drumsheet" ? "✓ Overgenomen uit Drumsheet · " : "✓ ") + grooveInfo(q) + (grooveParam(q, "Tempo") ? " · " + grooveParam(q, "Tempo") + " bpm" : "");
      // while the editor is open the preview is hidden; a link that comes after it closed is drawn right away
      if (from !== "drumsheet" || !open) drawPreview();
    };
    link.oninput = () => take(link.value, "link");
    let heard = null;   // while asking (flush): called when Drumsheet answers with its current link
    onDrumsheet = url => {
      if (!document.body.contains(editorBox)) return;
      take(url, "drumsheet");
      if (heard) heard();
    };
    let open = false, asking = false;
    // Big: the editor fills the window. Drumsheet shows its phone editor up to 720px wide
    // (or 520px high); on a computer this form is wide enough for the full one (app.css), and this gives it all the room. The same frame is enlarged (never moved,
    // that would reload it), so the groove stays. On a phone there is nothing to gain: no button there.
    const roomy = () => innerWidth > 720 && innerHeight > 600;
    const esc = e => {
      if (!editorBox.isConnected) return document.removeEventListener("keydown", esc, true);
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();   // only the editor gets smaller; the window under it stays open
      resize(false);
    };
    const setBig = on => {
      editorBox.classList.toggle("ds-big", on);
      bigBtn.hidden = !open || on || !roomy();
      document.removeEventListener("keydown", esc, true);
      if (on) document.addEventListener("keydown", esc, true);
    };
    const resize = on => { if (!asking) flush(() => setBig(on)); };
    // While you write, the rest of the window is grey and can't be pressed (inert): "Toevoegen" would else take the groove
    // without the edits Drumsheet still holds (flush, below). "✓ Klaar met schrijven" is the one way on.
    let locked = [];
    const lock = on => {
      const sheet = editorBox.closest(".sheet"), keep = [editorBox, editBtn, bigBtn];
      locked.forEach(n => { n.inert = false; });
      locked = [];
      if (!sheet) return;
      sheet.classList.toggle("ds-writing", on);
      const walk = n => {
        if (keep.includes(n) || n.inert) return;
        if (keep.some(k => n.contains(k))) return [...n.children].forEach(walk);
        n.inert = true; locked.push(n);
      };
      if (on) walk(sheet);
    };
    const show = on => {
      open = on;
      lock(on);
      setBig(open && roomy());
      editorBox.textContent = "";
      if (open) editorBox.append(el("div", { class: "ds-big-bar" },
        el("button", { type: "button", class: "small ghost ds-smaller", onclick: () => resize(false) }, "⤡ Kleiner"),
        el("button", { type: "button", class: "primary small", onclick: () => close() }, "✓ Klaar met schrijven")));
      if (open) editorBox.append(el("iframe", { class: "ds-frame", title: "Drumsheet", allow: "autoplay; clipboard-write",
        src: DRUMSHEET + "/" + (q ? "?" + q : "") }));
      else drawPreview();
      preview.style.display = open ? "none" : "";
      editBtn.disabled = false;
      editBtn.textContent = open ? "✓ Klaar met schrijven" : q ? "✏️ Bewerken in Drumsheet" : "✏️ Schrijf een groove in Drumsheet";
    };
    // Drumsheet's phone editor (a narrow frame, as here) keeps its last edits until something else in Drumsheet is
    // tapped; a tap out here doesn't count. So before closing or resizing, ask it for its current link ("drumsheet-get":
    // it applies those edits and sends it) and go on once it answers, or after a moment (an older Drumsheet, offline).
    const flush = then => {
      const f = editorBox.querySelector("iframe");
      if (!f || !f.contentWindow) return then();
      asking = true; editBtn.disabled = true;
      let timer = 0;
      const done = () => { clearTimeout(timer); heard = null; asking = false; editBtn.disabled = false; then(); };
      heard = () => { clearTimeout(timer); timer = setTimeout(done, 150); };   // the last of a burst of messages
      timer = setTimeout(done, 1200);
      try { f.contentWindow.postMessage({ type: "drumsheet-get" }, DRUMSHEET); } catch (e) { done(); }
    };
    const close = () => { if (!asking) flush(() => show(false)); };
    const bigBtn = el("button", { type: "button", class: "small", hidden: true, onclick: () => resize(true) }, "⤢ Groot scherm");
    const editBtn = el("button", { type: "button", class: "primary small", onclick: () => open ? close() : show(true) },
      q ? "✏️ Bewerken in Drumsheet" : "✏️ Schrijf een groove in Drumsheet");
    const paste = el("button", { type: "button", class: "small", onclick: async () => {
      try { link.value = (await navigator.clipboard.readText()).trim(); take(link.value, "link"); }
      catch (e) { toast("Plakken lukt niet: plak de link zelf in het veld"); }
    } }, "📋 Plak link");
    // a ready-made groove: fills in the notes, and the name unless you typed your own
    const ready = el("select", null, el("option", { value: "" }, "–"), GROOVES.map((g, i) => el("option", { value: String(i) }, g.label)));
    const readyHint = el("p", { class: "hint", hidden: true }, "Bewerkt voor drumstel: de bass drum speelt de lage slag (dum), de snare de hoge (tek).");
    ready.onchange = () => {
      const g = GROOVES[ready.value];
      readyHint.hidden = !g;
      if (!g) return;
      if (!name.value.trim() || GROOVES.some(x => x.name === name.value.trim())) name.value = g.name;
      take(DRUMSHEET + "/?" + g.groove, "link");
    };
    if (q) take(link.value, "link"); else { drawBars(); drawTempo(); drawPreview(); }
    const content = [
      field("Naam", name),
      ...(q ? [] : [field("Kant-en-klare groove", ready), readyHint]),
      el("div", { class: "row", style: "margin:4px 0 8px" }, editBtn, bigBtn, paste),
      editorBox,
      field("Drumsheet-link", link), status, preview, tempoRow, barsBox,
      el("p", { class: "hint" }, "Schrijf de groove in Drumsheet: hij komt vanzelf hierheen. Of plak een link uit Drumsheet of Groove Scribe. " +
        "Het tempo van de groove wordt het hoogste tempo van de trap (60% → 80% → 100%).")
    ];
    const read = () => q ? { name: name.value.trim(), groove: q, bpm: +grooveParam(q, "Tempo") || 80, ...(barsOf(q) > 1 && (apart || !s.groove || s.apart != null) ? { apart } : s.apart ? { apart: false } : {}) } : null;
    return { content, read, bpm: bpmNow, setBpm: setTempo };
  },
  // a new groove (other tempo) starts its ladder over
  onEdit(old, data) {
    const patch = {};
    if (old.bpm !== data.bpm) Object.assign(patch, { tempos: null, ticks: [] });
    // other notes: which beats work starts over; together or one by one as you chose it here
    if (withTempo(old.groove || "", 80) !== withTempo(data.groove || "", 80)) Object.assign(patch, { beatsOk: [], beatNow: null });
    if ((old.apart || false) !== (data.apart || false)) patch.apart = null;
    if (Object.keys(patch).length) data.sections = { main: Object.assign({}, secState(old, "main"), patch) };
  }
};

// ---- a small preview and ▶ for a groove in a list (the library) ----
// One hidden Drumsheet frame (LibraryService.html, js/libraryService.js there) draws the first 2 bars of each groove
// as notation and plays a groove on request, for the whole list: a full player per card would be dozens of frames.
// A card asks for its preview only once it scrolls into view; previews are kept per groove while the app is open.
// Only one groove plays; ▶ again, another ▶ or leaving the screen stops it.
let svc = null;
const svgs = new Map();          // groove → svg (or a promise of it)
const asked = new Map();         // request id → resolve
let listening = null;            // the card key that plays now
function service() {
  if (svc && svc.frame.isConnected) return svc;
  let ready;
  const frame = el("iframe", { src: DRUMSHEET + "/LibraryService.html", title: "Drumsheet", allow: "autoplay", "aria-hidden": "true", tabindex: "-1",
    style: "position:absolute;left:-9999px;top:0;width:1px;height:1px;border:0" });
  svc = { frame, ready: new Promise(r => { ready = r; }) };
  svc.setReady = ready;
  document.body.append(frame);
  return svc;
}
// the notation comes from drumsheet.app as text; only plain drawing is let in
const safeSvg = s => typeof s === "string" && /^\s*<svg[\s>]/.test(s) && !/<script|<foreignObject|\son\w+\s*=|javascript:/i.test(s) ? s : "";
window.addEventListener("message", e => {
  if (!svc || e.origin !== DRUMSHEET || e.source !== svc.frame.contentWindow || !e.data) return;
  const d = e.data;
  if (d.type === "drumsheet-service-ready") svc.setReady();
  else if (d.type === "drumsheet-rendered" && asked.has(d.id)) { asked.get(d.id)(safeSvg(d.svg)); asked.delete(d.id); }
  else if (d.type === "drumsheet-listening") { clearTimeout(noAnswer); setListening(d.id || null); }
});
function previewOf(q) {
  if (!svgs.has(q)) {
    const s = service();
    svgs.set(q, s.ready.then(() => new Promise(resolve => {
      const id = "p" + Math.random().toString(36).slice(2);
      asked.set(id, resolve);
      s.frame.contentWindow.postMessage({ type: "drumsheet-render", id, q }, DRUMSHEET);
      setTimeout(() => { if (asked.has(id)) { asked.delete(id); resolve(""); } }, 8000);
    })).then(svg => { if (!svg) svgs.delete(q); return svg; }));   // not drawn: ask again next time
  }
  return svgs.get(q);
}
function setListening(key) {
  listening = key;
  document.querySelectorAll(".groove-listen").forEach(b => {
    const on = b.dataset.key === key;
    b.classList.toggle("on", on); b.textContent = ""; b.append(icon(on ? "stop" : "play", 16));
    b.title = on ? "Stoppen" : "Beluisteren"; b.setAttribute("aria-label", b.title);
  });
}
let noAnswer = null;
function listen(key, q) {
  const s = service(), next = listening === key ? null : key;
  setListening(next);
  s.ready.then(() => s.frame.contentWindow.postMessage({ type: "drumsheet-listen", id: next, q: next ? q : null }, DRUMSHEET));
  // no answer from Drumsheet (offline, blocked): don't leave ■ on a groove that isn't playing
  clearTimeout(noAnswer);
  if (next) noAnswer = setTimeout(() => { if (listening === next) { setListening(null); toast("Afspelen lukt nu niet. Open de oefening om ze te beluisteren."); } }, 10000);
}
// leaving the screen (or the page going to the background) stops it
const stopListening = () => { if (listening) listen(listening, null); };
window.addEventListener("hashchange", stopListening);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopListening(); });
let seen = null;
// key: what the ▶ belongs to (the library item's id); inside a link (a card), so its clicks stay in here
function grooveCardPreview(q, key) {
  const pic = el("div", { class: "groove-mini", "aria-hidden": "true" });
  const btn = el("button", { type: "button", class: "groove-listen", "data-key": key, title: "Beluisteren", "aria-label": "Beluisteren",
    // iPhone/iPad: sound only starts from a tap in the frame that plays it, and this ▶ plays in a hidden Drumsheet
    // frame the tap never reaches. There the tap just opens the card (its own player works on an iPhone).
    onclick: e => { if (isIOS) return; e.preventDefault(); e.stopPropagation(); listen(key, q); } }, icon("play", 16));
  const draw = () => previewOf(q).then(svg => { if (svg) pic.innerHTML = svg; });
  if ("IntersectionObserver" in window) {
    seen = seen || new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { seen.unobserve(en.target); en.target._draw(); } }), { rootMargin: "300px 0px" });
    pic._draw = draw;
    requestAnimationFrame(() => seen.observe(pic));
  } else draw();
  const box = el("div", { class: "groove-card-prev" }, btn, pic);
  if (listening === key) requestAnimationFrame(() => setListening(key));
  return box;
}

export { DRUMSHEET, grooveCardPreview, previewOf, pickMeasures, drumsheetLink, grooveFrame, grooveInfo, grooveModule, grooveParam, grooveQuery, grooveTempo, onDrumsheet, sizeGroove, withTempo };
