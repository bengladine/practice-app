import { ask, askDiscard, askUnsavedFiles } from "../core/ask.js";
import { el, put, rid, slug, toast } from "../core/dom.js";
import { tr } from "../core/i18n.js";
import { icon } from "../core/icons.js";
import { INSTRUMENTS, instrumentOf, myInstruments, newItemInstrument } from "../core/instruments.js";
import { MAATSOORTEN, meterOf } from "../core/metronome.js";
import { deleteItem, meta, openSongs, reload, secState, setSec, songs, temposOf } from "../core/state.js";
import { fileCache, readB64, shrinkImage, store } from "../core/store.js";
import { albumTracks, art, artistAlbums, cleanTrack, deezerBpm, findLyricsFor, findSongsterr, guessKey, lookupLyrics, searchArtists, searchSongs, songbookMatch, songbookTab, suggestBox, tabChords, tabFacts, tabLinks, year, ytSearch } from "../guitar/sheets.js";
import { cleanTab, partsOf } from "../guitar/tab.js";
import { isDrill, unitOf } from "../modules/index.js";
import { route } from "../router.js";
import { drumSongForm } from "./drum-form.js";
import { dueRow } from "./due.js";

// ================= forms =================
function overlay(title, ...content) {
  // the same window can't open twice (a second tap on + or ✏️ before the first one shows): the new one replaces it
  document.querySelectorAll(".overlay").forEach(o => { if (o.dataset.title === String(title)) o.remove(); });
  const sheet = put(el("div", { class: "sheet" }, el("h2", null, title)), content);
  const ov = el("div", { class: "overlay", "data-title": String(title) }, sheet);
  // Closing it from outside (a tap on the backdrop, swiping it down, Esc) first asks ov.canClose(): once you typed or
  // tapped something in it, "Wijzigingen weggooien?". A window that must ask more or save first sets its own.
  // canClose() gives true / false, or a promise of it when it asks something (core/ask.js).
  // Its own buttons (Save, Cancel…) close it with ov.remove() as before, without asking.
  let dirty = false;
  ov.isDirty = () => dirty;
  sheet.addEventListener("input", () => { dirty = true; });
  sheet.addEventListener("change", () => { dirty = true; });
  sheet.addEventListener("click", e => { if (e.target.closest('button[type="button"]:not(.sheet-close)')) dirty = true; });
  ov.canClose = () => !dirty || askDiscard();
  ov.dismiss = async () => { const ok = ov.canClose(); if (ok === true || await ok) ov.remove(); };
  dismissable(ov, sheet);
  document.body.append(ov);
  return ov;
}
// A small menu under a header button (Account, Tools): items = [[icon, label, action, note?], …] (null skipped).
// Like the windows: a tap outside closes it and goes no further (an invisible layer catches it), Esc closes it,
// and so does going to another screen.
function popMenu(anchor, items) {
  document.querySelectorAll(".pop-layer").forEach(x => x.remove());
  const layer = el("div", { class: "pop-layer" });
  const close = () => { layer.remove(); document.removeEventListener("keydown", esc); removeEventListener("hashchange", close); anchor.setAttribute("aria-expanded", "false"); };
  const esc = e => { if (e.key === "Escape") { close(); anchor.focus(); } };
  const menu = el("div", { class: "pop-menu", role: "menu" }, items.filter(Boolean).map(([ic, label, go, note]) =>
    el("button", { type: "button", role: "menuitem", class: "pop-item" + (ic === "trash" ? " danger" : ""), onclick: () => { close(); go(); } },
      icon(ic, 18), el("span", { class: "grow" }, label), note ? el("span", { class: "hint" }, note) : null)));
  layer.addEventListener("click", e => { if (e.target === layer) { e.preventDefault(); e.stopPropagation(); close(); } });
  const r = anchor.getBoundingClientRect();
  layer.append(menu);
  document.body.append(layer);
  layer.addEventListener("wheel", e => e.preventDefault(), { passive: false });   // the page stays put under the menu
  // under the button (above it when there is no room below), lined up with its end (in Arabic that is its left side), and never off the screen
  // (again in the next frame: by then the text is translated, and can be wider)
  const place = () => {
    menu.style.left = "0";   // (its full width: next to an edge it would be squeezed)
    const w = menu.offsetWidth, x = document.documentElement.dir === "rtl" ? r.left : r.right - w;
    menu.style.left = Math.round(Math.max(8, Math.min(x, innerWidth - w - 8))) + "px";
    const h = menu.offsetHeight, below = r.bottom + 6;
    menu.style.top = Math.round(below + h > innerHeight - 8 ? Math.max(8, r.top - 6 - h) : below) + "px";
  };
  place(); requestAnimationFrame(place);
  anchor.setAttribute("aria-expanded", "true");
  document.addEventListener("keydown", esc);
  addEventListener("hashchange", close);
  const first = menu.querySelector("button");
  if (first) first.focus({ preventScroll: true });
  return layer;
}
// A tap on the dim backdrop closes the window; only when the press also started there (a drag that ends outside a
// text field doesn't), and the tap goes no further, so nothing behind it is pressed.
// Swiping the sheet down (from the top of the window) closes it too; a short swipe springs back.
const NO_SWIPE = "input, textarea, select, iframe, [contenteditable], .fb-wrap, .kb-wrap, .lib-chips, .sheet-music, .files, .riff-pad, pre";
// a part of the sheet that scrolls by itself (a long tab): swiping there scrolls it
const scrolls = (x, sheet) => { for (; x && x !== sheet; x = x.parentElement) if (x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY)) return true; return false; };
function dismissable(ov, sheet) {
  let downHere = false;
  ov.addEventListener("pointerdown", e => { downHere = e.target === ov; });
  ov.addEventListener("click", e => {
    if (e.target !== ov) return;
    e.preventDefault(); e.stopPropagation();
    if (downHere) ov.dismiss();
    downHere = false;
  });
  let y0 = null, x0 = 0, dy = 0, t0 = 0, dragging = false;
  sheet.addEventListener("touchstart", e => {
    y0 = null;
    if (e.touches.length !== 1 || ov.scrollTop > 0 || e.target.closest(NO_SWIPE) || scrolls(e.target, sheet)) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; t0 = Date.now(); dragging = false;
  }, { passive: true });
  sheet.addEventListener("touchmove", e => {
    if (y0 == null) return;
    const d = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
    if (!dragging) {
      if (d < 8 && dx < 8) return;
      if (d < 8 || dx > d || ov.scrollTop > 0) { y0 = null; return; }   // sideways or up: not ours
      dragging = true;
      sheet.style.transition = "none";
    }
    e.preventDefault();
    dy = Math.max(0, d);
    sheet.style.transform = "translateY(" + dy + "px)";
  }, { passive: false });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    if (!dragging) return;
    dragging = false;
    const fast = dy / Math.max(1, Date.now() - t0) > .6;
    sheet.style.transition = "transform .2s ease-out";
    const leave = () => { sheet.style.transition = "transform .2s ease-out"; sheet.style.transform = "translateY(100vh)"; setTimeout(() => ov.remove(), 180); };
    const ok = (dy > 110 || (fast && dy > 40)) && ov.canClose();
    if (ok === true) return leave();
    // too short, or it asks first: the sheet springs back meanwhile
    sheet.style.transform = "";
    setTimeout(() => { sheet.style.transition = ""; }, 220);
    if (ok) ok.then(yes => { if (yes) leave(); });
  };
  sheet.addEventListener("touchend", end);
  sheet.addEventListener("touchcancel", end);
}
// Esc closes the window on top
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  const all = document.querySelectorAll("body > .overlay"), top = all[all.length - 1];
  if (top && top.dismiss) { e.preventDefault(); top.dismiss(); }
});
// a tempo: − and + (5 bpm), or type it. go(bpm) after a change; box.set(bpm) shows another one
function tempoBox(cur, go) {
  const clamp = v => Math.max(30, Math.min(300, v));
  const input = el("input", { type: "number", inputmode: "numeric", min: 30, max: 300, class: "tempo-num", "aria-label": "Tempo", "data-notr": "", value: cur });
  const to = v => { v = clamp(Math.round(+v) || cur); input.value = v; if (v === cur) return; cur = v; go(v); };
  const step = (d, label, ic) => el("button", { type: "button", class: "fp-step", "aria-label": label, onclick: () => to(cur + d) }, icon(ic, 18));
  input.onchange = () => to(input.value);
  input.onfocus = () => input.select();
  input.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); to(input.value); } };
  const box = el("div", { class: "row jam-tempo tempo-box" }, el("span", { class: "label grow", style: "margin:0" }, "Tempo"), step(-5, "Langzamer", "minus"), input, el("span", { "data-notr": "" }, "bpm"), step(5, "Sneller", "plus"));
  box.set = v => { cur = v; input.value = v; };
  return box;
}
const field = (label, input, hint) => el("label", { class: "field" }, label, input, hint ? el("p", { class: "hint" }, hint) : null);

