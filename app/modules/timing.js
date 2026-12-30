import { el, toast } from "../core/dom.js";
import { locale } from "../core/i18n.js";
import { secState, setSec } from "../core/state.js";
import { calibrateAuto, calibrateTap, runTake, saveTimingPrefs, timingPrefs } from "../core/timing.js";
import { field, overlay } from "../screens/forms.js";
import { sel } from "./index.js";
import { GAPS, PATTERNS, VOICES, expected, fillTrend, gapOf, isFillBar, isSilent, match, patternOf, stats } from "./timing-data.js";

// ================= module: timing (op de tel), drums for now =================
// Play along with the click for a few bars; the phone listens (core/timing.js) and shows afterwards where every
// hit landed compared with the grid: per drum (bass drum, snare, hi-hat, fill) in front of or behind the beat, the
// spread, the 1 after a fill and after silent bars, and whether a fill speeds up. Item fields: pat (timing-data.js),
// bars (4/8/12/16), gap ("0", "2-2", …: bars of click, bars of silence), bpm (target tempo: top of the ladder).
// Progress: sections.main.tlast = the last take { at, bpm, cfg, offs: [ms|null per expected note], extras, cal }
// (so the teacher sees it in 👀 too), tlog = [{ at, bpm, mean, sd, tight, miss }] (the last 40).
// The analysis itself is instrument-neutral (voice "x"): another instrument only needs its own patterns.
const SVGNS = "http://www.w3.org/2000/svg";
const svg = (tag, a, ...kids) => { const n = document.createElementNS(SVGNS, tag); for (const k in a) if (a[k] != null) n.setAttribute(k, a[k]); kids.forEach(c => c && n.append(c)); return n; };
const defaults = s => ({ pat: patternOf(s.pat).id, bars: [4, 8, 12, 16].includes(+s.bars) ? +s.bars : 8, gap: gapOf(s.gap) ? s.gap : "0", bpm: Math.max(40, Math.min(240, +s.bpm || 90)) });
const voiceName = k => (VOICES.find(v => v[0] === k) || [k, k])[1];
const SHORT = { hh: "HH", t: "F", sd: "SD", bd: "BD", x: "" };
const colorOf = o => o == null ? "var(--danger)" : Math.abs(o) <= 10 ? "var(--ok)" : Math.abs(o) <= 25 ? "#d99a1a" : "var(--danger)";
// −12 → "12 ms voor de tel", 8 → "8 ms achter de tel"
const where = m => Math.abs(m) <= 4 ? "precies op de tel" : m < 0 ? -m + " ms voor de tel" : m + " ms achter de tel";
const day = t => new Date(t).toLocaleDateString(locale(), { day: "numeric", month: "short" });
const lanesOf = p => VOICES.map(v => v[0]).filter(k => [p.bar, p.fill].some(b => b && b.v[k]));

// the pattern as a small step grid: one row per drum, a dot where it plays (fill bar beside it)
function patternView(cfg) {
  const p = patternOf(cfg.pat), lanes = lanesOf(p), bars = p.fill ? [p.bar, p.fill] : [p.bar];
  const W = 300, gapW = 16, lh = 16, left = 26, H = lanes.length * lh + 6;
  const total = left + bars.length * W + (bars.length - 1) * gapW;
  const s = svg("svg", { viewBox: "0 0 " + total + " " + H, class: "tm-pat", role: "img", "aria-label": p.name, "data-notr": "" });
  lanes.forEach((k, li) => s.append(svg("text", { x: 0, y: li * lh + 14, class: "tm-lane" }, SHORT[k] || "•")));
  bars.forEach((bar, bi) => {
    const x0 = left + bi * (W + gapW), sw = W / bar.steps;
    s.append(svg("rect", { x: x0, y: 1, width: W, height: H - 2, rx: 6, class: bi ? "tm-fillbg" : "tm-barbg" }));
    for (let i = 0; i <= 4; i++) s.append(svg("line", { x1: x0 + i * W / 4, x2: x0 + i * W / 4, y1: 1, y2: H - 1, class: "tm-beat" }));
    lanes.forEach((k, li) => (bar.v[k] || []).forEach(st => s.append(svg("circle", { cx: x0 + (st + .5) * sw, cy: li * lh + 10, r: Math.min(5, sw / 2.6), class: "tm-note" }))));
  });
  return el("div", { class: "tm-pat-wrap" }, s, p.fill ? el("p", { class: "hint", style: "margin:2px 0 0" }, "Links de groove (3 maten), rechts de fill (elke 4de maat).") : null);
}

