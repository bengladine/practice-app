import { ownOn } from "../core/backing.js";
import { el, pad, prefs, put, savePrefs, toast, todayKey } from "../core/dom.js";
import { audio, metro, stopMetronome } from "../core/metronome.js";
import { secState, setSec } from "../core/state.js";
import { CHORD_GROUPS, FAMILY, PROGS, QUAL, chordLong, chordOf, chordSym, chordToneNotes, chordVoicings, familyOk, parseRoman, progName, progShort, progTokens, progressionChords, shapeFor } from "../guitar/chords.js";
import { chordCell, fretboard } from "../guitar/neck.js";
import { click, ensureAudio, startSeq, strum } from "../guitar/sound.js";
import { IVNAME, ROOTS, noteName, pcOf } from "../guitar/theory.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: chords =================
// Three modes: "wisselen" = change between chosen chords; "posities" = one chord in every place on the neck;
// "schema" = a progression in roman numerals, in a key.
const drillChords = item => item.mode === "posities" ? chordVoicings(item) : item.mode === "schema" ? progressionChords(item) : (item.chords || []).map(chordOf).filter(Boolean);
// "Veel gebruikt" in the form: the first chords most guitarists learn
const POPULAR = ["G", "C", "D", "Em", "Am", "E", "A", "Dm", "F", "Bm"];
const ALL = CHORD_GROUPS.flatMap(g => Object.keys(g[1]));
// what the search field finds: the chords in the list that start with it, and any other chord by its name (Ebm7,
// F#dim) with a shape worked out for it, stored like a chord of your own ("Ebm7=x68676")
function findChords(q) {
  const low = q.trim().toLowerCase();
  if (!low) return [];
  // a small b or m is easy to mix up: "bm" is Bm, but "BM" isn't
  const name = q.trim().charAt(0).toUpperCase() + q.trim().slice(1);
  const hits = ALL.filter(c => c.toLowerCase().startsWith(low));
  const m = name.match(/^([A-G][#b]?)(.*)$/), qual = m && Object.keys(QUAL).find(k => QUAL[k].sym === m[2]);
  if (qual && pcOf(m[1]) >= 0 && !ALL.includes(name)) {
    const sh = shapeFor(m[1], qual, "open", 6);
    if (sh) hits.unshift(name + "=" + sh.frets.join(sh.frets.some(f => f > 9) ? " " : ""));
  }
  return hits;
}
const chordsModule = {
  listen: true,
  id: "chords", kind: "akkoorden", instrument: "guitar",
  addLabel: "♯ Akkoorden", formName: "akkoorden", emptyMessage: "Kies minstens één akkoord of een geldig schema",
  icon: "♯", kicker: s => ({ posities: "Akkoorden · posities", schema: "Akkoordenschema" }[s.mode] || "Akkoorden · wisselen"),
  title: d => d.mode === "schema" ? (progTokens(d).length > 5 && progShort(d) ? progShort(d) : progTokens(d).join("–")) + " in " + d.root
    : d.mode === "posities" ? chordLong(d.root, d.qual) + " · " + FAMILY[d.family || "caged"]
    : (d.chords || []).map(c => c.split("=")[0]).join(" – ") + " wisselen",
  practice(item, sec) {
    const st = secState(item, sec.key);
    // chords: "wisselen" = change between chosen chords; "posities" = one chord in every place on the neck
    const posMode = item.mode === "posities", schemaMode = item.mode === "schema";
    const chords = drillChords(item);
    const beats = +item.beats || 4;
    let fb = null;
    const fbBox = el("div", { class: "fb-wrap" });
    if (posMode) {
      fb = fretboard({ root: item.root, type: item.qual, pos: "hals", title: item.title }, chordToneNotes(item), prefs.chLabel || "interval");
      fbBox.append(fb.svg);
    }
    const voicingNotes = c => c.frets.map((f, s) => f === "x" ? null : { s, f }).filter(Boolean);
    const showShape = c => {
      if (!fb) return;
      fb.hitAll(c ? voicingNotes(c) : []);
      const lit = fbBox.querySelectorAll(".fb-dot.hit");
      if (!lit.length || fbBox.scrollWidth <= fbBox.clientWidth) return;
      const box = fbBox.getBoundingClientRect(), xs = [...lit].map(g => g.getBoundingClientRect());
      const mid = (Math.min(...xs.map(r => r.left)) + Math.max(...xs.map(r => r.right))) / 2 - box.left + fbBox.scrollLeft;
      fbBox.scrollTo({ left: mid - fbBox.clientWidth / 2, behavior: "smooth" });
    };
    // posities: walk up the neck and back down
    const order = posMode && chords.length > 1 ? chords.map((_, i) => i).concat(chords.map((_, i) => i).slice(1, -1).reverse()) : chords.map((_, i) => i);
    const grid = el("div", { class: "chords" });
    const cells = chords.map(c => {
      const cell = chordCell(c, () => { if (posMode) showShape(c); cells.forEach(x => x.classList.toggle("now", x === cell)); });
      if (c.roman) cell.prepend(el("div", { class: "roman" }, c.roman));
      grid.append(cell); return cell;
    });
    const beatBox = el("div", { class: "beats" });
    for (let b = 0; b < beats; b++) beatBox.append(el("i"));
    const mark = (ci, b) => {
      cells.forEach((c, i) => c.classList.toggle("now", i === ci));
      if (fb && b <= 0) showShape(ci >= 0 ? chords[ci] : null);
      [...beatBox.children].forEach((x, i) => x.classList.toggle("f", i === b));
    };
    const play = (t, btn) => {
      startSeq(t, 1, (i, time, later) => {
        if (i === 0 && metro && metro.visual) metro.visual.bar = beats;
        const ci = order[Math.floor(i / beats) % order.length], b = i % beats;
        click(time, b === 0);
        if (b === 0 && ownOn()) strum(chords[ci].frets, time, .3, 60 / t * beats - .05);
        later(time, () => mark(ci, b));
      }, () => { btn.classList.remove("on"); mark(-1, -1); });
      btn.classList.add("on");
    };

    // one-minute changes: how many clean changes in 60 seconds
    const runs = st.runs || [], best = st.best || 0;
    const oneMin = el("section", { class: "card" });
    const drawOneMin = () => {
      oneMin.textContent = "";
      put(oneMin, el("p", { class: "label" }, "1 minuut wisselen"),
        el("p", { class: "hint", style: "margin-top:0" }, "Wissel zo vaak je kan tussen " + chords.map(c => c.name).join(" en ") +
          " in 60 seconden. Tik bij elke goede wissel op +1."),
        el("div", { class: "row" },
          el("button", { class: "primary", onclick: startOneMin }, "⏱ Start"),
          best ? el("span", { class: "chip ok" }, "Record: " + best) : null,
          runs.length ? el("span", { class: "hint", style: "margin:0" }, "Laatste: " + runs.slice(-5).map(r => r.n).join(", ")) : null));
    };
    function startOneMin() {
      stopMetronome();
      let n = 0, left = 60;
      const count = el("div", { class: "bigcount" }, "0");
      const time = el("div", { class: "timer" }, "1:00");
      const plus = el("button", { class: "plus", onclick: () => { n++; count.textContent = n; } }, "+1 wissel");
      oneMin.textContent = "";
      put(oneMin, el("p", { class: "label" }, "1 minuut wisselen"), time, count, plus,
        el("button", { class: "small ghost", style: "margin-top:8px", onclick: () => { clearInterval(iv); drawOneMin(); } }, "Stoppen"));
      ensureAudio(); click(audio.currentTime + .05, true);
      const iv = setInterval(() => {
        left--; time.textContent = "0:" + pad(left);
        if (left > 0) return;
        clearInterval(iv);
        ensureAudio(); click(audio.currentTime + .05, true); click(audio.currentTime + .3, true);
        const nb = Math.max(best, n);
        toast(n > best && best ? "🎉 Nieuw record: " + n + "!" : n + " wissels in 1 minuut", 3500);
        setSec(item, sec.key, { runs: runs.concat([{ at: todayKey, n }]).slice(-20), best: nb });
      }, 1000);
    }
    drawOneMin();

    if (!chords.length) return { cards: [el("p", { class: "error" }, "Geen posities gevonden voor dit akkoord. Tik op ✏️ om iets anders te kiezen.")], after: [], play: () => {}, playLabel: "▶", hint: "" };
    const q = posMode ? QUAL[item.qual] : null;
    const lblBtn = posMode ? el("button", { class: "small", onclick: () => {
      prefs.chLabel = prefs.chLabel === "noot" ? "interval" : "noot"; savePrefs();
      const nf = fretboard({ root: item.root, type: item.qual, pos: "hals", title: item.title }, chordToneNotes(item), prefs.chLabel);
      fbBox.replaceChild(nf.svg, fb.svg); fb = nf; lblBtn.textContent = "🏷 " + (prefs.chLabel === "noot" ? "Noten" : "Intervallen");
    } }, "🏷 " + ((prefs.chLabel || "interval") === "noot" ? "Noten" : "Intervallen")) : null;
    const cards = [
      el("section", { class: "card" },
        el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, posMode ? "Posities · van laag naar hoog" : schemaMode ? (progName(item) || "Akkoordenschema") + " · in " + item.root : "Akkoorden"), beatBox),
        grid,
        el("p", { class: "hint", style: "margin-top:8px" }, (posMode ? "Tik op een vorm om hem te horen en op de hals te zien. " : "Tik op een akkoord om het te horen. ") +
          "Elk akkoord " + beats + " tel" + (beats > 1 ? "len" : "") + ". × = niet aanslaan, ○ = open snaar.")),
      posMode ? el("section", { class: "card" },
        el("div", { class: "row", style: "margin:0;justify-content:space-between" }, el("span", { class: "label", style: "margin:0" }, "Akkoordtonen op de hals"), lblBtn),
        fbBox,
        el("p", { class: "hint", style: "margin-top:8px" }, chordSym(item.root, item.qual) + " = " +
          q.iv.map(i => noteName(item.root, item.qual, pcOf(item.root) + i) + " (" + (i === 8 ? "#5" : IVNAME[i]) + ")").join(" · ") +
          ". Rood = grondtoon, geel = de vorm die nu speelt.")) : null
    ];
    return { cards, after: !posMode && !schemaMode && chords.length > 1 ? [oneMin] : [], play, playLabel: "▶",
             hint: posMode ? "▶ = speelt elke vorm, van laag naar hoog en terug" : "▶ = metronoom, wisselt elke " + beats + " tellen", own: true, meter: { bar: beats } };
  },
  preview(item) {
    const preview = el("div", { class: "chords" });
    drillChords(item).forEach(c => { const cell = chordCell(c); if (c.roman) cell.prepend(el("div", { class: "roman" }, c.roman)); preview.append(cell); });
    return preview;
  },
  form(s, preview) {
    let read;
    const content = [];
    let mode = s.mode || "wisselen";
    let chosen = (s.chords || []).slice();
    let beatsNow = [1, 2, 4, 8].includes(+s.beats) ? +s.beats : 4, group = "";
    const beats = el("div", { class: "chips", role: "group", "aria-label": "Elk akkoord / elke vorm", style: "margin:4px 0 12px" });
    const drawBeats = () => {
      beats.textContent = "";
      [[1, "1 tel"], [2, "2 tellen"], [4, "1 maat"], [8, "2 maten"]].forEach(([n, t]) => beats.append(el("button", { type: "button", class: "small" + (n === beatsNow ? " on" : ""),
        "aria-pressed": String(n === beatsNow), onclick: () => { beatsNow = n; drawBeats(); } }, t)));
    };
    drawBeats();
    // your chords in order, as diagrams: tap one to hear it, × takes it out
    const picked = el("div", { class: "ch-picked" });
    const search = el("input", { type: "search", placeholder: "Zoek een akkoord, bv. Bm of C7", "aria-label": "Zoek een akkoord", autocapitalize: "off", autocomplete: "off", spellcheck: "false" });
    const tabs = el("div", { class: "ch-groups", role: "group", "aria-label": "Soort" }), list = el("div", { class: "chips ch-list" });
    const custom = el("input", { placeholder: "bv. Hendrix=x76780" });
    const drawList = () => {
      const q = search.value.trim(), names = q ? findChords(q) : group ? Object.keys(CHORD_GROUPS.find(g => g[0] === group)[1]) : POPULAR;
      tabs.hidden = !!q;
      list.textContent = "";
      names.forEach(c => list.append(el("button", { class: "small", type: "button", "data-notr": "", onclick: () => { chosen.push(c); search.value = ""; draw(); } },
        c.split("=")[0] + (chosen.includes(c) ? " ✓" : ""))));
      if (!names.length) list.append(el("span", { class: "hint", style: "margin:0" }, "Niet gevonden. Maak het hieronder zelf."));
    };
    search.oninput = drawList;
    // Enter adds the first one found
    search.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); const c = findChords(search.value)[0]; if (c) { chosen.push(c); search.value = ""; draw(); } } };
    [["", "Veel gebruikt"]].concat(CHORD_GROUPS.map(g => [g[0], g[0]])).forEach(([k, t]) => {
      const b = el("button", { type: "button", class: "small" + (k === group ? " on" : ""), onclick: () => { group = k; [...tabs.children].forEach(x => x.classList.toggle("on", x === b)); drawList(); } }, t);
      tabs.append(b);
    });
    const draw = () => {
      picked.textContent = "";
      if (!chosen.length) picked.append(el("p", { class: "hint ch-none" }, "Tik hieronder op de akkoorden die je wil wisselen, in volgorde."));
      chosen.forEach((c, i) => {
        const o = chordOf(c);
        if (!o) return;
        picked.append(el("div", { class: "ch-card" }, el("span", { class: "ch-n", "aria-hidden": "true" }, String(i + 1)), chordCell(o),
          el("button", { type: "button", class: "ch-x", "aria-label": "Weg", title: "Weg", onclick: () => { chosen.splice(i, 1); draw(); } }, "×")));
      });
      drawList();
    };
    const addCustom = () => {
      const v = custom.value.trim().replace(/\s*=\s*/, "=");
      if (!chordOf(v)) return toast("Schrijf het als naam=x32010 (6 snaren, lage E eerst, x = niet spelen)", 4000);
      chosen.push(v); custom.value = ""; draw();
    };
    // posities
    const proot = sel(ROOTS.map(r => [r, r]), s.root || "C");
    const qual = sel(Object.entries(QUAL).map(([k, v]) => [k, v.name]), s.qual || "maj");
    const fam = sel(Object.entries(FAMILY).map(([k, v]) => [k, v.charAt(0).toUpperCase() + v.slice(1)]), s.family || "caged");
    const famHint = el("p", { class: "hint" });
    const posPreview = el("div", { class: "fb-wrap", style: "margin:4px 0 12px" });
    const drawPos = () => {
      [...fam.options].forEach(o => { o.disabled = !familyOk(qual.value, o.value); });
      if (!familyOk(qual.value, fam.value)) fam.value = familyOk(qual.value, "caged") ? "caged" : "gbe";
      famHint.textContent = fam.value === "caged"
        ? "Het hele akkoord in de 5 vormen van open akkoorden (C, A, G, E, D), verschoven zodat de grondtoon klopt. Samen dekken ze de hele hals."
        : "Het akkoord op 3 snaren, in alle omkeringen (grondtoon, terts of kwint onderaan). Klein, overal bruikbaar, ideaal voor ritme en solo's.";
      posPreview.textContent = "";
      const g = el("div", { class: "chords" });
      chordVoicings({ root: proot.value, qual: qual.value, family: fam.value }).forEach(c => g.append(chordCell(c)));
      posPreview.append(g);
    };
    proot.onchange = qual.onchange = fam.onchange = drawPos;
    draw(); drawPos();
    const ownBox = el("div", { hidden: true }, el("div", { class: "row", style: "margin:4px 0 0;flex-wrap:nowrap" }, el("div", { class: "field", style: "flex:1;margin:0" }, custom),
        el("button", { class: "small", type: "button", "aria-label": "Toevoegen", onclick: addCustom }, "+")),
      el("p", { class: "hint" }, "Fretten van lage E naar hoge e, x = niet spelen, 0 = open."));
    const ownBtn = el("button", { type: "button", class: "ch-own", "aria-expanded": "false", onclick: () => { ownBox.hidden = !ownBox.hidden; ownBtn.setAttribute("aria-expanded", String(!ownBox.hidden)); if (!ownBox.hidden) custom.focus(); } }, "＋ Eigen akkoord maken");
    custom.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } };
    const wisselPanel = el("div", null, el("div", { class: "field", style: "margin:0" }, "Jouw akkoorden"), picked,
      el("div", { class: "field" }, search), tabs, list, ownBtn, ownBox);
    const posPanel = el("div", null,
      el("div", { class: "grid3" }, field("Grondtoon", proot), field("Soort", qual), field("Vormen", fam)), famHint, posPreview);
    // schema (progression)
    const skey = sel(ROOTS.map(r => [r, r]), s.mode === "schema" ? s.root : "G");
    const known = PROGS.some(p => p[1] === s.prog);
    const sprog = el("select");
    const curProg = s.mode === "schema" ? (known ? s.prog : "eigen") : PROGS[0][1];
    [...new Set(PROGS.map(p => p[3]))].forEach(g => {
      const og = el("optgroup", { label: g });
      PROGS.filter(p => p[3] === g).forEach(p => og.append(el("option", { value: p[1], selected: p[1] === curProg },
        p[2] + (p[1].split(" ").length <= 5 && !/–/.test(p[2]) ? " · " + p[1].split(" ").join("–") : ""))));
      sprog.append(og);
    });
    sprog.append(el("option", { value: "eigen", selected: curProg === "eigen" }, "Eigen schema…"));
    const sown = el("input", { value: s.mode === "schema" && !known ? s.prog || "" : "", placeholder: "bv. I IV vi V  of  i bVII bVI V" });
    const sstyle = sel([["open", "Open akkoorden waar het kan"], ["barre", "Allemaal barré"], ["drieklank", "Drieklanken in één positie (G-B-e)"]], s.style || "open");
    const sPreview = el("div", { class: "fb-wrap", style: "margin:4px 0 12px" });
    const sHint = el("p", { class: "hint" });
    const sd = () => ({ mode: "schema", root: skey.value, prog: sprog.value === "eigen" ? sown.value.trim() : sprog.value, style: sstyle.value });
    const drawSchema = () => {
      sown.parentNode && (sown.parentNode.style.display = sprog.value === "eigen" ? "" : "none");
      const d = sd(), ch = progressionChords(d), bad = progTokens(d).filter(t => !parseRoman(t));
      sPreview.textContent = "";
      const g = el("div", { class: "chords" });
      ch.forEach(c => { const cell = chordCell(c); cell.prepend(el("div", { class: "roman" }, c.roman)); g.append(cell); });
      sPreview.append(g);
      sHint.textContent = bad.length ? "Niet begrepen: " + bad.join(", ") + ". Gebruik I II III IV V VI VII (hoofdletter = majeur, klein = mineur), b/# ervoor, 7 / maj7 / ° erachter."
        : ch.length ? "In " + d.root + ": " + ch.map(c => c.name).join(" – ") : "";
    };
    skey.onchange = sprog.onchange = sstyle.onchange = drawSchema; sown.oninput = drawSchema;
    const schemaPanel = el("div", null,
      el("div", { class: "grid2" }, field("Toonsoort", skey), field("Schema", sprog)),
      field("Eigen schema", sown), field("Spelen als", sstyle), sHint, sPreview);
    drawSchema();
    const segW = el("button", { type: "button" }, "Wisselen"), segP = el("button", { type: "button" }, "Posities"), segS = el("button", { type: "button" }, "Schema");
    const setMode = m => {
      mode = m;
      [[segW, wisselPanel, "wisselen"], [segP, posPanel, "posities"], [segS, schemaPanel, "schema"]].forEach(([b, p, k]) => { b.classList.toggle("on", m === k); p.style.display = m === k ? "" : "none"; });
      if (m === "schema") drawSchema();
    };
    segW.onclick = () => setMode("wisselen"); segP.onclick = () => setMode("posities"); segS.onclick = () => setMode("schema");
    setMode(mode);
    content.push(el("div", { class: "seg ch-seg" }, segW, segP, segS), wisselPanel, posPanel, schemaPanel, el("div", { class: "field", style: "margin:0" }, "Elk akkoord / elke vorm"), beats);
    read = () => mode === "posities"
      ? (chordVoicings({ root: proot.value, qual: qual.value, family: fam.value }).length ? { mode, root: proot.value, qual: qual.value, family: fam.value, beats: beatsNow } : null)
      : mode === "schema" ? (progressionChords(sd()).length && progTokens(sd()).every(parseRoman) ? Object.assign(sd(), { beats: beatsNow }) : null)
      : (chosen.length ? { mode, chords: chosen.slice(), beats: beatsNow } : null);
    return { content, read };
  }
};

export { chordsModule, drillChords };
