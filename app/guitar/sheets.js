import { el, prefs, rid, savePrefs, slug, toast } from "../core/dom.js";
import { meterOf } from "../core/metronome.js";
import { openSongs, reload, songs } from "../core/state.js";
import { store } from "../core/store.js";
import { route } from "../router.js";
import { overlay } from "../screens/forms.js";
import { chordOf, shapeFor } from "./chords.js";
import { chordCell } from "./neck.js";
import { NOTES_F, NOTES_S, mod12, pcOf } from "./theory.js";

// ================= chord sheets (chords above lyrics), transposing, lyrics =================
// A sheet line like "A[G]mazing grace, how [C]sweet the [G]sound" (ChordPro style) is shown as
//    G               C        G
//   Amazing grace, how sweet the sound
const CHORD_RE = /^[A-G][#b]?(m|maj7|maj9|m7b5|m7|m6|m9|7|6|9|11|13|dim7?|°|aug|\+|sus2|sus4|add9|5)*(\/[A-G][#b]?)?$/;
const isChordName = t => CHORD_RE.test(String(t).trim());
const hasInlineChords = text => /\[[A-G][#b]?[^\]\s]{0,8}\][^\n]*\S|\S[^\n]*\[[A-G][#b]?[^\]\s]{0,8}\]/.test(text || "");
// spell the new chords like the new key does: Ab major has Db (not C#), E major has C#m (not Dbm)
let sheetFlat = false;
function keyIsFlat(firstChord, semis) {
  const m = String(firstChord || "").match(/^([A-G][#b]?)(m(?!aj))?/);
  if (!m) return false;
  const pc = mod12(pcOf(m[1]) + semis);
  return m[2] ? [2, 7, 0, 5, 10, 3].includes(pc) : [5, 10, 3, 8, 1, 6].includes(pc);
}
function transposeChord(name, semis) {
  if (!semis) return name;
  const N = sheetFlat ? NOTES_F : NOTES_S;
  return name.replace(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/, (x, r, q, bass) =>
    N[mod12(pcOf(r) + semis)] + q + (bass ? "/" + N[mod12(pcOf(bass) + semis)] : ""));
}
const firstChordOf = text => { const re = /\[([^\]]+)\]/g; let m; while ((m = re.exec(String(text || "")))) if (isChordName(m[1])) return m[1].trim(); return null; };
const setSheetKey = (song, semis) => { sheetFlat = keyIsFlat(firstChordOf(song.tab), semis); };
function renderSheet(text, semis, chordsOnly) {
  return String(text || "").split("\n").map(line => {
    if (!/\[[^\]]+\]/.test(line)) return chordsOnly && line.trim() ? null : line;
    let lyr = "", chl = "";
    const parts = line.split(/\[([^\]]+)\]/);          // text, chord, text, chord, …
    lyr = parts[0];
    const chords = [];
    for (let i = 1; i < parts.length; i += 2) {
      const ch = isChordName(parts[i]) ? transposeChord(parts[i].trim(), semis) : parts[i];
      chords.push(ch);
      let col = lyr.length;
      if (chl.length && col < chl.length + 1) { lyr = lyr.padEnd(chl.length + 1); col = lyr.length; }
      chl = chl.padEnd(col) + ch;
      lyr += parts[i + 1] || "";
    }
    if (chordsOnly) return chords.join("   ");
    return lyr.trim() ? chl + "\n" + lyr : chl;
  }).filter(l => l != null).join("\n");
}
// all chords used in a text (in order of first appearance), transposed
function sheetChords(text, semis) {
  const out = [];
  String(text || "").replace(/\[([^\]]+)\]/g, (x, c) => { c = c.trim(); if (isChordName(c)) { const t = transposeChord(c, semis); if (!out.includes(t)) out.push(t); } });
  return out;
}
// "F#m7" → a diagram shape (from the chord list, else built)
function shapeForName(name) {
  const c = chordOf(name);
  if (c) return c;
  const m = name.match(/^([A-G][#b]?)([^/]*)/);
  if (!m) return null;
  const q = { "": "maj", m: "min", "7": "7", m7: "m7", maj7: "maj7", dim: "dim", "°": "dim", aug: "aug", "+": "aug", sus2: "sus2", sus4: "sus4", m7b5: "m7b5", "5": "maj" }[m[2]] || (m[2].startsWith("m") ? "min" : "maj");
  if (m[2] === "5") {                       // power chord: root on the low E (up to fret 7), else on the A string
    const e = mod12(pcOf(m[1]) - 4), a = mod12(pcOf(m[1]) - 9);
    return { name, frets: e <= 7 ? [e, e + 2, e + 2, "x", "x", "x"] : ["x", a, a + 2, a + 2, "x", "x"] };
  }
  const sh = shapeFor(m[1], q, "open", 6);
  return sh ? { name, frets: sh.frets } : null;
}
const songSemis = s => +s.transpose || 0;

// how a part's text is shown: tab as is; chord sheets rendered (optionally chords only), transposed
function sheetText(song, text) {
  if (!hasInlineChords(text)) return text;
  setSheetKey(song, songSemis(song));
  return renderSheet(text, songSemis(song), prefs.chordsOnly);
}
// controls for chord sheets: key up/down + lyrics on/off, and the chords of the song as tappable diagrams
function sheetTools(song, text, onChange) {
  if (!hasInlineChords(text)) return null;
  const semis = songSemis(song);
  const setT = async d => {
    song.transpose = ((semis + d) % 12 + 12) % 12; if (song.transpose > 6) song.transpose -= 12;
    try { await store.saveSong(song.id, { transpose: song.transpose }); } catch (e) { toast("Opslaan mislukt"); }
    onChange();
  };
  const grid = el("div", { class: "chords" });
  setSheetKey(song, semis);
  sheetChords(text, semis).map(shapeForName).filter(Boolean).forEach(c => grid.append(chordCell(c)));
  return el("div", null,
    el("div", { class: "row", style: "margin:4px 0 6px" },
      el("span", { class: "hint", style: "margin:0" }, "Toonsoort"),
      el("button", { class: "small", onclick: () => setT(-1) }, "−"),
      el("span", { class: "chip" }, (() => { const fc = firstChordOf(song.tab); setSheetKey(song, semis); const k = fc ? transposeChord(fc.replace(/^([A-G][#b]?m?)(?!aj).*$/, "$1"), semis) : "";
        return (k ? "in " + k : "") + (semis ? " (" + (semis > 0 ? "+" : "") + semis + ")" : " (origineel)"); })()),
      el("button", { class: "small", onclick: () => setT(1) }, "+"),
      el("button", { class: "small" + (prefs.chordsOnly ? " on" : ""), onclick: () => { prefs.chordsOnly = !prefs.chordsOnly; savePrefs(); onChange(); } },
        prefs.chordsOnly ? "📝 Tekst tonen" : "📝 Alleen akkoorden")),
    grid);
}

// ---- lyrics lookup (only when you ask for it or add a song; the text stays in your own Firebase) ----
async function fetchJSON(url, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 8000);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) return null; return await r.json(); }
  catch (e) { return null; } finally { clearTimeout(t); }
}
async function lookupLyrics(artist, title, album, duration) {
  if (!title) return null;
  title = cleanTrack(title);
  const q = "artist_name=" + encodeURIComponent(artist || "") + "&track_name=" + encodeURIComponent(title);
  let r = await fetchJSON("https://lrclib.net/api/get?" + q + (album ? "&album_name=" + encodeURIComponent(album) : "") + (duration ? "&duration=" + Math.round(duration) : ""));
  if (r && r.plainLyrics) return { text: r.plainLyrics, source: "LRCLIB" };
  const list = await fetchJSON("https://lrclib.net/api/search?" + q);
  const withText = Array.isArray(list) ? list.filter(x => x.plainLyrics) : [];
  if (duration) withText.sort((a, b) => Math.abs((a.duration || 0) - duration) - Math.abs((b.duration || 0) - duration));
  const hit = withText[0];
  if (hit) return { text: hit.plainLyrics, source: "LRCLIB" };
  if (artist) {
    r = await fetchJSON("https://api.lyrics.ovh/v1/" + encodeURIComponent(artist) + "/" + encodeURIComponent(title));
    if (r && r.lyrics) return { text: r.lyrics.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim(), source: "lyrics.ovh" };
  }
  return null;
}
async function findLyricsFor(song, quiet) {
  const t = quiet ? null : toast("Tekst zoeken…", 8000);
  const r = await lookupLyrics(song.artist, song.title, song.album, song.durationMs ? song.durationMs / 1000 : 0);
  t && t.remove();
  if (!r) { if (!quiet) toast("Geen tekst gevonden voor ‘" + song.title + "’. Je kan hem zelf plakken via ✏️ Bewerken.", 4000); return false; }
  try { await store.saveSong(song.id, { lyrics: r.text, lyricsSource: r.source }); } catch (e) { toast("Opslaan mislukt"); return false; }
  song.lyrics = r.text; song.lyricsSource = r.source;
  toast("📝 Tekst gevonden", 2500);
  return true;
}
function lyricsCard(song) {
  if (!song.lyrics) return null;
  const text = el("div", { class: "lyrics-text" }, song.lyrics);
  const d = el("details", { class: "card lyrics", open: !!prefs.lyricsOpen },
    el("summary", { class: "label", style: "margin:0;cursor:pointer" }, "📝 Songtekst"),
    scrollBar(text), text,
    song.lyricsSource ? el("p", { class: "hint", style: "margin-top:8px" }, "Bron: " + song.lyricsSource + ". Alleen voor jezelf om mee te oefenen.") : null);
  d.addEventListener("toggle", () => { prefs.lyricsOpen = d.open; savePrefs(); if (!d.open) d.stopScroll(); });
  d.stopScroll = () => text.dispatchEvent(new Event("lyrics-stop"));
  return d;
}
// ---- meescrollen: the page scrolls by itself through the lyrics, so you can sing along without touching it ----
// Speed 1–10 (kept on this device). Your finger on the screen holds it; it stops at the end of the text, when the
// card closes or you leave the screen. The bar stays at the top while it runs (sticky), the screen stays on.
const SPEED_PX = s => 3 * s;   // pixels a second: 3 (slow ballad) … 30
function scrollBar(text) {
  let speed = Math.max(1, Math.min(10, +prefs.lyricsSpeed || 3)), on = false, raf = 0, last = 0, carry = 0, held = false;
  const play = el("button", { type: "button", class: "small primary" });
  const label = el("span", { class: "lyrics-speed" });
  const setSpeed = v => { speed = Math.max(1, Math.min(10, v)); prefs.lyricsSpeed = speed; savePrefs(); label.textContent = "Snelheid " + speed; };
  const awake = v => import("../core/metronome.js").then(m => { if (v || !/^#\/oefen/.test(location.hash)) m.keepAwake(v); }).catch(() => {});
  const hold = e => { held = e.type === "touchstart"; };
  const drawBtn = () => { play.textContent = on ? "⏸ Pauze" : "▶ Meescrollen"; play.setAttribute("aria-pressed", String(on)); };
  const stop = () => {
    if (!on) return;
    on = false; cancelAnimationFrame(raf); drawBtn(); awake(false);
    window.removeEventListener("touchstart", hold); window.removeEventListener("touchend", hold); window.removeEventListener("touchcancel", hold);
  };
  const step = t => {
    if (!on) return;
    if (!text.isConnected || !text.offsetParent) return stop();
    const dt = Math.min(100, t - (last || t)); last = t;
    const r = text.getBoundingClientRect(), atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    if (r.bottom < window.innerHeight * .6 || atBottom) return stop();     // the last lines are in view: done
    if (!held) {
      carry += SPEED_PX(speed) * dt / 1000;
      const px = Math.floor(carry);
      if (px) { window.scrollBy(0, px); carry -= px; }
    }
    raf = requestAnimationFrame(step);
  };
  const start = () => {
    on = true; last = 0; carry = 0; drawBtn(); awake(true);
    ["touchstart", "touchend", "touchcancel"].forEach(t => window.addEventListener(t, hold, { passive: true }));
    // the text starts low on the screen: bring its top up first
    const top = text.getBoundingClientRect().top;
    if (top > window.innerHeight * .35) window.scrollBy({ top: top - 70, behavior: "smooth" });
    setTimeout(() => { if (on) raf = requestAnimationFrame(step); }, top > window.innerHeight * .35 ? 500 : 0);
  };
  play.onclick = () => on ? stop() : start();
  text.addEventListener("lyrics-stop", stop);
  drawBtn(); setSpeed(speed);
  return el("div", { class: "lyrics-bar" }, play,
    el("span", { class: "lyrics-tempo" },
      el("button", { type: "button", class: "small", "aria-label": "Langzamer", onclick: () => setSpeed(speed - 1) }, "−"),
      label,
      el("button", { type: "button", class: "small", "aria-label": "Sneller", onclick: () => setSpeed(speed + 1) }, "+")));
}

// ---- songs that are free to use (public domain: traditional, or old enough) ----
const PD_SONGS = [
  { title: "Amazing Grace", maat: "3/4", artist: "John Newton (1779)", bpm: 80, notes: "3/4-maat. Publiek domein.", tab:
`[Vers 1]
A[G]mazing grace, how [C]sweet the [G]sound
That saved a wretch like [D]me
I [G]once was lost, but [C]now am [G]found
Was [Em]blind, but [D]now I [G]see
[Vers 2]
'Twas [G]grace that taught my [C]heart to [G]fear
And grace my fears re[D]lieved
How [G]precious did that [C]grace ap[G]pear
The [Em]hour I [D]first be[G]lieved
[Vers 3]
Through [G]many dangers, [C]toils and [G]snares
I have already [D]come
'Tis [G]grace hath brought me [C]safe thus [G]far
And [Em]grace will [D]lead me [G]home` },
  { title: "When the Saints Go Marching In", artist: "Traditioneel", bpm: 110, notes: "Publiek domein.", tab:
`[Refrein]
Oh when the [G]saints go marching in
Oh when the saints go marching [D]in
Oh Lord, I [G]want to [G7]be in that [C]number
When the [G]saints go [D]marching [G]in
[Vers]
Oh when the [G]sun refuse to shine
Oh when the sun refuse to [D]shine
Oh Lord, I [G]want to [G7]be in that [C]number
When the [G]sun re[D]fuse to [G]shine` },
  { title: "Scarborough Fair", maat: "3/4", artist: "Traditioneel", bpm: 90, notes: "3/4-maat. Traditionele tekst, publiek domein.", tab:
`[Vers 1]
[Am]Are you going to [G]Scarborough [Am]Fair?
[C]Parsley, [Am]sage, rose[D]mary and [Am]thyme
Re[Am]member me to [C]one who lives [G]there
[Am]She once was a [G]true love of [Am]mine
[Vers 2]
[Am]Tell her to make me a [G]cambric [Am]shirt
[C]Parsley, [Am]sage, rose[D]mary and [Am]thyme
With[Am]out no seams nor [C]needle[G]work
[Am]Then she'll be a [G]true love of [Am]mine` },
  { title: "Greensleeves", maat: "3/4", artist: "Traditioneel (16e eeuw)", bpm: 90, notes: "3/4-maat. Publiek domein.", tab:
`[Vers]
A[Am]las, my [G]love, you [F]do me [E]wrong
To [Am]cast me [G]off dis[F]courteous[E]ly
And [Am]I have [G]loved you [F]oh so [E]long
De[Am]lighting [E]in your [Am]company
[Refrein]
[C]Greensleeves was [G]all my [Am]joy
And [E]Greensleeves was my de[E7]light
[C]Greensleeves was my [G]heart of [Am]gold
And [Am]who but my [E]lady [Am]Greensleeves` },
  { title: "Danny Boy", artist: "Fred Weatherly (1913)", bpm: 70, notes: "Publiek domein.", tab:
`[Vers 1]
Oh Danny [C]boy, the pipes, the [C7]pipes are [F]calling
From glen to [C]glen, and down the [Am]mountain [G]side
The summer's [C]gone, and all the [C7]roses [F]falling
It's you, it's [C]you must [G]go and I must [C]bide
[Vers 2]
But come ye [C]back when summer's [F]in the [C]meadow
Or when the [Am]valley's hushed and [Dm]white with [G]snow
'Tis I'll be [C]here in sunshine [F]or in [C]shadow
Oh Danny [C]boy, oh [F]Danny boy, I [G]love you [C]so` },
  { title: "Swing Low, Sweet Chariot", artist: "Traditioneel (spiritual)", bpm: 80, notes: "Publiek domein.", tab:
`[Refrein]
Swing [D]low, sweet [G]chari[D]ot
Coming for to carry me [A]home
Swing [D]low, sweet [G]chari[D]ot
Coming for to [A]carry me [D]home
[Vers]
I [D]looked over Jordan, and [G]what did I [D]see
Coming for to carry me [A]home
A [D]band of angels [G]coming after [D]me
Coming for to [A]carry me [D]home` },
  { title: "Will the Circle Be Unbroken", artist: "Habershon & Gabriel (1907)", bpm: 100, notes: "Publiek domein (versie van 1907).", tab:
`[Vers]
There are [G]loved ones in the [G7]glory
Whose dear [C]forms you often [G]miss
When you close your earthly story
Will you [G]join them [D]in their [G]bliss?
[Refrein]
Will the [G]circle be un[G7]broken
By and [C]by, Lord, by and [G]by?
There's a better home a-waiting
In the [G]sky, Lord, [D]in the [G]sky` },
  { title: "Red River Valley", artist: "Traditioneel", bpm: 100, notes: "Publiek domein.", tab:
`[Vers]
From this [C]valley they say you are [G7]going
We will miss your bright eyes and sweet [C]smile
For they say you are taking the [F]sunshine
That has [C]brightened our [G7]pathway a [C]while
[Refrein]
Come and [C]sit by my side if you [G7]love me
Do not hasten to bid me a[C]dieu
But remember the Red River [F]Valley
And the [C]cowboy who [G7]loved you so [C]true` },
  { title: "Auld Lang Syne", artist: "Robert Burns (1788)", bpm: 80, notes: "Publiek domein.", tab:
`[Vers]
Should [G]auld acquaintance be for[D]got
And [G]never brought to [C]mind?
Should [G]auld acquaintance be for[D]got
And [Em]days of [C]auld [D]lang [G]syne?
[Refrein]
For [G]auld lang syne, my [D]dear
For [G]auld lang [C]syne
We'll [G]take a cup o' kindness [D]yet
For [Em]days of [C]auld [D]lang [G]syne` },
  { title: "Oh! Susanna", artist: "Stephen Foster (1848)", bpm: 120, notes: "Publiek domein.", tab:
`[Vers 1]
I [G]come from Alabama with my [D]banjo on my knee
I'm [G]going to Louisiana, my [D]true love [D7]for to [G]see
[Vers 2]
It [G]rained all night the day I left, the [D]weather it was dry
The [G]sun so hot I froze to death, Su[D]sanna, [D7]don't you [G]cry
[Refrein]
Oh, Su[C]sanna, oh [G]don't you cry for [D]me
For I [G]come from Alabama with my [D]banjo [D7]on my [G]knee` },
  { title: "Drunken Sailor", artist: "Traditioneel (shanty)", bpm: 120, notes: "Publiek domein.", tab:
`[Vers 1]
[Dm]What shall we do with a drunken sailor?
[C]What shall we do with a drunken sailor?
[Dm]What shall we do with a drunken sailor
[F]Ear-[C]ly in the [Dm]morning?
[Refrein]
[Dm]Way hay and up she rises
[C]Way hay and up she rises
[Dm]Way hay and up she rises
[F]Ear-[C]ly in the [Dm]morning
[Vers 2]
[Dm]Put him in the longboat till he's sober
[C]Put him in the longboat till he's sober
[Dm]Put him in the longboat till he's sober
[F]Ear-[C]ly in the [Dm]morning` },
  { title: "Michael, Row the Boat Ashore", artist: "Traditioneel (spiritual)", bpm: 90, notes: "Publiek domein.", tab:
`[Refrein]
[C]Michael, row the boat a[F]shore, Halle[C]lujah
Michael, row the boat a[G]shore, Halle[C]lujah
[Vers]
[C]Sister, help to trim the [F]sail, Halle[C]lujah
Sister, help to trim the [G]sail, Halle[C]lujah` },
  { title: "Clementine", maat: "3/4", artist: "Traditioneel", bpm: 100, notes: "3/4-maat. Publiek domein.", tab:
`[Vers]
In a [G]cavern, in a canyon, excavating for a [D]mine
Dwelt a [G]miner, forty-niner, and his [D]daughter [G]Clementine
[Refrein]
Oh my [G]darling, oh my darling, oh my darling Clemen[D]tine
You are [G]lost and gone forever, dreadful [D]sorry, [G]Clementine` },
  { title: "Silent Night", maat: "3/4", artist: "Franz Gruber (1818)", bpm: 70, notes: "3/4-maat. Engelse tekst van J. F. Young (1859), publiek domein.", tab:
`[Vers 1]
[C]Silent night, holy night
[G]All is calm, [C]all is bright
[F]Round yon virgin [C]mother and child
[F]Holy infant so [C]tender and mild
[G]Sleep in heavenly [C]peace
Sleep in [G]heavenly [C]peace` },
  { title: "Jingle Bells", artist: "James Lord Pierpont (1857)", bpm: 130, notes: "Publiek domein.", tab:
`[Vers]
[G]Dashing through the snow, in a [C]one-horse open sleigh
[D]O'er the fields we go, [G]laughing all the way
[G]Bells on bobtail ring, [C]making spirits bright
What [D]fun it is to ride and sing a [G]sleighing song to[D]night, oh
[Refrein]
[G]Jingle bells, jingle bells, jingle all the way
[C]Oh what fun it [G]is to ride in a [A]one-horse open [D]sleigh, hey!
[G]Jingle bells, jingle bells, jingle all the way
[C]Oh what fun it [G]is to ride in a [D]one-horse open [G]sleigh` },
  { title: "Altijd is Kortjakje ziek", artist: "Traditioneel", bpm: 100, notes: "Publiek domein.", tab:
`[Lied]
[C]Altijd is [F]Kortjakje [C]ziek
[F]Midden in de [C]week maar [G]'s zondags [C]niet
[C]'s Zondags [F]gaat zij [C]naar de [G]kerk
[C]Met haar [F]boek vol [C]zilver[G]werk
[C]Altijd is [F]Kortjakje [C]ziek
[F]Midden in de [C]week maar [G]'s zondags [C]niet` }
];
// ---- well-known songs: only the chords (chord progressions aren't copyrighted); lyrics are looked up privately ----
// [artist, title, capo, bpm, [[part, "chords / next line"], …], time signature if not 4/4]  Chords as usually played on guitar.
const SONGBOOK = [
  ["Oasis", "Wonderwall", 2, 87, [["Couplet", "Em7 G Dsus4 A7sus4"], ["Pre-refrein", "Cadd9 Dsus4 Em7 / Cadd9 Dsus4 A7sus4"], ["Refrein", "Cadd9 Em7 G Em7"]]],
  ["Oasis", "Don't Look Back in Anger", 0, 82, [["Couplet", "C G Am E / F G C Am G"], ["Refrein", "C G Am E / F G C G"]]],
  ["Bob Dylan", "Knockin' on Heaven's Door", 0, 69, [["Heel het liedje", "G D Am / G D C"]]],
  ["Bob Dylan", "Blowin' in the Wind", 0, 87, [["Couplet", "G C D G / G C D G / G C D G C D"], ["Refrein", "C D G Em / C D G"]]],
  ["The Cranberries", "Zombie", 0, 84, [["Heel het liedje", "Em C G D"]]],
  ["Ben E. King", "Stand by Me", 0, 118, [["Heel het liedje", "A F#m D E A"]]],
  ["Nirvana", "Smells Like Teen Spirit", 0, 117, [["Heel het liedje", "F5 Bb5 Ab5 Db5"]]],
  ["Green Day", "Good Riddance (Time of Your Life)", 0, 95, [["Couplet", "G Cadd9 D"], ["Refrein", "Em D C G / Em D G"]]],
  ["Eagle-Eye Cherry", "Save Tonight", 0, 120, [["Heel het liedje", "Am F C G"]]],
  ["Lynyrd Skynyrd", "Sweet Home Alabama", 0, 98, [["Heel het liedje", "D Cadd9 G"]]],
  ["Jason Mraz", "I'm Yours", 4, 150, [["Heel het liedje", "G D Em C"]]],
  ["Ed Sheeran", "Perfect", 1, 0, [["Couplet", "G Em C D"]], "12/8"],
  ["Leonard Cohen", "Hallelujah", 0, 0, [["Couplet", "C Am C Am / F G C G / C F G Am F / G E7 Am"], ["Refrein", "F Am F C G C"]], "12/8"],
  ["The Beatles", "Let It Be", 0, 72, [["Couplet", "C G Am F / C G F C"], ["Refrein", "Am G F C / C G F C"]]],
  ["The Beatles", "Hey Jude", 0, 74, [["Couplet", "F C C7 F / Bb F C7 F"]]],
  ["The Animals", "House of the Rising Sun", 0, 0, [["Heel het liedje", "Am C D F / Am C E E / Am C D F / Am E Am E"]], "6/8"],
  ["Eagles", "Hotel California", 7, 74, [["Couplet", "Bm F# A E / G D Em F#"]]],
  ["Pink Floyd", "Wish You Were Here", 0, 60, [["Intro", "Em G Em G Em A Em A G"], ["Couplet", "C D/F# Am G / D/F# C Am G"]]],
  ["R.E.M.", "Losing My Religion", 0, 125, [["Couplet", "Am Em Am Em / Dm G"], ["Brug", "F Dm G Am"]]],
  ["Radiohead", "Creep", 0, 92, [["Heel het liedje", "G B C Cm"]]],
  ["Coldplay", "Viva la Vida", 1, 138, [["Heel het liedje", "C D G Em"]]],
  ["Bill Withers", "Lean on Me", 0, 76, [["Heel het liedje", "C F C Em G / C F C G C"]]],
  ["John Denver", "Take Me Home, Country Roads", 0, 82, [["Couplet", "G Em D C G"], ["Refrein", "G D Em C / G D C G"]]],
  ["Neil Young", "Heart of Gold", 0, 85, [["Couplet", "Em C D G"]]],
  ["Neil Young", "Rockin' in the Free World", 0, 128, [["Heel het liedje", "Em D C"]]],
  ["Tracy Chapman", "Fast Car", 2, 104, [["Heel het liedje", "Cmaj7 G Em D"]]],
  ["Avicii", "Wake Me Up", 0, 124, [["Heel het liedje", "Bm G D A"]]],
  ["Adele", "Someone Like You", 0, 67, [["Couplet", "A E F#m D"]]],
  ["U2", "With or Without You", 0, 110, [["Heel het liedje", "D A Bm G"]]],
  ["Journey", "Don't Stop Believin'", 0, 119, [["Couplet", "E B C#m A / E B G#m A"]]],
  ["AC/DC", "Highway to Hell", 0, 116, [["Riff", "A D/F# G D/F# G"]]],
  ["Bryan Adams", "Summer of '69", 0, 139, [["Couplet", "D A"], ["Refrein", "Bm A D G"]]],
  ["Deep Purple", "Smoke on the Water", 0, 112, [["Riff", "G5 Bb5 C5 / G5 Bb5 Db5 C5 / G5 Bb5 C5 Bb5 G5"]]],
  ["The White Stripes", "Seven Nation Army", 0, 124, [["Riff", "E5 G5 E5 D5 C5 B5"]]],
  ["The Troggs", "Wild Thing", 0, 0, [["Heel het liedje", "A D E D"]]],
  ["Creedence Clearwater Revival", "Bad Moon Rising", 0, 0, [["Couplet", "D A G D"], ["Refrein", "G D A G D"]]],
  ["Ed Sheeran", "Shape of You", 4, 96, [["Heel het liedje", "Am Dm F G"]]],
  ["Train", "Hey, Soul Sister", 4, 0, [["Heel het liedje", "C G Am F / C G Am F G"]]],
  ["Vance Joy", "Riptide", 0, 0, [["Heel het liedje", "Am G C"]]],
  ["Bill Withers", "Ain't No Sunshine", 0, 0, [["Heel het liedje", "Am Em7 G Am"]]],
  ["B.B. King", "The Thrill Is Gone", 0, 0, [["Heel het liedje", "Bm Em Bm / G F#7 Bm"]]],
  ["Robert Johnson", "Sweet Home Chicago", 0, 0, [["Heel het liedje", "E7 A7 E7 / B7 A7 E7 B7"]]],
  ["Johnny Cash", "Ring of Fire", 0, 0, [["Couplet", "G C G / G D G"], ["Refrein", "D C G / D C G / G D G"]]],
  ["Dolly Parton", "Jolene", 4, 0, [["Heel het liedje", "Am C G Am / G Em Am"]]],
  ["Bob Marley", "No Woman, No Cry", 0, 0, [["Heel het liedje", "C G Am F / C F C G"]]],
  ["Bob Marley", "Three Little Birds", 0, 0, [["Couplet", "A E A D / A E D A"], ["Refrein", "A D A / A D A"]]]
];
// genres for the library's filter: per artist, or "artist|title" for one song of an artist
const GENRES = [["pop", "Pop"], ["rock", "Rock"], ["classic", "Classic rock"], ["folk", "Folk & singer-songwriter"], ["soul", "Soul & blues"], ["country", "Country"], ["reggae", "Reggae"]];
const GENRE_OF = {
  "Oasis": "rock", "The Cranberries": "rock", "Nirvana": "rock", "Green Day": "rock", "R.E.M.": "rock", "Radiohead": "rock", "U2": "rock", "The White Stripes": "rock",
  "Lynyrd Skynyrd": "classic", "The Animals": "classic", "Eagles": "classic", "Pink Floyd": "classic", "Journey": "classic", "AC/DC": "classic", "Bryan Adams": "classic",
  "Deep Purple": "classic", "The Troggs": "classic", "Creedence Clearwater Revival": "classic", "Neil Young|Rockin' in the Free World": "classic",
  "Eagle-Eye Cherry": "pop", "Jason Mraz": "pop", "Ed Sheeran": "pop", "The Beatles": "pop", "Coldplay": "pop", "Avicii": "pop", "Adele": "pop", "Train": "pop", "Vance Joy": "pop",
  "Bob Dylan": "folk", "Leonard Cohen": "folk", "Neil Young": "folk", "Tracy Chapman": "folk",
  "Ben E. King": "soul", "Bill Withers": "soul", "B.B. King": "soul", "Robert Johnson": "soul",
  "John Denver": "country", "Johnny Cash": "country", "Dolly Parton": "country",
  "Bob Marley": "reggae"
};
const genreOf = e => GENRE_OF[e[0] + "|" + e[1]] || GENRE_OF[e[0]] || "";
const songbookTab = e => e[4].map(([part, chords]) => "[" + part + "]\n" + chords.split(/\s+\/\s+/).map(l => l.trim().split(/\s+/).map(c => "[" + c + "]").join(" ")).join("\n")).join("\n\n");
const normKey = (a, t) => (a + "|" + cleanTrack(t)).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9|]+/g, "");
const songbookMatch = (artist, title) => SONGBOOK.find(e => normKey(e[0], e[1]) === normKey(artist || "", title || ""));
// type 300 = chords, 200 = tabs on Ultimate Guitar
const ugSearch = (artist, title, type) => "https://www.ultimate-guitar.com/search.php?search_type=title&value=" + encodeURIComponent(((artist || "") + " " + (title || "")).trim()) + (type ? "&type=" + type : "");
const songsterrSearch = (artist, title) => "https://www.songsterr.com/?pattern=" + encodeURIComponent(((artist || "") + " " + (title || "")).trim());
// Songsterr has an open search: find the exact song so the link opens the playable tab directly
async function findSongsterr(artist, title) {
  const r = await fetchJSON("https://www.songsterr.com/api/songs?size=10&pattern=" + encodeURIComponent(((artist || "") + " " + (title || "")).trim()), 6000);
  if (!Array.isArray(r)) return null;
  const want = normKey(artist || "", title || "");
  const hit = r.find(x => normKey(x.artist || (x.artist && x.artist.name) || "", x.title || "") === want)
    || r.find(x => normKey(x.artist || "", "").split("|")[0] === normKey(artist || "", "").split("|")[0] && cleanTrack(x.title || "").toLowerCase().startsWith(cleanTrack(title).toLowerCase()));
  return hit && hit.songId ? "https://www.songsterr.com/a/wa/song?id=" + hit.songId : null;
}
// the three ways to find chords/tabs for a song (opens in the browser)
// the UG buttons get class "gtr-only" (chords and guitar tabs); Songsterr has every instrument, drums too
function tabLinks(get) {
  const a = (label, url, cls) => el("a", { class: "btn small" + (cls ? " " + cls : ""), target: "_blank", rel: "noopener", href: "#", onclick: e => { e.currentTarget.href = url(get()); } }, label);
  // UG's search types: 300 = chords, 200 = (guitar) tabs, 400 = bass tabs, 800 = ukulele chords
  return [a("📖 Akkoorden (UG) ↗", g => ugSearch(g.artist, g.title, 300), "gtr-only"), a("🎼 Tab (UG) ↗", g => ugSearch(g.artist, g.title, 200), "gtr-only"),
          a("🎼 Bastab (UG) ↗", g => ugSearch(g.artist, g.title, 400), "bass-only"),
          a("📖 Ukulele-akkoorden (UG) ↗", g => ugSearch(g.artist, g.title, 800), "uke-only"),
          a("🎸 Songsterr ↗", g => g.songsterr || songsterrSearch(g.artist, g.title))];
}
const ytSearch = (artist, title, instrument) => "https://www.youtube.com/results?search_query=" +
  encodeURIComponent(((artist || "") + " " + (title || "") + ({ drums: " drum cover", bass: " bass cover", ukulele: " ukulele tutorial", cello: " cello", piano: " piano tutorial", organ: " organ", voice: " karaoke" }[instrument] || " guitar")).trim());
// "Everlong (Remastered 2011)" → "Everlong"
const cleanTrack = t => String(t || "").replace(/\s*[\(\[]\s*(\d{4}\s*)?(remaster(ed)?|mono|stereo|single version|album version)[^\)\]]*[\)\]]/ig, "")
  .replace(/\s+-\s+(\d{4}\s+)?remaster(ed)?.*$/i, "").trim();

// ---- music catalogue search (iTunes Search API: free, no account). Only what you type is sent. ----
let jsonpN = 0;
function jsonp(url, ms) {
  return new Promise((res, rej) => {
    const cb = "__itunes" + (++jsonpN), sc = document.createElement("script");
    const done = () => { clearTimeout(t); delete window[cb]; sc.remove(); };
    const t = setTimeout(() => { done(); rej(new Error("timeout")); }, ms || 8000);
    window[cb] = d => { done(); res(d); };
    sc.onerror = () => { done(); rej(new Error("laden mislukt")); };
    sc.src = url + (url.includes("?") ? "&" : "?") + "callback=" + cb;
    document.head.append(sc);
  });
}
async function itunes(path) {
  const url = "https://itunes.apple.com/" + path;
  const r = await fetchJSON(url, 6000);
  if (r && Array.isArray(r.results)) return r.results;
  try { const d = await jsonp(url); return (d && d.results) || []; } catch (e) { return []; }
}
const year = d => d ? String(d).slice(0, 4) : "";
const art = (u, size) => u ? u.replace(/\/\d+x\d+bb\./, "/" + (size || 100) + "x" + (size || 100) + "bb.") : "";
async function searchArtists(q) {
  const r = await itunes("search?media=music&entity=musicArtist&limit=8&term=" + encodeURIComponent(q));
  return r.filter(a => a.artistName).map(a => ({ label: a.artistName, sub: a.primaryGenreName || "", value: a }));
}
async function searchSongs(q, artist) {
  const term = ((artist ? artist.artistName : "") + " " + q).trim();
  let r = await itunes("search?media=music&entity=song&limit=" + (artist ? 50 : 15) + "&term=" + encodeURIComponent(term));
  if (artist) r = r.filter(x => x.artistId === artist.artistId || (x.artistName || "").toLowerCase() === artist.artistName.toLowerCase());
  const seen = new Set();
  return r.filter(x => x.trackName).filter(x => { const k = (x.artistName + "|" + cleanTrack(x.trackName)).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 12).map(x => ({ label: cleanTrack(x.trackName), sub: (artist ? "" : x.artistName + " · ") + (x.collectionName || "") + (x.releaseDate ? " · " + year(x.releaseDate) : ""), img: x.artworkUrl60, value: x }));
}
async function artistAlbums(artist) {
  const r = await itunes("lookup?entity=album&limit=200&id=" + artist.artistId);
  const seen = new Set();
  return r.filter(x => x.wrapperType === "collection" && x.collectionName)
    .filter(x => { const k = x.collectionName.toLowerCase().replace(/\s*\(.*\)$/, ""); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => String(a.releaseDate).localeCompare(String(b.releaseDate)));
}
async function albumTracks(album) {
  const r = await itunes("lookup?entity=song&id=" + album.collectionId);
  return r.filter(x => x.wrapperType === "track").sort((a, b) => (a.discNumber - b.discNumber) || (a.trackNumber - b.trackNumber));
}
// dropdown with suggestions under an input
function suggestBox(input, fetchItems, onPick) {
  const box = el("div", { class: "suggest" });
  // attach next to the input once it is on the page (the form is built before it is shown)
  const attach = () => { if (!box.isConnected && input.parentNode) input.after(box); };
  let timer = null, seq = 0, off = false;
  const render = items => {
    attach();
    box.textContent = "";
    if (!items.length) { box.append(el("div", { class: "sg-hint" }, "Niets gevonden. Typ gewoon verder, je kan ook alles zelf invullen.")); return; }
    items.forEach(it => box.append(el("button", { type: "button", class: "sg-item", onmousedown: e => e.preventDefault(),
      onclick: e => { e.preventDefault(); box.textContent = ""; off = true; onPick(it); setTimeout(() => { off = false; }, 400); } },
      it.img ? el("img", { src: it.img, alt: "" }) : el("span", { class: "sg-noimg" }, "♪"),
      el("span", null, el("b", null, it.label), it.sub ? el("small", null, it.sub) : null))));
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (off || q.length < 2) { box.textContent = ""; return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      attach();
      box.textContent = ""; box.append(el("div", { class: "sg-hint" }, "Zoeken…"));
      const items = await fetchItems(q).catch(() => []);
      if (my === seq && document.activeElement === input) render(items); else if (my === seq) box.textContent = "";
    }, 300);
  });
  input.addEventListener("blur", () => setTimeout(() => { box.textContent = ""; }, 250));
  return { render, clear: () => { box.textContent = ""; } };
}

// library: well-known songs (chords) + public-domain songs (chords + lyrics)
// ---- song facts: tempo (Deezer), capo / tuning / key / time signature from the tab, key from the chords ----
// Deezer's open API knows the tempo of many tracks (it has no CORS headers, so JSONP).
async function deezerBpm(artist, title) {
  try {
    const q = 'artist:"' + (artist || "") + '" track:"' + cleanTrack(title) + '"';
    const r = await jsonp("https://api.deezer.com/search?output=jsonp&limit=5&q=" + encodeURIComponent(q), 7000);
    const hit = r && r.data && r.data.find(x => normKey(x.artist && x.artist.name || "", x.title || "") === normKey(artist || "", title || "")) || (r && r.data && r.data[0]);
    if (!hit) return null;
    const t = await jsonp("https://api.deezer.com/track/" + hit.id + "?output=jsonp", 7000);
    const bpm = t && +t.bpm;
    return bpm > 30 && bpm < 260 ? Math.round(bpm) : null;
  } catch (e) { return null; }
}
// "Capo: 2nd fret", "Tuning: Drop D", "Key: Em", "6/8" in the header of a pasted tab (as on Ultimate Guitar)
function tabFacts(text) {
  const head = String(text || "").split("\n").slice(0, 40).join("\n"), out = {};
  let m = head.match(/^\s*capo\s*[:\-]?\s*(?:on\s+)?(\d{1,2})/im) || head.match(/\bcapo\s+(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (m) out.capo = +m[1]; else if (/^\s*(no capo|capo\s*[:\-]?\s*(none|no|geen))/im.test(head)) out.capo = 0;
  m = head.match(/^\s*(?:tuning|stemming)\s*[:\-]\s*(.+)$/im);
  if (m) out.tuning = /^\s*(e a d g b e|standard|standaard)\b/i.test(m[1]) ? "Standaard" : m[1].trim().slice(0, 30);
  m = head.match(/^\s*(?:key|toonsoort)\s*[:\-]\s*([A-G][#b]?m?)(?!aj)/im);
  if (m) out.key = m[1];
  m = head.match(/\b(3\/4|6\/8|12\/8|9\/8|5\/4|7\/8|2\/4)\b/);
  if (m) out.maat = m[1];
  return out;
}
// all chords in a tab: [inline] ChordPro chords and plain chord lines ("G   D   Em   C")
function tabChords(text) {
  const out = [];
  String(text || "").split("\n").forEach(line => {
    line.replace(/\[([^\]]+)\]/g, (x, c) => { if (isChordName(c)) out.push(c.trim()); });
    const toks = line.replace(/\[[^\]]*\]/g, " ").trim().split(/\s+/).filter(t => t && !/^(\||x\d+|\(x\d+\)|-+|\/|\d+x)$/i.test(t));
    if (toks.length && toks.every(isChordName)) out.push(...toks);
  });
  return out;
}
// most likely key for a list of chords: count chords that belong to each of the 24 keys (right quality),
// with a bonus when the song starts or ends on that key's tonic chord
function guessKey(chords) {
  const cs = chords.map(c => { const m = c.match(/^([A-G][#b]?)(.*?)(?:\/.*)?$/); return m && { pc: pcOf(m[1]), min: /^m(?!aj)/.test(m[2]), dim: /dim|°|m7b5/.test(m[2]), pow: m[2] === "5" }; }).filter(Boolean);
  if (cs.length < 2) return null;
  const MAJ = { 0: "M", 2: "m", 4: "m", 5: "M", 7: "M", 9: "m", 11: "d" }, MIN = { 0: "m", 2: "d", 3: "M", 5: "m", 7: "*", 8: "M", 10: "M" };
  let best = null;
  for (let k = 0; k < 12; k++) for (const minor of [false, true]) {
    const tbl = minor ? MIN : MAJ;
    let sc = 0;
    cs.forEach(c => {
      const want = tbl[mod12(c.pc - k)], q = c.dim ? "d" : c.min ? "m" : "M";
      if (want && (want === q || want === "*" || (c.pow && want !== "d"))) sc += 1;     // power chords (E5) fit major and minor
      else if (!minor && mod12(c.pc - k) === 10 && q === "M") sc += .5;      // bVII, common in rock
    });
    const tonic = c => c && c.pc === k && (c.pow || (minor ? c.min : !c.min && !c.dim));
    if (tonic(cs[0])) sc += 2;
    if (tonic(cs[cs.length - 1])) sc += 1.5;
    sc += cs.filter(tonic).length * .3;
    if (!best || sc > best.sc) best = { sc, k, minor };
  }
  const flat = best.minor ? [2, 7, 0, 5, 10, 3].includes(best.k) : [5, 10, 3, 8, 1, 6].includes(best.k);
  return (flat ? NOTES_F : NOTES_S)[best.k] + (best.minor ? "m" : "");
}
// "Em" with capo 2 sounds as "F#m"
const soundingKey = (key, capo) => {
  if (!key || !capo) return key;
  const m = key.match(/^([A-G][#b]?)(m?)$/); if (!m) return key;
  const pc = mod12(pcOf(m[1]) + capo), minor = !!m[2];
  return (([5, 10, 3, 8, 1, 6].includes(pc) && !minor) || ([2, 7, 0, 5, 10, 3].includes(pc) && minor) ? NOTES_F : NOTES_S)[pc] + m[2];
};
const keyLabel = (key, capo) => key ? "Toonsoort " + key + (capo ? " (klinkt als " + soundingKey(key, capo) + ")" : "") : null;
async function addSongbook(e) {
  const id = slug(e[0] + "-" + e[1]).slice(0, 40) + "-" + rid().slice(0, 4);
  const data = { kind: "liedje", artist: e[0], title: e[1], capo: e[2], bpm: e[3] || null, maat: e[5] || "4/4", tuning: "Standaard", tab: songbookTab(e),
    key: guessKey(tabChords(songbookTab(e))) || "",
    notes: "Akkoorden zoals ze meestal gespeeld worden. Klopt iets niet met het origineel? Pas het aan via ✏️.",
    ug: ugSearch(e[0], e[1]), video: "", files: [], created: Date.now(), updated: Date.now(), sections: {} };
  await store.saveSong(id, data);
  openSongs.add(id); await reload();
  const saved = songs.find(x => x.id === id);
  if (saved && !saved.bpm) { const b = await deezerBpm(e[0], e[1]); if (b && meterOf(data.maat).groups.length === 0) { await store.saveSong(id, { bpm: b }); saved.bpm = b; } }
  if (saved && await findLyricsFor(saved, true)) route(); else route();
}
function pdLibrary(tabName) {
  const have = new Set(songs.map(s => s.title));
  const list = el("div");
  PD_SONGS.forEach(p => {
    const chords = sheetChords(p.tab, 0);
    list.append(el("div", { class: "pdrow" },
      el("div", { class: "grow", "data-notr": "" }, el("div", { style: "font-weight:700" }, p.title),
        el("div", { class: "hint", style: "margin:0" }, p.artist + " · " + chords.join(" "))),
      have.has(p.title) ? el("span", { class: "chip ok" }, "✓ toegevoegd")
        : el("button", { class: "small primary", onclick: async e => {
            e.target.disabled = true;
            const id = slug(p.title).slice(0, 40) + "-" + rid().slice(0, 4);
            const data = { kind: "liedje", artist: p.artist, title: p.title, bpm: p.bpm, tuning: "Standaard", capo: 0,
              notes: p.notes, tab: p.tab, pd: true, maat: p.maat || "4/4", files: [], ug: "", video: "", created: Date.now(), updated: Date.now(), sections: {} };
            try { await store.saveSong(id, data); openSongs.add(id); ov.remove(); await reload(); toast("‘" + p.title + "’ toegevoegd"); }
            catch (err) { e.target.disabled = false; toast("Opslaan mislukt: " + (err.code || err.message)); }
          } }, "+ Toevoegen")));
  });
  const haveKey = new Set(songs.map(x => normKey(x.artist || "", x.title || "")));
  // well-known songs: search (title, artist) and a genre filter; the list keeps its order (the best known first)
  const known = el("div"), knownRows = el("div");
  const search = el("input", { type: "search", class: "lib-search", placeholder: "Zoek een titel of artiest", "aria-label": "Zoeken" });
  const genreBar = el("div", { class: "genres", role: "group", "aria-label": "Genre" });
  let genre = "";
  const drawGenres = () => {
    genreBar.textContent = "";
    [["", "Alle genres"]].concat(GENRES).forEach(([k, t]) => {
      const n = k ? SONGBOOK.filter(e => genreOf(e) === k).length : SONGBOOK.length;
      if (n) genreBar.append(el("button", { type: "button", class: "small" + (genre === k ? " on" : ""), "aria-pressed": genre === k ? "true" : "false",
        onclick: () => { genre = k; drawGenres(); drawKnown(); } }, t + " · " + n));
    });
  };
  const words = q => q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).filter(Boolean);
  const matches = (text, q) => { const t = words(text).join(" "); return words(q).every(w => t.includes(w)); };
  const drawKnown = () => {
    knownRows.textContent = "";
    const q = search.value.trim();
    const hits = SONGBOOK.filter(e => (!genre || genreOf(e) === genre) && (!q || matches(e[0] + " " + e[1], q)));
    hits.forEach(e => {
      const chords = [...new Set(e[4].flatMap(p => p[1].split(/\s+/).filter(c => c && c !== "/")))];
      const g = GENRES.find(x => x[0] === genreOf(e));
      knownRows.append(el("div", { class: "pdrow" },
        el("div", { class: "grow" }, el("div", { style: "font-weight:700", "data-notr": "" }, e[1]),
          el("div", { class: "hint", style: "margin:0" }, el("span", { "data-notr": "" }, e[0] + " · " + chords.join(" ") + (e[2] ? " · capo " + e[2] : "")),
            g && !genre ? " · " : null, g && !genre ? el("span", null, g[1]) : null)),
        haveKey.has(normKey(e[0], e[1])) ? el("span", { class: "chip ok" }, "✓ toegevoegd")
          : el("button", { class: "small primary", onclick: async ev => {
              ev.target.disabled = true; ev.target.textContent = "…";
              try { await addSongbook(e); ov.remove(); toast("‘" + e[1] + "’ toegevoegd. Tekst wordt opgezocht…", 2500); }
              catch (err) { ev.target.disabled = false; ev.target.textContent = "+ Toevoegen"; toast("Opslaan mislukt: " + (err.code || err.message)); }
            } }, "+ Toevoegen")));
    });
    // nothing here: every song can still be added by searching (iTunes), with the artist already filled in
    if (!hits.length) knownRows.append(el("p", { class: "empty" }, q ? "Niet in deze lijst." : "Nog geen nummers in dit genre."));
    if (q) knownRows.append(el("div", { class: "row" }, el("button", { class: "small", onclick: () => { ov.remove(); import("../screens/forms.js").then(m => m.songForm(null, { artist: q })); } }, "🔎 Zoek ‘" + q + "’ bij alle nummers")));
  };
  search.oninput = drawKnown;
  drawGenres(); drawKnown();
  known.append(search, genreBar, knownRows);
  const tabK = el("button", { type: "button" }, "💡 Bekende nummers"), tabP = el("button", { type: "button" }, "📜 Zonder copyright");
  const hintK = el("p", { class: "hint", style: "margin-top:0" }, "Met de akkoorden erin. De songtekst zoekt de pagina zelf op en bewaart hem privé in je eigen Firebase. " +
    "Staat jouw nummer er niet bij? Gebruik + Toevoegen: typ de artiest en het nummer, de rest wordt opgezocht.");
  const hintP = el("p", { class: "hint", style: "margin-top:0" }, "Traditionele en oude liedjes (publiek domein): met akkoorden én tekst. Met − / + zet je ze in een andere toonsoort.");
  const show = k => { tabK.classList.toggle("on", k === "k"); tabP.classList.toggle("on", k === "p");
    [known, hintK].forEach(x => x.style.display = k === "k" ? "" : "none"); [list, hintP].forEach(x => x.style.display = k === "p" ? "" : "none"); };
  tabK.onclick = () => show("k"); tabP.onclick = () => show("p");
  const ov = overlay("Liedjes kiezen", el("div", { class: "seg" }, tabK, tabP), hintK, hintP, known, list,
    el("div", { class: "row" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
  show(tabName === "pd" ? "p" : "k");
}

export { CHORD_RE, GENRES, PD_SONGS, SONGBOOK, addSongbook, albumTracks, art, artistAlbums, cleanTrack, deezerBpm, fetchJSON, findLyricsFor, findSongsterr, firstChordOf, genreOf, guessKey, hasInlineChords, isChordName, itunes, jsonp, jsonpN, keyIsFlat, keyLabel, lookupLyrics, lyricsCard, normKey, pdLibrary, renderSheet, searchArtists, searchSongs, setSheetKey, shapeForName, sheetChords, sheetFlat, sheetText, sheetTools, songSemis, songbookMatch, songbookTab, songsterrSearch, soundingKey, suggestBox, tabChords, tabFacts, tabLinks, transposeChord, ugSearch, year, ytSearch };