// one row of the "in front / behind" chart: every hit as a dot around the line (= the grid), the average as a bar
function spreadRow(label, list) {
  const st = stats(list);
  if (!st) return null;
  const R = 60, W = 400, H = 30, x = o => W / 2 + Math.max(-R, Math.min(R, o)) / R * (W / 2 - 6);
  const s = svg("svg", { viewBox: "0 0 " + W + " " + H, class: "tm-spread", "aria-hidden": "true" },
    svg("rect", { x: 0, y: 2, width: W, height: H - 4, rx: 4, class: "tm-zbg" }),
    svg("rect", { x: x(-25), y: 2, width: x(25) - x(-25), height: H - 4, class: "tm-z25" }),
    svg("rect", { x: x(-10), y: 2, width: x(10) - x(-10), height: H - 4, class: "tm-z10" }),
    svg("line", { x1: W / 2, x2: W / 2, y1: 0, y2: H, class: "tm-grid0" }));
  list.forEach((o, i) => { if (o != null) s.append(svg("circle", { cx: x(o), cy: 8 + (i * 7) % (H - 16), r: 3.2, fill: colorOf(o), class: "tm-dot" })); });
  s.append(svg("rect", { x: x(st.mean) - 2, y: 0, width: 4, height: H, rx: 2, class: "tm-mean" }));
  return el("div", { class: "tm-row" }, el("div", { class: "tm-row-lbl" }, el("b", null, label), el("span", null, st.n + "×")), s,
    el("div", { class: "tm-row-val" }, el("b", { style: "color:" + colorOf(st.mean) }, where(st.mean)), el("span", null, "spreiding ±" + st.sd + " ms")));
}

// the whole take on the grid: one row per bar, a lane per drum; each hit is moved from its grid line by how early
// or late it was (enlarged, so 10 ms can be seen), with a little line back to where it should have been
function gridView(cfg, bpm, offs, extras) {
  const p = patternOf(cfg.pat), gap = gapOf(cfg.gap), exp = expected(cfg, bpm), lanes = lanesOf(p);
  const left = 34, W = 960, lh = 15, rowH = lanes.length * lh + 12, K = 1;            // K: px per ms of offset
  const H = cfg.bars * rowH + 4, s = svg("svg", { viewBox: "0 0 " + (left + W + 6) + " " + H, class: "tm-grid", role: "img", "aria-label": "Je slagen op het grid", "data-notr": "" });
  const xOf = (pos, o) => left + pos * W + Math.max(-55, Math.min(55, (o || 0) * K));
  for (let b = 0; b < cfg.bars; b++) {
    const y0 = b * rowH + 2, bar = isFillBar(p, b) ? p.fill : p.bar;
    s.append(svg("rect", { x: left, y: y0, width: W, height: rowH - 4, rx: 6, class: isSilent(gap, b) ? "tm-silentbg" : isFillBar(p, b) ? "tm-fillbg" : "tm-barbg" }));
    s.append(svg("text", { x: 0, y: y0 + rowH / 2 + 3, class: "tm-barno" }, String(b + 1) + (isSilent(gap, b) ? " 🔇" : "")));
    for (let i = 0; i < bar.steps; i++) s.append(svg("line", { x1: left + i / bar.steps * W, x2: left + i / bar.steps * W, y1: y0, y2: y0 + rowH - 4, class: i % (bar.steps / 4) ? "tm-sub" : "tm-beat" }));
  }
  const laneY = (b, k) => b * rowH + 2 + 6 + (Math.max(0, lanes.indexOf(k)) + .5) * lh;
  exp.forEach((e, i) => {
    const y = laneY(e.bar, e.lead), gx = xOf(e.pos, 0), o = offs[i];
    if (o == null) { s.append(svg("path", { d: `M${gx - 4} ${y - 4}l8 8m0 -8l-8 8`, class: "tm-miss" })); return; }
    const hx = xOf(e.pos, o);
    // the other drums on this step (hi-hat with the bass drum on 1): one hit for the microphone, shown faintly
    e.voices.filter(k => k !== e.lead).forEach(k => s.append(svg("circle", { cx: hx, cy: laneY(e.bar, k), r: 3, class: "tm-with" })));
    s.append(svg("circle", { cx: gx, cy: y, r: 2, class: "tm-slot" }));
    s.append(svg("line", { x1: gx, x2: hx, y1: y, y2: y, stroke: colorOf(o), "stroke-width": 2 }));
    s.append(svg("circle", { cx: hx, cy: y, r: 5, fill: colorOf(o) }, svg("title", {}, (o > 0 ? "+" : "") + o + " ms")));
  });
  (extras || []).forEach(x => { if (x.bar < cfg.bars) s.append(svg("circle", { cx: left + x.pos * W, cy: x.bar * rowH + 2 + rowH / 2 - 2, r: 3, class: "tm-extra" })); });
  // how much it is enlarged: K px per ms here, against W px per bar in real time
  const mag = Math.round(K / (W / (4 * 60000 / bpm)));
  return el("div", null, el("div", { class: "tm-grid-wrap" }, s),
    el("p", { class: "hint", style: "margin:4px 0 0" }, mag > 1 ? "Afstand tot het grid " + mag + "× uitvergroot." : null, mag > 1 ? " " : null,
      "Links van de lijn = te vroeg, rechts = te laat. ✕ = niet gehoord, grijs bolletje = een slag die niet in het patroon staat."),
    el("p", { class: "hint", style: "margin:2px 0 0", "data-notr": "" }, lanes.length > 1 ? lanes.map(k => SHORT[k] + " = " + voiceName(k).toLowerCase()).join(" · ") : null));
}

