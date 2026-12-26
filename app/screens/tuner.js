import { note, tr } from "../core/i18n.js";
import { app, el, prefs, savePrefs, toast } from "../core/dom.js";
import { overlay } from "./forms.js";
import { pop } from "../core/fx.js";
import { icon } from "../core/icons.js";
import { audio } from "../core/metronome.js";
import { currentTab, myInstruments } from "../core/instruments.js";
import { startMic, stopMic } from "../guitar/mic.js";
import { bowed, loadCello } from "../cello/sound.js";
import { ensureAudio, loadStrings, pluck } from "../guitar/sound.js";
import { NOTES_F, NOTES_S, mod12 } from "../guitar/theory.js";

// ================= tuner (#/stemmen) =================
// Guitar or bass, a tuning (popular ones, or your own: every string up/down by half steps) and "lager" (the whole
// tuning a half step, a step… down, like Eb standard). The microphone hears the string you play: the needle shows
// how many cents you're off, green = in tune (±5 cents). Auto picks the nearest string; tap a string to lock it and
// hear its note. Choices are kept per device (prefs.tuner).
const TUNINGS = {
  guitar: [
    ["std", "Standaard", [40, 45, 50, 55, 59, 64]],
    ["dropd", "Drop D", [38, 45, 50, 55, 59, 64]],
    ["ddropd", "Dubbel drop D", [38, 45, 50, 55, 59, 62]],
    ["dropc", "Drop C", [36, 43, 48, 53, 57, 62]],
    ["dropb", "Drop B", [35, 42, 47, 52, 56, 61]],
    ["dropa", "Drop A", [33, 40, 45, 50, 54, 59]],
    ["dadgad", "DADGAD", [38, 45, 50, 55, 57, 62]],
    ["openg", "Open G", [38, 43, 50, 55, 59, 62]],
    ["opend", "Open D", [38, 45, 50, 54, 57, 62]],
    ["opendm", "Open D mineur", [38, 45, 50, 53, 57, 62]],
    ["opene", "Open E", [40, 47, 52, 56, 59, 64]],
    ["opena", "Open A", [40, 45, 52, 57, 61, 64]],
    ["openc", "Open C", [36, 43, 48, 55, 60, 64]],
    ["std7", "7 snaren", [35, 40, 45, 50, 55, 59, 64]],
    ["eigen", "Eigen stemming", null]
  ],
  bass: [
    ["std", "Standaard", [28, 33, 38, 43]],
    ["dropd", "Drop D", [26, 33, 38, 43]],
    ["dropc", "Drop C", [24, 31, 36, 41]],
    ["b5", "5 snaren", [23, 28, 33, 38, 43]],
    ["c5", "5 snaren hoog (E A D G C)", [28, 33, 38, 43, 48]],
    ["b6", "6 snaren", [23, 28, 33, 38, 43, 48]],
    ["eigen", "Eigen stemming", null]
  ],
  cello: [
    ["std", "Standaard", [36, 43, 50, 57]],
    ["bach5", "Scordatura (C G D G, suite 5 van Bach)", [36, 43, 50, 55]],
    ["eigen", "Eigen stemming", null]
  ],
  // ukulele: string 1 (the G) first; standard is re-entrant (that G is higher than the C)
  ukulele: [
    ["std", "Standaard", [67, 60, 64, 69]],
    ["lowg", "Lage G", [55, 60, 64, 69]],
    ["d", "D-stemming", [69, 62, 66, 71]],
    ["bari", "Bariton", [50, 55, 59, 64]],
    ["eigen", "Eigen stemming", null]
  ]
};
const SHIFTS = [[0, "Normaal"], [-1, "½ toon lager"], [-2, "1 toon lager"], [-3, "1½ toon lager"], [-4, "2 tonen lager"], [1, "½ toon hoger"]];
const IN_TUNE = 5;   // cents

const conf = () => {
  const t = Object.assign({ shift: 0, custom: {} }, prefs.tuner || {});
  if (!TUNINGS[t.ins]) {
    const tab = currentTab(), mine = myInstruments();
    t.ins = TUNINGS[tab] ? tab : ["guitar", "bass", "ukulele", "cello"].find(k => mine.includes(k)) || "guitar";
  }
  return t;
};
const save = t => { prefs.tuner = t; savePrefs(); };
// the strings (MIDI, low → high) of the chosen tuning, with the shift
function stringsOf(t) {
  const list = TUNINGS[t.ins], key = list.some(x => x[0] === t[t.ins]) ? t[t.ins] : "std";
  const base = key === "eigen" ? (t.custom[t.ins] || list[0][2]) : list.find(x => x[0] === key)[2];
  return base.map(m => m + (key === "eigen" ? 0 : +t.shift || 0));
}
// "Eb2": flats once the tuning is lowered (Eb standard), else sharps
const nameOf = (m, flat) => note((flat ? NOTES_F : NOTES_S)[mod12(m)] + (Math.floor(m / 12) - 1));
const short = (m, flat) => note((flat ? NOTES_F : NOTES_S)[mod12(m)]);

