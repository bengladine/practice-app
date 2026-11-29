import { el, pad, prefs, put, savePrefs, toast, todayKey } from "../core/dom.js";
import { audio, metro, stopMetronome } from "../core/metronome.js";
import { secState, setSec } from "../core/state.js";
import { CHORD_GROUPS, FAMILY, PROGS, QUAL, chordLong, chordOf, chordSym, chordToneNotes, chordVoicings, familyOk, parseRoman, progName, progShort, progTokens, progressionChords } from "../guitar/chords.js";
import { chordCell, fretboard } from "../guitar/neck.js";
import { click, ensureAudio, startSeq, strum } from "../guitar/sound.js";
import { IVNAME, ROOTS, noteName, pcOf } from "../guitar/theory.js";
import { field } from "../screens/forms.js";
import { sel } from "./index.js";

// ================= module: chords =================
// Three modes: "wisselen" = change between chosen chords; "posities" = one chord in every place on the neck;
// "schema" = a progression in roman numerals, in a key.
const drillChords = item => item.mode === "posities" ? chordVoicings(item) : item.mode === "schema" ? progressionChords(item) : (item.chords || []).map(chordOf).filter(Boolean);
const chordsModule = {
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
        if (b === 0) strum(chords[ci].frets, time, .3, 60 / t * beats - .05);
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
             hint: posMode ? "▶ = speelt elke vorm, van laag naar hoog en terug" : "▶ = metronoom, wisselt elke " + beats + " tellen" };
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
    const beats = sel([["1", "1 tel"], ["2", "2 tellen"], ["4", "4 tellen (1 maat)"], ["8", "8 tellen (2 maten)"]], String(s.beats || 4));
    const chosenBox = el("div", { class: "chips", style: "margin:0 0 8px" });
    const custom = el("input", { placeholder: "bv. Hendrix=x76780" });
    const draw = () => {
      chosenBox.textContent = "";
      if (!chosen.length) chosenBox.append(el("span", { class: "hint", style: "margin:0" }, "Tik hieronder op de akkoorden die je wil wisselen, in volgorde."));
      chosen.forEach((c, i) => chosenBox.append(el("button", { class: "small on", type: "button", onclick: () => { chosen.splice(i, 1); draw(); } }, c.split("=")[0] + " ✕")));
      preview.textContent = "";
      const g = el("div", { class: "chords" });
      chosen.map(chordOf).filter(Boolean).forEach(c => g.append(chordCell(c)));
      preview.append(g);
    };
    const groups = el("div");
    CHORD_GROUPS.forEach(([name, list]) => groups.append(el("p", { class: "hint", style: "margin:8px 0 4px;font-weight:700" }, name),
      el("div", { class: "chips", style: "margin:0" }, Object.keys(list).map(c =>
        el("button", { class: "small", type: "button", onclick: () => { chosen.push(c); draw(); } }, c)))));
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
    const wisselPanel = el("div", null, el("label", { class: "field" }, "Wisselen tussen", chosenBox), preview, groups,
      el("label", { class: "field", style: "margin-top:12px" }, "Eigen akkoord", el("div", { class: "row", style: "margin:4px 0 0;flex-wrap:nowrap" }, custom,
        el("button", { class: "small", type: "button", onclick: addCustom }, "+"))),
      el("p", { class: "hint" }, "Fretten van lage E naar hoge e, x = niet spelen, 0 = open."));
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
    const segW = el("button", { type: "button" }, "⇄ Wisselen"), segP = el("button", { type: "button" }, "↕ Posities"), segS = el("button", { type: "button" }, "🎶 Schema");
    const setMode = m => {
      mode = m;
      [[segW, wisselPanel, "wisselen"], [segP, posPanel, "posities"], [segS, schemaPanel, "schema"]].forEach(([b, p, k]) => { b.classList.toggle("on", m === k); p.style.display = m === k ? "" : "none"; });
      if (m === "schema") drawSchema();
    };
    segW.onclick = () => setMode("wisselen"); segP.onclick = () => setMode("posities"); segS.onclick = () => setMode("schema");
    setMode(mode);
    content.push(el("div", { class: "seg" }, segW, segP, segS), wisselPanel, posPanel, schemaPanel, field("Elk akkoord / elke vorm", beats));
    read = () => mode === "posities"
      ? (chordVoicings({ root: proot.value, qual: qual.value, family: fam.value }).length ? { mode, root: proot.value, qual: qual.value, family: fam.value, beats: +beats.value } : null)
      : mode === "schema" ? (progressionChords(sd()).length && progTokens(sd()).every(parseRoman) ? Object.assign(sd(), { beats: +beats.value }) : null)
      : (chosen.length ? { mode, chords: chosen.slice(), beats: +beats.value } : null);
    return { content, read };
  }
};

export { chordsModule, drillChords };