// the result of one take: summary, the chart per drum and the special moments, the grid
function resultView(r) {
  const cfg = defaults(r.cfg || {}), exp = expected(cfg, r.bpm), offs = r.offs || [];
  const all = stats(offs), miss = offs.filter(o => o == null).length;
  const box = el("div", { class: "tm-result" });
  if (!all) return el("p", { class: "hint" }, "Niets gehoord. Staat de microfoon aan en ligt de telefoon dicht genoeg bij je? Probeer ‘Gevoeligheid: hoog’ in ⚙︎ Kalibreren.");
  box.append(el("div", { class: "chips", style: "margin:0 0 10px" },
    el("span", { class: "chip" }, r.bpm + " bpm"),
    el("span", { class: "chip" }, all.tight + "% binnen 10 ms"),
    el("span", { class: "chip" }, all.ok + "% binnen 25 ms"),
    miss ? el("span", { class: "chip" }, miss + " niet gehoord") : null,
    (r.extras || []).length ? el("span", { class: "chip" }, r.extras.length + " extra") : null,
    r.cal ? null : el("span", { class: "chip", title: "Kalibreer de microfoon voor exacte ms" }, "⚠ niet gekalibreerd")));
  box.append(el("p", { style: "margin:0 0 10px;font-size:1.15rem" }, el("b", null, "Alle slagen samen:", " ", where(all.mean)), " · ", "spreiding ±" + all.sd + " ms"));
  const rows = [];
  VOICES.forEach(([k, name]) => { const l = exp.map((e, i) => e.lead === k ? offs[i] : undefined).filter(x => x !== undefined); if (l.length) rows.push(spreadRow(name, l)); });
  const pick = f => exp.map((e, i) => f(e) ? offs[i] : undefined).filter(x => x !== undefined);
  const af = pick(e => e.afterFill), ag = pick(e => e.afterGap), sil = pick(e => e.silent), cl = pick(e => !e.silent);
  const special = [af.length ? spreadRow("De 1 na de fill", af) : null, ag.length ? spreadRow("De 1 na de stilte", ag) : null,
    sil.length ? spreadRow("In de stille maten", sil) : null, sil.length ? spreadRow("Met klik", cl) : null].filter(Boolean);
  box.append(el("div", { class: "tm-rows" }, el("div", { class: "tm-axis" }, el("span"), el("span", { class: "tm-axis-mid" }, el("span", null, "← te vroeg · voor de tel"), el("span", null, "achter de tel · te laat →")), el("span")), rows, special));
  const trend = fillTrend(exp, offs);
  if (trend != null && Math.abs(trend) >= 8) box.append(el("p", { class: "note", style: "margin:8px 0 0" },
    trend < 0 ? "In de fills versnel je: de laatste noten komen gemiddeld " + -trend + " ms vroeger dan de eerste." : "In de fills vertraag je: de laatste noten komen gemiddeld " + trend + " ms later dan de eerste."));
  else if (trend != null) box.append(el("p", { class: "hint", style: "margin:8px 0 0" }, "De fills blijven mooi gelijkmatig."));
  box.append(el("p", { class: "label", style: "margin:14px 0 6px" }, "Op het grid"), gridView(cfg, r.bpm, offs, r.extras));
  return box;
}

