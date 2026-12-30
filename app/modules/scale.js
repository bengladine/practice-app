import { ownOn } from "../core/backing.js";
import { note as noteText } from "../core/i18n.js";
import { el, prefs, savePrefs } from "../core/dom.js";
import { startMetronome } from "../core/metronome.js";
import { fretboard } from "../guitar/neck.js";
import { instrumentOf } from "../core/instruments.js";
import { click, pluck, startSeq } from "../guitar/sound.js";
import { ORDERS, SUBS, isArp, orderOf, scaleNotes, subOf, upDown } from "../guitar/scales.js";
import { IVNAME, ROOTS, SCALES, STR, TUNINGS, noteName, pcOf, reentrant, tuningKeyOf, tuningOf, tuningSuffix, tuningsFor } from "../guitar/theory.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

function positionOptions(root, type, open) {
  const n = SCALES[type].iv.length, opts = [["oct", "1 octaaf (beginner)"]];
  for (let i = 1; i <= n; i++) {
    const notes = scaleNotes(root, type, String(i), open);
    if (!notes.length) continue;
    const lo = Math.min(...notes.map(x => x.f)), hi = Math.max(...notes.map(x => x.f));
    opts.push([String(i), "Positie " + i + " · fret " + lo + "–" + hi]);
  }
  opts.push(["hals", "Hele hals (fret 0–15)"]);
  return opts;
}
const posLabel = (root, type, pos, open) => (positionOptions(root, type, open).find(o => o[0] === pos) || [, ""])[1].replace(/ \(beginner\)/, "");
const scaleTitle = d => d.root + " " + SCALES[d.type].name + (d.pos === "hals" ? " · hele hals" : d.pos === "oct" ? " · 1 octaaf" : " · positie " + d.pos) +
  (d.pos === "hals" ? "" : ({ tertsen: " · tertsen", groep3: " · groepjes van 3", groep4: " · groepjes van 4" }[orderOf(d)] || "") + ({ 1: " · kwarten", 3: " · triolen", 4: " · zestienden" }[subOf(d)] || "")) + tuningSuffix(d);

// tab of the scale up and down (as text, like a printed exercise); triplets: 12 on a line, so a line is whole beats
function scaleTab(notes, names = STR, order = "recht", sub = 2) {
  if (!notes.length) return "";
  const seq = upDown(notes, order), per = sub === 3 ? 12 : 16;
  const rows = [];
  for (let i = 0; i < seq.length; i += per) {
    const part = seq.slice(i, i + per);
    rows.push(names.map((_, s) => s).reverse().map(s => names[s] + "|-" + part.map(n => (n.s === s ? String(n.f) : "").padEnd(2, "-") + "-").join("") + "|").join("\n"));
  }
  return rows.join("\n\n");
}