function tunerScreen() {
  app.className = "";
  let t = conf(), lock = null, on = false;
  // the recorded instrument for the strings you tap (guitar/sound.js, cello/sound.js)
  const load = () => t.ins === "cello" ? loadCello() : loadStrings(t.ins);
  load();
  const recent = [];
  let lastHeard = 0, goodSince = 0, fade = null, warned = false;
  const tuned = new Set();

  const back = el("a", { class: "btn small back", href: "#/" }, "← Terug");
  const insSeg = el("div", { class: "seg", style: "margin:0" });
  const tunSel = el("select"), shiftSel = el("select");
  SHIFTS.forEach(([v, n]) => shiftSel.append(el("option", { value: v }, n)));
  const custom = el("div", { class: "tuner-custom" });
  const big = el("div", { class: "tuner-note" }, "–");
  const sub = el("div", { class: "tuner-sub" }, "Tik op 🎤 Start en speel een snaar.");
  const needle = el("i", { class: "tuner-needle" });
  const meter = el("div", { class: "tuner-meter" }, el("span", { class: "tuner-zone" }), el("span", { class: "tuner-mid" }),
    el("span", { class: "tuner-lbl l" }, "−50"), el("span", { class: "tuner-lbl r" }, "+50"), needle);
  const strings = el("div", { class: "tuner-strings" });
  const autoBtn = el("button", { class: "linkish tuner-auto" });
  // instrument, tuning and pitch in one row (opens a sheet)
  const pickTxt = el("b", { class: "tuner-pick-t" }), pickSub = el("span", { class: "hint tuner-pick-s", "data-notr": "" });
  const INS_NAMES = { guitar: "Gitaar", bass: "Bas", ukulele: "Ukulele", cello: "Cello" };
  const pickRow = el("button", { type: "button", class: "tuner-pick", onclick: () => {
    const ov = overlay("Stemming", insSeg, el("label", { class: "field", style: "margin-top:12px" }, "Stemming", tunSel), el("label", { class: "field" }, "Toonhoogte", shiftSel), custom,
      el("div", { class: "row", style: "justify-content:flex-end;margin-top:14px" }, el("button", { class: "primary", onclick: () => ov.remove() }, "Klaar")));
    ov.canClose = () => true;   // applies at once
  } }, el("span", { class: "grow" }, pickTxt, pickSub), icon("right", 18));
  const micBtn = el("button", { class: "primary tuner-go" });

  const flat = () => (+t.shift || 0) < 0;
  const drawStrings = () => {
    const s = stringsOf(t);
    strings.textContent = "";
    s.forEach((m, i) => strings.append(el("button", { class: "tuner-str" + (lock === i ? " on" : "") + (tuned.has(i) ? " ok" : ""), "data-i": i,
      title: "Tik: deze snaar stemmen en hem horen", onclick: () => { lock = i; ensureAudio(); if (t.ins === "cello") bowed(audio.currentTime + .03, m, .4, 2.5); else pluck(audio.currentTime + .03, m, .6, 2.5, t.ins); drawStrings(); drawAuto(); } },
      el("b", null, short(m, flat())), el("small", null, String(Math.floor(m / 12) - 1)))));
  };
  // automatic is the default; only once you picked a string there's a way back
  const drawAuto = () => { autoBtn.textContent = "Terug naar automatisch"; autoBtn.hidden = lock == null; };
  autoBtn.onclick = () => { lock = null; drawStrings(); drawAuto(); };
  const drawCustom = () => {
    custom.textContent = "";
    if (t[t.ins] !== "eigen") return;
    const s = stringsOf(t);
    custom.append(el("p", { class: "hint", style: "margin:4px 0 6px" }, "Zet elke snaar zelf een halve toon hoger of lager (laag → hoog)."),
      el("div", { class: "tuner-custom-row" }, s.map((m, i) => el("span", { class: "tuner-cs" },
        el("button", { class: "small", "aria-label": "Hoger", onclick: () => change(i, 1) }, "+"),
        el("b", null, short(m, false)),
        el("button", { class: "small", "aria-label": "Lager", onclick: () => change(i, -1) }, "−")))));
  };
  const change = (i, d) => { const s = stringsOf(t).slice(); s[i] = Math.max(16, Math.min(76, s[i] + d)); t.custom[t.ins] = s; save(t); tuned.clear(); drawAll(); };
  const drawAll = () => {
    insSeg.textContent = "";
    // the instruments you play (and the one on screen), so the row stays short
    [["guitar", "Gitaar"], ["bass", "Bas"], ["ukulele", "Ukulele"], ["cello", "Cello"]].filter(([k]) => k === t.ins || myInstruments().includes(k)).forEach(([k, n]) => insSeg.append(el("button", { class: t.ins === k ? "on" : "", onclick: () => { t.ins = k; save(t); load(); lock = null; tuned.clear(); drawAll(); } }, n)));
    insSeg.hidden = insSeg.children.length < 2;   // one instrument: nothing to pick
    tunSel.textContent = "";
    TUNINGS[t.ins].forEach(([k, n, m]) => tunSel.append(el("option", { value: k, selected: k === (t[t.ins] || "std") }, n + (m ? " (" + m.map(x => short(x, false)).join(" ") + ")" : ""))));
    shiftSel.value = String(t.shift || 0);
    shiftSel.disabled = t[t.ins] === "eigen";
    drawCustom(); drawStrings(); drawAuto();
    const key = t[t.ins] || "std", tun = TUNINGS[t.ins].find(x => x[0] === key) || TUNINGS[t.ins][0];
    pickTxt.textContent = ""; pickTxt.append(el("span", null, INS_NAMES[t.ins]), el("span", { "data-notr": "" }, " · "), el("span", null, tun[1]));
    pickSub.textContent = stringsOf(t).map(m => short(m, flat())).join(" ") + " · ";
    pickSub.append(tr((SHIFTS.find(([v]) => v === (+t.shift || 0)) || SHIFTS[0])[1]).toLowerCase());   // (the row itself is data-notr)
  };
  tunSel.onchange = () => { t[t.ins] = tunSel.value; if (tunSel.value === "eigen" && !t.custom[t.ins]) t.custom[t.ins] = TUNINGS[t.ins][0][2].slice(); save(t); lock = null; tuned.clear(); drawAll(); };
  shiftSel.onchange = () => { t.shift = +shiftSel.value; save(t); tuned.clear(); drawAll(); };

  // a heard pitch → the string it's meant to be (locked, or the nearest), the needle, ✓ after half a second in tune
  const heard = freq => {
    const m = 69 + 12 * Math.log2(freq / 440);
    recent.push(m); if (recent.length > 5) recent.shift();
    const mm = recent.slice().sort((a, b) => a - b)[Math.floor(recent.length / 2)];
    const s = stringsOf(t);
    const i = lock != null ? lock : s.reduce((b, x, j) => Math.abs(mm - x) < Math.abs(mm - s[b]) ? j : b, 0);
    const cents = Math.round((mm - s[i]) * 100);
    lastHeard = Date.now();
    meter.classList.remove("idle");
    big.textContent = short(s[i], flat());
    const off = Math.abs(cents);
    needle.style.left = (50 + Math.max(-50, Math.min(50, cents))) + "%";
    meter.classList.toggle("good", off <= IN_TUNE);
    sub.textContent = off <= IN_TUNE ? "✓ Gestemd" : off > 300 ? "Je speelt " + nameOf(Math.round(mm), flat()) + ": een andere snaar?"
      : (cents < 0 ? "Te laag: draai hoger" : "Te hoog: draai lager") + " · " + (cents > 0 ? "+" : "") + cents + " cent";
    strings.querySelectorAll(".tuner-str").forEach(b => b.classList.toggle("now", +b.dataset.i === i));
    if (off <= IN_TUNE) {
      if (!goodSince) goodSince = Date.now();
      if (Date.now() - goodSince > 500 && !tuned.has(i)) { tuned.add(i); const b = strings.querySelector('[data-i="' + i + '"]'); if (b) { b.classList.add("ok"); pop(b); } }
    } else goodSince = 0;
  };
  const start = async () => {
    // down to 30 Hz: a bass's low B is 31 Hz
    // the level, to tell "the microphone gives nothing" (wrong input on a PC, muted) from "nothing clear yet"
    let loudest = 0; const since = Date.now(); warned = false;
    const level = v => {
      loudest = Math.max(loudest, v);
      if (!warned && Date.now() - since > 4000 && loudest < 0.0005) {
        warned = true;
        sub.textContent = "De microfoon geeft geen geluid. Kies de juiste microfoon in je browser (🔒 of 🎤 in de adresbalk) of in je computer.";
      }
    };
    const ok = await startMic(null, level, heard, { lo: 30 });
    if (!ok) return toast("Geen toegang tot de microfoon. Sta die toe in je browser en probeer opnieuw.", 4500);
    on = true; drawMic();
    sub.textContent = "Speel een snaar, één tegelijk, en laat hem uitklinken.";
    fade = setInterval(() => { if (!document.body.contains(meter)) return clearInterval(fade); if (Date.now() - lastHeard > 1200) { meter.classList.add("idle"); recent.length = 0; goodSince = 0; } }, 300);
  };
  const stop = () => { stopMic(); on = false; clearInterval(fade); meter.classList.add("idle"); drawMic(); };
  const drawMic = () => { micBtn.textContent = ""; micBtn.append(icon("mic", 18), on ? " Stop" : " Start"); };
  micBtn.onclick = () => on ? stop() : start();

  drawAll(); drawMic(); meter.classList.add("idle");
  app.append(el("div", { class: "top" }, back, el("h1", { class: "grow", style: "font-size:1.25em;margin:0" }, "Stemmen")),
    el("section", { class: "card tuner" },
      pickRow,
      big, sub, meter, strings,
      el("div", { class: "tuner-autorow" }, autoBtn),
      micBtn,
      el("p", { class: "hint", style: "text-align:center" }, "Tik op een snaar om ze te horen.")));
}

export { tunerScreen };