// ⚙︎ Kalibreren: the phone's delay (by ear or by tapping) and how loud a hit must be
function calibrateForm(onDone) {
  const p = timingPrefs(), status = el("p", { class: "note", style: "margin:8px 0" }, calText());
  const sens = sel([["laag", "Laag (luid drumstel, veel lawaai)"], ["normaal", "Normaal"], ["hoog", "Hoog (oefenpad, zacht spelen)"]], p.sens);
  sens.onchange = () => saveTimingPrefs({ sens: sens.value });
  const show = (r, how) => {
    status.textContent = r.ok ? "✓ Gemeten: " + Math.round(r.lat * 1000) + " ms vertraging (" + how + ")." :
      how === "op het gehoor" ? "Niet gelukt: de telefoon hoorde zijn eigen klikken niet goed. Zet het volume hoger, haal de koptelefoon eruit, of kies ‘Meetikken’." :
        "Niet gelukt: de tikken waren te ongelijk. Probeer opnieuw, rustig op elke klik.";
    onDone && onDone();
  };
  const auto = el("button", { class: "primary", onclick: async () => { status.textContent = "Luisteren… even stil zijn."; try { show(await calibrateAuto(), "op het gehoor"); } catch (e) { status.textContent = micError(e); } } }, "🔊 Op het gehoor meten");
  const tap = el("button", { onclick: async () => {
    status.textContent = "Tik vanaf de 5de klik mee op de tafel naast de telefoon.";
    try { show(await calibrateTap((i, n) => { status.textContent = i < 4 ? "Luister… " + (4 - i) : "Tik mee! " + (i - 3) + " / " + (n - 4); }), "meetikken"); }
    catch (e) { status.textContent = micError(e); }
  } }, "👆 Meetikken");
  const ov = overlay("Timing: microfoon instellen",
    el("p", { class: "hint" }, "Een telefoon speelt de klik iets te laat af en hoort je slag iets te laat. Meet die vertraging één keer op dit toestel, dan kloppen de milliseconden."),
    el("p", { class: "hint" }, "Op het gehoor: zonder koptelefoon, volume flink open, stil in de kamer. De telefoon speelt klikken en hoort ze terug."),
    el("p", { class: "hint" }, "Meetikken: als je met koptelefoon speelt. Tik op elke klik; je eigen gevoel telt mee, dus laat het liefst je leraar doen."),
    el("div", { class: "row" }, auto, tap), status,
    field("Gevoeligheid", sens, "Hoe luid een slag moet zijn om te tellen. Komen er slagen bij die je niet speelde? Kies lager."),
    el("div", { class: "row" }, el("button", { onclick: () => { saveTimingPrefs({ lat: null, how: null, clickPeak: null }); status.textContent = calText(); onDone && onDone(); } }, "Meting wissen"),
      el("button", { class: "primary", style: "margin-inline-start:auto", onclick: () => ov.remove() }, "Klaar")));
}
function calText() {
  const p = timingPrefs();
  return p.lat != null ? "Vertraging van dit toestel: " + Math.round(p.lat * 1000) + " ms (" + (p.how === "tik" ? "meetikken" : "op het gehoor") + ")."
    : "Nog niet gemeten op dit toestel: de spreiding en de verschillen tussen je drums kloppen, maar ‘hoe vroeg of laat’ kan een paar ms tot tientallen ms verschoven zijn.";
}
const micError = e => e && e.message === "no-worklet" ? "Deze browser kan niet meeluisteren. Probeer Chrome, Safari of Firefox, recent." : "Geen microfoon: geef de app toegang tot de microfoon en probeer opnieuw.";