// prefill (a new song only): { artist } from the library's search, so the artist's songs are suggested right away
// opts.onSaved(id): called once a new one is saved (a routine adding the exercise you just made)
function songForm(song, prefill, opts) {
  // drums: the short form (screens/drum-form.js); a drum song that already has a pasted tab keeps this one
  if (song ? instrumentOf(song) === "drums" && !isDrill(song) && !String(song.tab || "").trim() : newItemInstrument() === "drums") return drumSongForm(song, opts);
  const s = song || {};
  let kind = s.kind || "liedje";
  const f = {
    artist: el("input", { value: s.artist || "" }),
    title: el("input", { value: s.title || "", placeholder: "Titel" }),
    tuning: el("input", { value: s.tuning || "", placeholder: "Standaard, Drop D…" }),
    capo: el("input", { value: s.capo || "", inputmode: "numeric", placeholder: "0" }),
    bpm: el("input", { value: s.bpm || "", inputmode: "numeric", placeholder: "bv. 120" }),
    key: el("input", { value: s.key || "", placeholder: "bv. Em" }),
    maat: (() => { const x = el("select"); MAATSOORTEN.forEach(m => x.append(el("option", { value: m, selected: m === (s.maat || "4/4") }, m))); return x; })(),
    ug: el("input", { value: s.ug || "", type: "url", placeholder: "https://tabs.ultimate-guitar.com/…" }),
    video: el("input", { value: s.video || "", type: "url", placeholder: "YouTube-link (les of origineel)" }),
    notes: el("input", { value: s.notes || "", placeholder: "bv. les van … / speel mee met het origineel" }),
    lyrics: el("textarea", { spellcheck: "false", class: "lyrics-in", placeholder: "Leeg laten: bij een nieuw liedje zoekt de pagina de tekst zelf op." }),
    tab: el("textarea", { spellcheck: "false", placeholder: "[Intro]\ne|-----------------|\nB|-----------------|\n…\n\n[Riff 1]\n…" })
  };
  f.tab.value = s.tab || "";
  f.lyrics.value = s.lyrics || "";
  // catalogue info picked from the search (album, year, cover, duration)
  let meta = { album: s.album || "", year: s.year || "", artwork: s.artwork || "", durationMs: s.durationMs || 0, songsterr: s.songsterr || "" };
  let chosenArtist = null;
  const foundCard = el("div", { class: "found" });
  const albumsBox = el("div", { class: "albums" });
  const artistSug = suggestBox(f.artist, q => kind === "oefening" ? Promise.resolve([]) : searchArtists(q), it => {
    chosenArtist = it.value; f.artist.value = it.value.artistName; albumsBtn.style.display = ""; f.title.focus();
  });
  const titleSug = suggestBox(f.title, q => kind === "oefening" ? Promise.resolve([]) : searchSongs(q, chosenArtist), it => pickTrack(it.value));
  const albumsBtn = el("button", { class: "small", type: "button", style: "display:none", onclick: async e => {
    e.preventDefault();
    if (albumsBox.firstChild) { albumsBox.textContent = ""; return; }
    albumsBox.append(el("p", { class: "hint" }, "Albums laden…"));
    const al = await artistAlbums(chosenArtist);
    albumsBox.textContent = "";
    if (!al.length) return albumsBox.append(el("p", { class: "hint" }, "Geen albums gevonden."));
    al.forEach(a => albumsBox.append(el("button", { type: "button", class: "album", onclick: async ev => {
      ev.preventDefault();
      albumsBox.textContent = ""; albumsBox.append(el("p", { class: "hint" }, a.collectionName + " laden…"));
      const tr = await albumTracks(a);
      albumsBox.textContent = "";
      albumsBox.append(el("button", { type: "button", class: "small ghost", onclick: ev2 => { ev2.preventDefault(); albumsBox.textContent = ""; albumsBtn.click(); } }, "← Albums"),
        el("p", { style: "margin:6px 0;font-weight:700" }, a.collectionName + (a.releaseDate ? " (" + year(a.releaseDate) + ")" : "")));
      tr.forEach(t => albumsBox.append(el("button", { type: "button", class: "track", onclick: ev3 => { ev3.preventDefault(); albumsBox.textContent = ""; pickTrack(t); } },
        el("span", { class: "tn" }, String(t.trackNumber || "")), cleanTrack(t.trackName))));
    } }, el("img", { src: a.artworkUrl60 || "", alt: "" }), el("span", null, el("b", null, a.collectionName), el("small", null, year(a.releaseDate))))));
  } }, "📀 Albums");
  async function pickTrack(t) {
    titleSug.clear(); artistSug.clear();
    f.title.value = cleanTrack(t.trackName); f.artist.value = t.artistName;
    if (!chosenArtist) chosenArtist = { artistId: t.artistId, artistName: t.artistName };
    albumsBtn.style.display = "";
    meta = { album: t.collectionName || "", year: year(t.releaseDate), artwork: art(t.artworkUrl100 || t.artworkUrl60, 200), durationMs: t.trackTimeMillis || 0, songsterr: "" };
    const line = (ok, txt) => el("div", { class: "found-line" + (ok ? " ok" : "") }, (ok === null ? "… " : ok ? "✓ " : "– ") + txt);
    const lines = el("div");
    foundCard.textContent = "";
    put(foundCard, meta.artwork ? el("img", { src: meta.artwork, alt: "" }) : null,
      el("div", null, el("b", null, f.title.value), el("div", { class: "hint", style: "margin:0" }, f.artist.value + " · " + [meta.album, meta.year].filter(Boolean).join(" · ")), lines));
    // chords: from the built-in list, otherwise a search link to Ultimate Guitar
    const sb = songbookMatch(f.artist.value, f.title.value);
    if (sb && !f.tab.value.trim()) { f.tab.value = songbookTab(sb); if (sb[2]) f.capo.value = sb[2]; if (sb[3] && !f.bpm.value) f.bpm.value = sb[3]; if (sb[5]) f.maat.value = sb[5]; showParts(); applyFacts(); lines.append(line(true, "Akkoorden ingevuld (uit de lijst)" + (f.key.value ? " · toonsoort " + f.key.value : ""))); }
    else if (!f.tab.value.trim()) lines.append(line(false, "Akkoorden of tab: open ze via de knoppen hierboven, kopieer ze en tik op 📋 Plak"));
    // tab: look for the exact song on Songsterr (playable tab), meanwhile the lyrics
    const tl = line(null, "Tab zoeken op Songsterr…"); lines.append(tl);
    const tabP = findSongsterr(f.artist.value, f.title.value).then(u => {
      if (u) { meta.songsterr = u; tl.replaceWith(el("div", { class: "found-line ok" }, "✓ Tab gevonden op ", el("a", { href: u, target: "_blank", rel: "noopener" }, "Songsterr ↗"))); }
      else tl.replaceWith(line(false, "Niet op Songsterr gevonden: probeer akkoorden of tab op UG"));
    });
    // lyrics (private)
    if (!f.lyrics.value.trim()) {
      const l = line(null, "Songtekst zoeken…"); lines.append(l);
      const r = await lookupLyrics(f.artist.value, f.title.value, meta.album, meta.durationMs / 1000);
      if (r) { f.lyrics.value = r.text; f.lyrics.dataset.source = r.source; l.replaceWith(line(true, "Songtekst gevonden (" + r.source + ")")); }
      else l.replaceWith(line(false, "Geen songtekst gevonden (je kan hem zelf plakken)"));
    }
    // tempo from Deezer (not for 6/8-type songs: there the tempo counts eighths)
    if (!f.bpm.value) {
      const bl = line(null, "Tempo zoeken…"); lines.append(bl);
      const b = await deezerBpm(f.artist.value, f.title.value);
      if (b && !meterOf(f.maat.value).groups.length) { f.bpm.value = b; bl.replaceWith(line(true, "Tempo " + b + " bpm (Deezer)")); }
      else bl.replaceWith(line(false, "Tempo niet gevonden: tik mee met 👆 bij Tempo"));
    }
    await tabP;
  }

  // files: keep existing, add new, remove
  let files = (s.files || []).slice();
  const added = [], removed = [];
  const flist = el("ul", { class: "filelist" });
  const drawFiles = () => {
    flist.textContent = "";
    files.concat(added).forEach(x => flist.append(el("li", null,
      el("span", null, (x.mime === "application/pdf" ? "📄 " : "🖼 ") + x.name + " · " + Math.max(1, Math.round(x.size / 1024)) + " kB"),
      el("button", { class: "small ghost", onclick: e => {
        e.preventDefault();
        if (added.includes(x)) added.splice(added.indexOf(x), 1);
        else { files = files.filter(y => y !== x); removed.push(x); }
        drawFiles(); showParts();
      } }, "✕"))));
  };
  const picker = el("input", { type: "file", accept: "application/pdf,image/*", multiple: true, style: "display:none" });
  picker.onchange = async () => {
    for (const file of picker.files) {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      if (!isPdf && !/^image\//.test(file.type)) { toast(file.name + ": alleen PDF of foto"); continue; }
      const blob = isPdf ? file : await shrinkImage(file);
      if (blob.size > 15 * 1024 * 1024) { toast(file.name + " is te groot (max 15 MB)"); continue; }
      added.push({ id: rid() + rid(), name: file.name, mime: isPdf ? "application/pdf" : (blob.type || file.type), size: blob.size, blob });
    }
    picker.value = ""; drawFiles(); showParts();
  };
  drawFiles();

  const found = el("p", { class: "hint" });
  const showParts = () => {
    const p = partsOf({ tab: f.tab.value, kind, files: files.concat(added) });
    found.textContent = p.length ? "Stukken: " + p.map(x => x.title).join(" · ") : "Nog geen tab of bestand.";
  };
  f.tab.addEventListener("input", showParts);
  // what the tab tells us (Capo/Tuning/Key/6-8 lines, and the key from the chords): fill only empty fields
  const factsNote = el("p", { class: "hint", style: "margin-top:-4px;color:#1f6e40" });
  const applyFacts = () => {
    const fx = tabFacts(f.tab.value), got = [];
    if (fx.capo != null && !f.capo.value) { f.capo.value = fx.capo || ""; if (fx.capo) got.push("capo " + fx.capo); }
    if (fx.tuning && !f.tuning.value.trim()) { f.tuning.value = fx.tuning; got.push("stemming " + fx.tuning); }
    if (fx.maat && f.maat.value === "4/4" && !s.maat) { f.maat.value = fx.maat; got.push(fx.maat + "-maat"); }
    if (!f.key.value.trim()) {
      const k = fx.key || guessKey(tabChords(f.tab.value));
      if (k) { f.key.value = k; got.push("toonsoort " + k + (fx.key ? "" : " (uit de akkoorden)")); }
    }
    factsNote.textContent = got.length ? "✓ Herkend uit de tab: " + got.join(" · ") : "";
    return got;
  };
  let factsT = null;
  f.tab.addEventListener("input", () => { clearTimeout(factsT); factsT = setTimeout(applyFacts, 600); });
  // tap tempo: tap along on the beat
  let taps = [];
  const tapBtn = el("button", { class: "small", type: "button", style: "margin-top:6px;width:100%;justify-content:center", onclick: e => {
    e.preventDefault();
    const now = performance.now();
    taps = taps.filter(t => now - t < 2500).concat(now);
    if (taps.length >= 3) {
      const iv = taps.slice(1).map((t, i) => t - taps[i]).slice(-6), avg = iv.reduce((a, b) => a + b, 0) / iv.length;
      f.bpm.value = Math.round(60000 / avg);
    }
    tapBtn.textContent = taps.length < 3 ? "👆 Tik mee (" + taps.length + ")" : "👆 " + f.bpm.value + " – tik verder";
  } }, "👆 Tik mee");

  // the instrument (only asked when you play more than one; a new item gets the tab you're on)
  const instr = el("select");
  Object.entries(INSTRUMENTS).filter(([k]) => myInstruments().includes(k) || k === s.instrument)
    .forEach(([k, v]) => instr.append(el("option", { value: k, selected: k === (song ? instrumentOf(song) : newItemInstrument()) }, v.name)));
  // guitar-only parts of the form (tuning, capo, UG) hide for other instruments, the key for drums; the tab box
  // explains itself per instrument
  const gtr = n => { n.classList.add("gtr-only"); return n; };
  const ugField = n => { n.classList.add("ug-only"); return n; };   // guitar and bass (UG has bass tabs)
  const tonal = n => { n.classList.add("tonal-only"); return n; };
  const BOX = {
    guitar: ["Tab (tekst)", "Plak de tab, bv. van Ultimate Guitar. Kopjes zoals [Intro], [Riff 1], [Chorus] worden aparte stukken. Ontbreekt er een? Typ zelf een regel als [Riff 2] boven dat stuk. Alleen een PDF? Laat dit leeg.",
      "[Intro]\ne|-----------------|\nB|-----------------|\n…\n\n[Riff 1]\n…"],
    drums: ["Drumtab of notities (tekst)", "Plak een drumtab (bv. van Songsterr) of schrijf je eigen notities. Kopjes zoals [Intro], [Verse], [Chorus] worden aparte stukken die je apart oefent. Alleen een PDF? Laat dit leeg.",
      "[Intro]\nHH|x-x-x-x-x-x-x-x-|\nSD|----o-------o---|\nBD|o-------o-o-----|\n\n[Verse]\n…"],
    piano: ["Akkoorden of notities (tekst)", "Plak de akkoorden of schrijf je eigen notities. Kopjes zoals [Intro], [Couplet], [Refrein] worden aparte stukken die je apart oefent. Bladmuziek? Voeg ze toe als PDF of foto en laat dit leeg.",
      "[Intro]\nC   G   Am   F\n\n[Couplet]\n…"],
    organ: null,
    cello: ["Notities (tekst)", "Schrijf notities per stuk: vingerzettingen, streken, waar je van positie wisselt. Kopjes zoals [Maat 1–16], [Deel 2], [Coda] worden aparte stukken die je apart oefent. Je bladmuziek voeg je hieronder toe als PDF of foto.",
      "[Maat 1–16]\nlangzaam, let op de streken\n\n[Maat 17–32]\n…"],
    voice: ["Notities (tekst)", "Schrijf notities per stuk: waar je ademt, de hoge noten, hoe je het wil zingen. Kopjes zoals [Couplet], [Refrein], [Brug] worden aparte stukken die je apart oefent. De songtekst zelf vind je hieronder.",
      "[Couplet 1]\nadem na regel 2\n\n[Refrein]\nhoge noot op ‘…’: steun!"]
  };
  const tabLabel = el("span"), tabHint = el("p", { class: "hint" });
  const setInstr = () => {
    const [label, hint, ph] = BOX[instr.value] || (instr.value === "organ" ? BOX.piano : BOX.guitar);
    tabLabel.textContent = label; tabHint.textContent = hint; f.tab.placeholder = ph;
    if (typeof ov !== "undefined") { ov.classList.toggle("drums", instr.value === "drums"); ov.classList.toggle("notgtr", instr.value !== "guitar"); ov.classList.toggle("noug", !["guitar", "bass", "ukulele"].includes(instr.value)); ov.classList.toggle("notbass", instr.value !== "bass"); ov.classList.toggle("notuke", instr.value !== "ukulele"); }
  };
  instr.onchange = setInstr;   // first call: at the end, once the form (ov) exists
  const lblArtist = el("span"), segL = el("button", { type: "button" }, "🎵 Liedje"), segO = el("button", { type: "button" }, "📝 Oefening");
  const setKind = k => {
    kind = k;
    segL.classList.toggle("on", k === "liedje"); segO.classList.toggle("on", k === "oefening");
    lblArtist.textContent = k === "oefening" ? "Leraar / bron" : "Artiest";
    f.artist.placeholder = k === "oefening" ? "bv. Justin Guitar, les van Tom" : "Begin te typen, bv. foo…";
    f.title.placeholder = k === "oefening" ? "bv. Pentatonische ladder in A" : "Begin te typen of kies 📀 Albums";
    showParts();
  };
  segL.onclick = () => setKind("liedje"); segO.onclick = () => setKind("oefening");

  const due = dueRow(s);
  const saveBtn = el("button", { class: "primary" }, "Opslaan");
  const save = async () => {
    if (!f.title.value.trim()) { f.title.focus(); return toast("Geef het een titel"); }
    const when = due.read();
    if (!when) return;
    saveBtn.disabled = true;
    const id = s.id || slug(f.artist.value + "-" + f.title.value).slice(0, 40) + "-" + rid().slice(0, 4);
    try {
      for (let i = 0; i < added.length; i++) {
        const x = added[i];
        saveBtn.textContent = "Uploaden " + (i + 1) + "/" + added.length + "…";
        await store.putFile(x.id, { name: x.name, mime: x.mime, size: x.size, item: id }, await readB64(x.blob),
          p => { saveBtn.textContent = "Uploaden " + (i + 1) + "/" + added.length + " · " + Math.round(p * 100) + "%"; });
        files.push({ id: x.id, name: x.name, mime: x.mime, size: x.size });
      }
      added.length = 0;
      saveBtn.textContent = "Opslaan…";
      const data = {
        kind, instrument: instr.value, artist: f.artist.value.trim(), title: f.title.value.trim(), tuning: f.tuning.value.trim(),
        capo: +f.capo.value || 0, bpm: +f.bpm.value || null, maat: f.maat.value, key: f.key.value.trim(), ug: f.ug.value.trim(), video: f.video.value.trim(),
        notes: f.notes.value.trim(), tab: cleanTab(f.tab.value), files, updated: Date.now(),
        lyrics: f.lyrics.value.replace(/\r/g, "").trim(), lyricsSource: f.lyrics.value.trim() ? (f.lyrics.dataset.source || s.lyricsSource || "zelf ingevuld") : "",
        album: meta.album, year: meta.year, artwork: meta.artwork, durationMs: meta.durationMs, songsterr: meta.songsterr
      };
      Object.assign(data, when);
      if (!s.id) data.created = Date.now(), data.sections = {};
      await store.saveSong(id, data);
      for (const x of removed) { delete fileCache[x.id]; await store.deleteFile(x.id).catch(e => console.warn(e)); }
      openSongs.add(id); ov.remove(); await reload(); toast("Opgeslagen");
      if (!s.id && opts && opts.onSaved) opts.onSaved(id);
      // new song without lyrics: look them up in the background
      if (!s.id && !data.lyrics && data.kind !== "oefening" && data.title) {
        const saved = songs.find(x => x.id === id);
        if (saved && await findLyricsFor(saved, true)) route();
      }
    } catch (e) {
      saveBtn.disabled = false; saveBtn.textContent = "Opslaan";
      toast("Opslaan mislukt: " + (e.code || e.message), 4000);
    }
  };
  saveBtn.onclick = save;
  const del = async () => { if (await deleteItem(s)) ov.remove(); };
  const unsaved = () => !added.length || askUnsavedFiles();
  const close = async () => { if (await unsaved()) ov.remove(); };
  const ov = overlay(song ? "Bewerken" : "Nieuw",
    el("div", { class: "seg" }, segL, segO),
    instr.options.length > 1 ? field("Instrument", instr) : null,
    el("div", { class: "grid2" }, el("label", { class: "field" }, lblArtist, f.artist), el("label", { class: "field" }, "Titel", f.title)),
    el("div", { class: "row", style: "margin:-4px 0 8px" }, albumsBtn,
      tabLinks(() => ({ artist: f.artist.value, title: f.title.value, songsterr: meta.songsterr })),
      el("a", { class: "btn small", target: "_blank", rel: "noopener", href: "#", onclick: e => { e.currentTarget.href = ytSearch(f.artist.value, f.title.value, instr.value); } }, "🔎 YouTube ↗")),
    albumsBox, foundCard,
    factsNote,
    el("label", { class: "field" }, "Blad van de leraar (PDF of foto)", flist,
      el("button", { class: "small", type: "button", onclick: e => { e.preventDefault(); picker.click(); } }, "+ PDF of foto"), picker,
      el("p", { class: "hint" }, "Op je gsm kan je ook meteen een foto nemen van het blad.")),
    el("div", { class: "row", style: "margin:0 0 4px" }, el("button", { class: "small", type: "button", onclick: async e => {
      e.preventDefault();
      let t = "";
      try { t = await navigator.clipboard.readText(); } catch (err) {}
      if (!t || !t.trim()) return toast("Niets om te plakken. Kopieer eerst de tab (bv. op UG), of plak met lang drukken in het vak.", 4000);
      if (f.tab.value.trim() && !(await ask("De tab die er nu staat vervangen door wat je gekopieerd hebt?", { yes: "Vervangen", danger: true }))) return;
      f.tab.value = cleanTab(t); showParts();
      const got = applyFacts();
      toast("📋 Geplakt" + (got.length ? " · herkend: " + got.join(", ") : ""), 3500);
    } }, "📋 Plak tab uit klembord")),
    el("label", { class: "field" }, tabLabel, f.tab, tabHint),
    found,
    el("div", { class: "set-list opt-list" }, due.node),
    // what you need now and then: folded away (it fills itself from the search and the tab)
    el("details", { class: "more-opts" }, el("summary", null, "Meer opties", el("span", { class: "hint" }, " · tempo, stemming, toonsoort, links, songtekst")),
    el("div", { class: "grid3" }, gtr(field("Stemming", f.tuning)), gtr(field("Capo", f.capo)), el("label", { class: "field" }, "Tempo (bpm)", f.bpm, tapBtn)),
    el("div", { class: "grid2" }, tonal(field("Toonsoort", f.key)), field("Maatsoort", f.maat)),
    el("p", { class: "hint", style: "margin-top:-4px" }, "De metronoom telt de maatsoort. Bij 6/8 en 12/8 tikt hij de achtsten, met een accent op elke groep van drie."),
    ugField(field("Link Ultimate Guitar", f.ug)),
    field("Video", f.video),
    field("Notitie", f.notes),
    el("label", { class: "field" }, "Songtekst", f.lyrics,
      el("div", { class: "row", style: "margin-top:6px" }, el("button", { class: "small", type: "button", onclick: async e => {
        e.preventDefault();
        if (!f.title.value.trim()) return toast("Vul eerst artiest en titel in");
        const b = e.currentTarget; b.disabled = true; b.textContent = "Zoeken…";
        const r = await lookupLyrics(f.artist.value.trim(), f.title.value.trim());
        b.disabled = false; b.textContent = "🔎 Tekst opzoeken";
        if (r) { f.lyrics.value = r.text; f.lyrics.dataset.source = r.source; toast("📝 Tekst gevonden (" + r.source + ")"); }
        else toast("Geen tekst gevonden. Plak hem gerust zelf.", 3500);
      } }, "🔎 Tekst opzoeken")),
      el("p", { class: "hint" }, "Alleen voor jezelf: de tekst wordt bewaard in je eigen (privé) Firebase."))),
    el("div", { class: "row" },
      saveBtn,
      el("button", { onclick: close }, "Annuleren"),
      song ? el("button", { class: "ghost", style: "margin-inline-start:auto;color:#b3261e", onclick: del }, "🗑 Verwijderen") : null));
  // from outside: unsaved files ask that; otherwise what you typed asks "weggooien?"
  ov.canClose = () => added.length ? unsaved() : !ov.isDirty() || askDiscard();
  setKind(kind);
  setInstr();
  if (!song && prefill && prefill.artist) { f.artist.value = prefill.artist; f.artist.focus(); f.artist.dispatchEvent(new Event("input")); }
  else if (!song) f.title.focus();
}

// the example under "Let op", for the instrument of the exercise
const WATCH_OUT = {
  guitar: "bv. alleen downstrokes, palm mute", bass: "bv. gelijke noten, demp de snaren die je niet speelt",
  ukulele: "bv. ontspannen pols, gelijk strummen", drums: "bv. blijf ontspannen, gelijke achtsten op de hi-hat, ghost notes zacht",
  piano: "bv. losse pols, gelijke aanslag, let op de vingerzetting", organ: "bv. legato, de voeten zonder te kijken",
  cello: "bv. rechte streek, ontspannen duim", voice: "bv. ademsteun, ontspannen kaak"
};
function partSettings(song, sec) {
  const st = secState(song, sec.key);
  const hasPdf = (song.files || []).some(x => x.mime === "application/pdf");
  const tempos = el("input", { value: temposOf(song, sec.key).join(", "), inputmode: "numeric" });
  const start = el("input", { value: st.start || "", placeholder: "bv. 1:23" });
  const pages = el("input", { value: st.pages || "", placeholder: "alle pagina's" });
  const note = el("input", { value: st.note || "", placeholder: WATCH_OUT[instrumentOf(song)] || WATCH_OUT.guitar });
  const maat = el("select");
  maat.append(el("option", { value: "", selected: !st.maat }, "Zoals het liedje (" + (song.maat || "4/4") + ")"));
  MAATSOORTEN.forEach(m => maat.append(el("option", { value: m, selected: st.maat === m }, m)));
  const ov = overlay(sec.title + " – instellen",
    field("Tempo-trap (bpm)", tempos, "Gescheiden door komma's, bv. 70, 90, 110"),
    song.video ? field("Video start op", start, "Minuten:seconden waar dit stuk in de video begint") : null,
    hasPdf ? field("PDF-pagina's voor dit stuk", pages, "bv. 2 of 2-3. Leeg = alle pagina's.") : null,
    isDrill(song) ? null : field("Maatsoort van dit stuk", maat),
    field("Let op", note),
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: () => {
        const t = tempos.value.split(/[^0-9]+/).map(Number).filter(x => x >= (unitOf(song) === "s" ? 1 : 20) && x <= 300);
        ov.remove();
        setSec(song, sec.key, { tempos: t, start: start.value.trim(), pages: pages.value.trim(), note: note.value.trim(), maat: maat.value,
          ticks: (st.ticks || []).filter(x => t.includes(x)) });
      } }, "Opslaan"),
      el("button", { onclick: () => ov.remove() }, "Annuleren")));
}

export { field, overlay, partSettings, popMenu, songForm, tempoBox };