// ================= module: scale =================
const scaleModule = {
  id: "scale", kind: "toonladder", instrument: "guitar", instruments: ["guitar", "bass", "ukulele"], byInstrument: true,
  addLabel: "🎼 Toonladder oefenen", formName: "toonladder", emptyMessage: "Kies een toonladder",
  icon: "🎼", kicker: () => "Toonladder",
  title: d => scaleTitle(d),
  // practice screen: fretboard (note names / intervals / none), tab up and down, ▶ plays it in eighths
  // the whole neck has only the metronome on its practice screen: here you hear the scale in position 1
  listen: it => it.pos === "hals" ? Object.assign({}, it, { pos: "1" }) : it,
  practice(item, sec) {
  const notes = scaleNotes(item.root, item.type, item.pos, tuningOf(item).open);
  const order = orderOf(item), sub = subOf(item);
  const box = el("div", { class: "fb-wrap" });
  let fb = null;
  const labels = { noot: "Noten", interval: "Intervallen", geen: "Geen namen" };
  const lblBtn = el("button", { class: "small" });
  const draw = () => {
    fb = fretboard(item, notes, prefs.fbLabel || "noot");
    box.textContent = ""; box.append(fb.svg);
    lblBtn.textContent = "🏷 " + labels[prefs.fbLabel || "noot"];
  };
  lblBtn.onclick = () => { const k = Object.keys(labels); prefs.fbLabel = k[(k.indexOf(prefs.fbLabel || "noot") + 1) % k.length]; savePrefs(); draw(); };
  draw();
  const iv = SCALES[item.type].iv.concat(SCALES[item.type].blue != null ? [SCALES[item.type].blue] : []).sort((a, b) => a - b);
  const cards = [
    el("section", { class: "card" },
      el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, "Hals"), lblBtn),
      box,
      el("p", { class: "hint", style: "margin-top:8px" },
        "Noten: " + iv.map(d => noteName(item.root, item.type, pcOf(item.root) + d) + " (" + IVNAME[d] + ")").join(" · ") +
        ". Rood = grondtoon" + (SCALES[item.type].blue != null ? ", groen = blue note" : "") + ".")),
    item.pos !== "hals" ? el("section", { class: "card" }, el("p", { class: "label" }, "Tab · op en neer"), el("pre", { class: "tab" }, scaleTab(notes, tuningOf(item).names, order, sub))) : null
  ];
  // the loop: up and down, without playing the turning notes twice
  const round = upDown(notes, order), seq = round.length > 1 ? round.slice(0, -1) : round;
  const play = (t, btn) => {
    if (item.pos === "hals") { startMetronome(t, () => btn.classList.remove("on")); btn.classList.add("on"); return; }
    startSeq(t, sub, (i, time, later) => {
      const n = seq[i % seq.length];
      if (ownOn()) pluck(time, n.p, .45, 60 / t / sub * 1.8, instrumentOf(item));
      if (i % sub === 0) click(time, i % (4 * sub) === 0);
      later(time, () => fb && fb.hit(n));
    }, () => { btn.classList.remove("on"); fb && fb.hit(null); });
    btn.classList.add("on");
  };
  return { cards, play, playLabel: item.pos === "hals" ? "🥁" : "▶",
           hint: item.pos === "hals" ? "🥁 = metronoom" : "▶ = speelt de toonladder op en neer (" + ["", "kwarten", "achtsten", "triolen", "zestienden"][sub] + ")", own: item.pos !== "hals" };
  },
  preview: item => fretboard(item, scaleNotes(item.root, item.type, item.pos, tuningOf(item).open), "noot").svg,
  // ins: guitar or bass (modules/index.js drillForm): which tunings you can pick
  form(s, preview, ins) {
    let read;
    const content = [];
    const root = sel(ROOTS.map(r => [r, noteText(r)]), s.root || "A");
    const type = sel(Object.entries(SCALES).map(([k, v]) => [k, v.name]), s.type || "pentmin");
    const pos = el("select");
    const tun = sel(tuningsFor(ins).map(([k, v]) => [k, v.name]), tuningKeyOf(Object.assign({}, s, { instrument: ins })));
    const order = sel(ORDERS, orderOf(s)), sub = sel(SUBS, String(subOf(s)));
    const how = el("div", { class: "grid2" }, field("Volgorde", order), field("Noten per tel", sub));   // not for the whole neck: that has only the metronome
    const hint = el("p", { class: "hint" });
    const fillPos = keep => {
      const v = keep ? pos.value : (pos.value || s.pos || "1");
      pos.textContent = "";
      positionOptions(root.value, type.value, TUNINGS[tun.value].open).forEach(([k, t]) => pos.append(el("option", { value: k, selected: k === v }, t)));
      if (!pos.value) pos.value = "1";
    };
    const draw = () => {
      const d = { root: root.value, type: type.value, pos: pos.value, tuning: tun.value, instrument: ins };
      preview.textContent = ""; preview.append(fretboard(d, scaleNotes(d.root, d.type, d.pos, tuningOf(d).open), "noot").svg);
      how.style.display = d.pos === "hals" ? "none" : "";
      hint.textContent = isArp(d.type) ? "Een arpeggio blijft in één positie: je hand hoeft niet te schuiven. Elke positie begint op een andere noot van het akkoord." : "Positie 1 begint op de grondtoon op de lage " + tuningOf(d).names[reentrant(tuningOf(d).open) ? 1 : 0] + "-snaar; de andere posities schuiven telkens één noot op. " +
        "Pentatonisch = 2 noten per snaar, 7-tonig = 3 noten per snaar.";
    };
    root.onchange = type.onchange = tun.onchange = () => { fillPos(true); draw(); };
    pos.onchange = draw;
    pos.value = s.pos || "1"; fillPos(false); if (s.pos) pos.value = s.pos; draw();
    content.push(el("div", { class: "grid2" }, field("Grondtoon", root), field("Toonladder", type)), field("Positie", pos), preview, hint, how, field("Stemming", tun));
    read = () => ({ root: root.value, type: type.value, pos: pos.value, tuning: tun.value, order: order.value, sub: +sub.value });
    return { content, read };
  }
};

export { posLabel, positionOptions, scaleModule, scaleTab, scaleTitle };