const timingModule = {
  id: "timing", kind: "timing", instruments: ["drums"],
  addLabel: "📐 Timing", formName: "timing", emptyMessage: "Kies een patroon",
  icon: "📐", kicker: () => "Timing · drums",
  title: s => { const d = defaults(s), g = gapOf(d.gap); return patternOf(d.pat).name + (g ? " · " + g.on + " aan, " + g.off + " stil" : ""); },
  defaultTempos: s => { const b = defaults(s).bpm; return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])]; },
  practice(item) {
    const cfg = defaults(item), p = patternOf(cfg.pat), gap = gapOf(cfg.gap);
    const cal = el("p", { class: "hint", style: "margin:8px 0 0" });
    const drawCal = () => { cal.textContent = timingPrefs().lat != null ? "Microfoon gemeten: " + Math.round(timingPrefs().lat * 1000) + " ms vertraging." : "⚠ Microfoon nog niet gemeten op dit toestel (⚙︎ Kalibreren)."; };
    drawCal();
    const live = el("p", { class: "tm-live", "aria-live": "polite" }, "Kies hieronder een tempo om te beginnen.");
    const lastHit = el("span", { class: "tm-last", "data-notr": "" });
    const result = el("div");
    const showSaved = () => {
      const st = secState(item, "main"), r = st.tlast;
      result.textContent = "";
      if (!r) { result.append(el("p", { class: "hint" }, "Nog geen opname. Speel een keer mee: hier zie je daarna elke slag op het grid.")); return; }
      result.append(el("p", { class: "hint", style: "margin:0 0 8px" }, "Laatste keer:", " ", el("span", { "data-notr": "" }, day(r.at))), resultView(r));
      const log = (st.tlog || []).slice(-6).reverse();
      if (log.length > 1) result.append(el("p", { class: "label", style: "margin:14px 0 4px" }, "Eerder"),
        el("ul", { class: "tm-log" }, log.map(l => el("li", null, el("span", { "data-notr": "" }, day(l.at) + " · " + l.bpm + " bpm · "), where(l.mean), el("span", { "data-notr": "" }, " · ±" + l.sd + " ms · "), l.tight + "% binnen 10 ms"))));
    };
    showSaved();
    const cards = [
      el("section", { class: "card" },
        el("p", { class: "label", style: "margin-top:0" }, p.name), patternView(cfg),
        el("p", { class: "hint", style: "margin:8px 0 0" }, "Kies een tempo: één maat aftellen, dan speel je " + cfg.bars + " maten mee met de klik.",
          gap ? " " : null, gap ? "Telkens " + gap.on + " met klik, dan " + gap.off + " stil: hou daar zelf de tijd." : null, " ", "De telefoon luistert mee en toont daarna hoe precies je op het grid zat."),
        el("p", { class: "hint", style: "margin:4px 0 0" }, "Leg de telefoon een paar meter van het drumstel. Met koptelefoon hoort de microfoon de klik niet: het best."),
        cal, el("div", { class: "row", style: "margin-top:8px" }, el("button", { class: "small", onclick: () => calibrateForm(drawCal) }, "⚙︎ Kalibreren")),
        el("div", { class: "tm-live-box" }, live, lastHit)),
      el("section", { class: "card" }, el("p", { class: "label", style: "margin-top:0" }, "Resultaat"), result)
    ];
    let starting = false;
    const play = async (bpm, btn) => {
      if (starting) return;                                   // still waiting for the microphone
      starting = true;
      btn.classList.add("on");
      live.textContent = "Microfoon aanzetten…"; lastHit.textContent = "";
      let heard = 0;
      const exp = expected(cfg, bpm), barSec = 4 * 60 / bpm;
      try {
        const ok = await runTake({ bpm, bars: cfg.bars, silent: b => isSilent(gap, b), alive: () => live.isConnected,
          onBar: b => { live.textContent = b < 0 ? "Aftellen…" : "Maat " + (b + 1) + " van " + cfg.bars + (isSilent(gap, b) ? " · stil: hou de tijd" : isFillBar(p, b) ? " · fill" : "") + " · " + heard + " slagen gehoord"; },
          onHit: t => {
            heard++;
            // the nearest note of the pattern: how far off this hit was, right away
            let best = null; exp.forEach(e => { if (best == null || Math.abs(t - e.t) < Math.abs(t - best.t)) best = e; });
            if (!best || Math.abs(t - best.t) > barSec / 8 || t < -0.1) return;
            const o = Math.round((t - best.t) * 1000);
            lastHit.textContent = (o > 0 ? "+" : "") + o + " ms"; lastHit.style.color = colorOf(o);
          },
          onEnd: ({ hits, played, done }) => {
            btn.classList.remove("on"); lastHit.textContent = "";
            if (!live.isConnected) return;                                   // left the screen
            if (played < barSec * 2) { live.textContent = "Gestopt. Speel minstens 2 maten voor een resultaat."; return; }
            // stopped early: only the bars that were played
            const bars = done ? cfg.bars : Math.max(1, Math.floor(played / barSec));
            const c = Object.assign({}, cfg, { bars }), e2 = expected(c, bpm), m = match(e2, hits, bpm);
            const r = { at: Date.now(), bpm, cfg: c, offs: m.offs, extras: m.extras.slice(0, 80), cal: timingPrefs().lat != null };
            const s = stats(m.offs) || {};
            const st = secState(item, "main");
            const log = (st.tlog || []).concat(s.n ? [{ at: r.at, bpm, mean: s.mean, sd: s.sd, tight: s.tight, miss: m.offs.filter(o => o == null).length }] : []).slice(-40);
            setSec(item, "main", { tlast: r, tlog: log }, true);
            live.textContent = done ? "Klaar! Zo zat je op het grid:" : "Gestopt na " + bars + " maten. Zo zat je op het grid:";
            showSaved();
            result.scrollIntoView({ block: "start", behavior: "smooth" });
          } });
        starting = false;
        if (!ok) btn.classList.remove("on");
      } catch (e) {
        starting = false;
        btn.classList.remove("on");
        live.textContent = micError(e);
        toast(micError(e));
      }
    };
    return { cards, play, playLabel: "📐", hint: "📐 = aftellen, meespelen, resultaat", noGroove: true };
  },
  preview: item => patternView(defaults(item)),
  form(s, preview) {
    const d0 = defaults(s);
    const pat = el("select");
    [...new Set(PATTERNS.map(p => p.group))].forEach(g => {
      const og = el("optgroup", { label: g });
      PATTERNS.filter(p => p.group === g).forEach(p => og.append(el("option", { value: p.id, selected: p.id === d0.pat }, p.name)));
      pat.append(og);
    });
    const bars = sel([["4", "4 maten"], ["8", "8 maten"], ["12", "12 maten"], ["16", "16 maten"]], String(d0.bars));
    const gap = sel(GAPS, d0.gap);
    const bpm = el("input", { type: "number", min: 40, max: 240, value: d0.bpm });
    const cur = () => defaults({ pat: pat.value, bars: +bars.value, gap: gap.value, bpm: Math.round(+bpm.value) });
    const draw = () => { preview.textContent = ""; preview.append(patternView(cur())); };
    pat.onchange = draw;
    draw();
    return { content: [field("Patroon", pat, "Duidelijkst voor bass drum tegenover snare: ‘Bass drum 1 & 3, snare 2 & 4’ (zonder hi-hat)."),
      el("div", { class: "grid2" }, field("Lengte", bars), field("Stille maten", gap)),
      field("Doeltempo (bpm)", bpm, "De tempo-trap wordt 60% → 80% → 100% van dit tempo."), preview], read: cur };
  },
  onEdit(old, data) {
    if (+old.bpm !== +data.bpm) data.sections = { main: Object.assign({}, secState(old, "main"), { tempos: null, ticks: [] }) };
  }
};

export { resultView, timingModule };
