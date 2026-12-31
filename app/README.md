# Practime (practime.app)

The practice app: any instrument, with teachers and students. Started as Ben's guitar app on drumhof.com/gitaar;
open to everyone: try it without an account, or sign in (Google or an e-mail link) for your own app on every device.
Teachers are made by the owner with a teacher link; practime.app/leraren/ explains it to them.

- Sign in with Google or an e-mail link (Firebase project practice-app-503d7).
- **+ Toevoegen**: a song (🎵) or an exercise (📝, "Leraar / bron" instead of artist): tuning, capo, bpm,
  Ultimate Guitar link, YouTube link, the tab pasted in, and/or PDFs and photos (a teacher's sheet; photos are shrunk to 1800 px JPEG).
  Only a PDF/photo and no tab text = one part "Heel de oefening".
- Headings in the tab (`[Intro]`, `[Riff 1]`, `[Chorus]`…) split it into parts. Missing one? Type a line like `[Riff 2]` above it.
  Same heading twice → "Chorus (2)"; an empty repeated heading shows the first one's text.
- **📌 Vastzetten** on a part puts it at the top under "Nu oefenen". Tapping it (or **▶ Oefen**) opens the
  practice screen `#/oefen/<id>/<part>`: tab (A−/A+ size), PDF pages (🔍 Groter), tempo ladder (metronome + ticks),
  video from the part's start time, **✓ Kan ik**, ← / → to the other pinned parts. Phone/browser back returns to the
  list at the same scroll position; long-press / ctrl-click opens a part in a new tab. The screen stays on (wake lock).
- **Cello** (instrument `cello`, since 2026-12-06; `cello/data.js`: strings, fingering, spelling for the staff;
  `cello/sound.js`: a bowed cello, real recordings: the University of Iowa Musical Instrument Samples, free for any use,
  `cello/samples/LICENSE-Iowa-MIS.txt`; 15 notes C2–C5 cut, tuned to A = 440 and made loopable by `tools/cello-samples.py`,
  the notes in between a semitone up or down, a synth until they have loaded). 🎼 Toonladder (cello) (`modules/cello-scale.js`, `kind` "celloladder"): a scale in
  bass clef with the key signature, the finger above each note and the string below, first position (1st finger back
  / 4th finger forward where needed) and 4th position on the A string, 1 or 2 octaves (2 where it fits below G4).
  🎻 Strijken (`modules/bowing.js`, `kind` "strijken"): open strings, whole notes → eighths, string crossings, 2 or 4
  notes per bow, with ⊓/V marks. 🎯 Zuiver spelen: the voice module "toonraken" shared with cello (a fingerboard range,
  the bowed sound, the string and finger after each note; another octave doesn't count). Ear training and the tuner
  (C G D A, Bach's C G D G scordatura) too; songs: notes per part + the sheet music as PDF/photo, no tab sites.
- **Ukulele** (instrument `ukulele`, since 2026-12-05): tunings in `guitar/theory.js` (`uke` G C E A, `ukelowg`,
  `uked`, `ukebari`; `uke: true`). Standard is re-entrant (the G is higher than the C): scale positions use the C, E
  and A strings (`scaleNotes`), the whole neck shows all four. Shared: scale, notes on the neck, ear training, the tuner.
  Own module ♯ Akkoorden (ukulele) (`modules/uke-chords.js`, `kind` "ukeakkoorden"): "wisselen" (chords you pick) or
  "schema" (the guitar's progressions in a key); the shapes every chart has for G C E A / low G (`STD`), otherwise
  found (`findShape`: all chord tones, at most 4 frets apart, low on the neck). Chord diagrams (`guitar/neck.js`) and
  `strum` take any number of strings. Songs: UG ukulele chords search (type 800), YouTube "ukulele tutorial".
- **Streak & "Goed geoefend!"** (`core/streak.js`, `screens/celebrate.js`): practising marks the day by itself (a
  tempo ticked, a clean run, "Kan ik", 1-minute changes, a check-up, a routine done; `setSec` in `core/state.js`), or
  you tap today in the week. Up to 2 days off in a row keep the streak (rest days, blue with a moon); the number is the
  days practised in the chain; after 2 rest days the card says to practise today. The first practice of the day shows
  the moment: a ring draws, the streak rolls up like an odometer, pop, confetti, a chime, today's dot fills in; in the
  middle of practising it waits until you're back on the list. Reduced motion: the end state at once.
- **Goals** (`screens/goals.js`, 🎯 Doel stellen behind +, `meta.goals`): something to reach by a date ("150 bpm in 4/4
  in 3 months") with a plan: which exercise on which weekdays, for how many minutes. With a target tempo the tempo ladder
  of every exercise that counts for it becomes the milestones (start → target, one about every two weeks, each due at
  its own date), so the card shows time and tempo bars, "on schedule ✓ next step 130 bpm around 12 Jan" or "a bit
  behind", this week's planned days and today's exercises (▶ opens it, ✓ ticks it; practising it ticks it by itself
  via `setSec`). ✨ Stel oefeningen voor = ready-made exercises per instrument (e.g. drums: single strokes Mon/Wed/Fri,
  doubles Tue/Thu, paradiddle Sat), made from the module's form defaults; they become your own items on saving.
  Reached = every tempo exercise has the target ticked (confetti, ✓ Afronden / Hoger mikken); time's up = + 1 maand or
  Afronden. Finished goals fold away under "Afgeronde doelen".
- **Practising well** (docs/practice-research.md): *3 keer foutloos* on every bpm step (✓ / ✗, a mistake starts over;
  three in a row ticks the tempo; `sections.<part>.clean`); *Even checken*: a part marked "Kan ik" gets `checkNext`
  (1 week, then 2 weeks, 1, 2, 4 months while it's still good; `core/state.js`), at most 2 due ones under "Nu oefenen",
  "Nee" = back to practising; *Opnames* (`screens/record.js`, `core/recordings.js`): record yourself on the practice
  screen, takes in IndexedDB on this device (the last 5 per part, with the metronome tempo); ↕ *Strumpatroon*
  (`modules/strum.js`, guitar + ukulele): D/U/×/· per eighth or sixteenth, one chord per bar, ▶ strums it. Also 3/4
  and 6/8 (the tempo counts its two big beats), and "Eigen patroon" (`own` + `meter`: tap the slots).
- **Tuner** (`screens/tuner.js`, `#/stemmen`, the tuning fork in the header for guitar and bass players): guitar or
  bass, popular tunings (standard, drop D/C/B/A, double drop D, DADGAD, open G/D/Dm/E/A/C, 7-string; bass 4/5/6-string,
  drop D/C) or your own (each string ± a half step), and "Toonhoogte" (the whole tuning ½–2 steps down or ½ up).
  The microphone (`guitar/mic.js`, here down to 30 Hz) → the nearest string (or the one you tapped, which also plays
  it); the needle shows cents, green within ±5, ✓ on a string after half a second in tune. Choices: `prefs.tuner`.
- **Bass** (instrument `bass`, since 2026-12-04): the guitar's scale (`toonladder`) and notes-on-the-neck (`noten`)
  modules are shared with bass (`instruments: ["guitar", "bass"]`, `byInstrument`: the form gets the instrument and
  offers its tunings; switching guitar ↔ bass reopens the form). Bass tunings in `guitar/theory.js` (`bas`, `bas5`,
  `basdropd`, `bass: true`); `tuningOf(item)` gives an item that says its instrument a tuning of that instrument. The
  fretboard (`guitar/neck.js`) draws as many strings as the tuning has. Ear training (`gehoor`) has a bass sound.
  Bass only: 🎶 Baslijn (`modules/bassline.js`, `kind` "baslijn"): a key, a chord progression (pop, rock, '50s, minor,
  12-bar blues, ii–V–I) and a pattern (root, rock eighths, root–fifth, 1-5-8, arpeggio, approach note), written as tab
  with the chord above each bar and shown on the neck; ▶ plays it with a click and (switch) the chords softly under it.
  Scales also have arpeggio types (major, minor, 7, m7, maj7), for every instrument.
- **Toonladders & akkoorden** (generated, nothing to paste; stored as items with `kind` "toonladder" / "akkoorden", one part `main`):
  - 🎼 Toonladder: root + scale (majeur, mineur, pentatonisch mineur/majeur, blues, harmonisch mineur, dorisch, mixolydisch, frygisch (Kurd), Hijaz)
    + position. Position n = start on scale degree n on the low E string, 2 notes per string for 5-note scales (the 5 boxes;
    blues adds the b5 inside the box), 3 per string for 7-note scales; also "1 octaaf" and "Hele hals" (frets 0–15).
    Fretboard diagram (notes / intervals / no names), tab up and down, ▶ tempo plays it in eighths and lights up each note.
  - ♯ Akkoorden, two modes (`mode`):
    - "posities": one chord all over the neck. `family` "caged" = the 5 open shapes (C/A/G/E/D) moved to the root
      (maj, min, 7, m7, maj7); "gbe"/"dgb"/"adg" = triads on 3 strings, every inversion with a span ≤ 3 frets
      (maj, min, dim, aug, sus2, sus4). Sorted low → high; ▶ walks up and back down, the shape lights up on a
      whole-neck chord-tone map that scrolls along. Fields {mode, root, qual, family, beats}.
    - "wisselen" (default for older items): pick chords from the built-in list (open, 7, maj7/m7, sus/add, barré, power) or a custom
    `naam=x32010`; chord diagrams; ▶ tempo = click + strum, changes every 1/2/4/8 beats; "1 minuut wisselen" counter
    with record (`sections.main.best`, `runs`).
  - Fields: {kind, title, root, type, pos} or {kind, title, chords: ["G","C","Hendrix=x76780"], beats}.
  - ♯ Akkoorden · "schema" (progression): `prog` in roman numerals (I–VII, lowercase = minor, b/# before,
    7 / maj7 / m7 / ° / sus after; 32 presets in `PROGS`, grouped by style; ø / m7b5 = half-diminished), `root` = key, `style` "open" (from the chord list, else barré) /
    "barre" (E- or A-shape) / "drieklank" (G-B-e triads, each one closest to the previous). Roman numeral above each chord.
  - 🎯 Noten op de hals (`kind` "noten"): "zoeken" = tap every <note> on an empty neck (frets 0–5/12/15), wrong taps show
    and play the note you hit, record per note in `sections.main.best`, time ladder (60/40/25 s) ticks itself;
    "flits" = `prompt` "naam" / "beide" (name + sound) / "geluid" (ear training: sound only, name revealed after);
    🎤 = the phone listens (getUserMedia, YIN pitch detection every 45 ms, same note 3 frames in a row, own sounds
    ignored for ~1.4 s): right = green and straight to the next, score + average time; without the mic: every t seconds a note (naturals or all 12, optionally with the string), answer shown + played at ¾ t.
- **Chord sheets**: a tab text with inline chords (`A[G]mazing [C]grace`, ChordPro style) is shown as chords above
  the lyrics, with − / + to transpose (`transpose` on the song, spelled like the new key), "Alleen akkoorden",
  and the song's chords as tappable diagrams. A line that is only a chord (`[G]`) is not a heading.
- **📚 Liedjes zonder copyright**: 16 public-domain songs (traditional, or old enough) with chords + lyrics in
  `PD_SONGS`; one tap adds one as a normal song (`pd: true`).
- **Adding a song = search**: the artist field suggests artists as you type (iTunes Search API, no account; fetch, JSONP
  as fallback), the title field suggests that artist's songs, or 📀 Albums → album → track. Picking a track fills title,
  album, year, cover (`album`, `year`, `artwork`, `durationMs`), the lyrics (LRCLIB with album + duration), an Ultimate
  Guitar search link, and the chords when the song is in `SONGBOOK`. Everything can still be typed/pasted by hand.
- **Song facts** (only empty fields are filled): tempo from Deezer's open API (JSONP; not for 6/8-type songs, where
  the metronome counts eighths) or 👆 tap tempo; capo / tuning / key / time signature from a pasted tab's header
  ("Capo: 2nd fret", "Tuning: Drop D", "Key: Em", "6/8"); otherwise the key is guessed from the chords
  (`guessKey`: diatonic chords of each of the 24 keys + tonic at start/end; power chords fit major and minor).
  `key` is shown as "Toonsoort Em (klinkt als F#m)" with a capo.
- **Tabs**: picking a track also looks the song up on Songsterr (open search API `songsterr.com/api/songs?pattern=`)
  and stores the direct link (`songsterr`). Buttons "Akkoorden (UG)" / "Tab (UG)" (search with type 300 / 200) /
  "Songsterr" in the form and on the song; "📋 Plak tab uit klembord" pastes a copied tab. Tab content itself is never
  fetched (no open API, copyrighted).
- **💡 Liedjes kiezen**: "Bekende nummers" = `SONGBOOK` (46 well-known songs, with a search field and genre chips: pop, rock,
  classic rock, folk, soul & blues, country, reggae; `GENRE_OF` per artist; not found → 🔎 opens + Toevoegen with the artist filled in; chords/capo/bpm only, no lyrics in the
  code; lyrics are looked up after adding) and "Zonder copyright" = `PD_SONGS`.
- **Lyrics**: `lyrics` + `lyricsSource` on a song. A new song without lyrics looks them up after saving (LRCLIB
  `api/get` → `api/search`, then lyrics.ovh), also "🔎 Tekst opzoeken" in the form and "🔎 Tekst zoeken" on a song.
  Only artist + title are sent; the text is stored in the private Firebase. Shown as a collapsible "📝 Songtekst" card.
- Sound: the guitar is a real steel-string acoustic (`guitar/sound.js` `pluck(t, midi, vol, dur, "guitar")`): a Martin
  HD-28 sampled by Jeff Learman for the Discord SFZ GM Bank, CC0 (`guitar/samples/LICENSE-Martin-HD28.txt`); 15 notes
  E2–B5, tuned to A = 440 and rung out to silence by `tools/guitar-samples.py`, the notes in between a semitone up or
  down; a guitar exercise or the guitar tuner starts loading them when it opens. Bass and ukulele are recorded too
  (`pluck(..., "bass" / "ukulele")`, `core/sampler.js`, made by `tools/samples.py`, all CC0): a fingered electric
  bass from Karoryfer's Black And Blue Basses, every 3rd note B0–D4 (`guitar/samples/LICENSE-BlackAndBlueBasses.txt`), the electric guitar of the riffs and the dead notes from his Emilyguitar and
  Swagbass (`guitar/samples/LICENSE-Emilyguitar-Swagbass.txt`; the amplifier is `core/amp.js`),
  and a FreePats tenor ukulele, C4–C6 (`LICENSE-FreePats-Ukulele.txt`); `strum()` tells them apart by the open
  strings (`strumIns`), `loadStrings(ins)` loads them. The chimes (and every string until its notes have loaded) use
  Karplus-Strong plucked strings (noise burst through a one-period delay line,
  generated per note and cached, pitch corrected with playbackRate to < 1 cent). All through a compressor. Tap any
  chord diagram to hear it strummed, tap a note on a fretboard to hear that note; ▶ uses the same sound.
- **Opening screen**: the logo (`img/logo-round.webp`, cut from `icon-source.png` by
  `tools/logo-arm.py`; the metronome's arm is its own layer, `logo-arm.svg`, and swings at 80 bpm) with "Laden…" under it, in `index.html` and
  `loadingScreen()` (`screens/account.js`). Before it Android shows its own opening screen with the icon it stored when the
  app was installed: an old icon there only goes away for certain by removing and reinstalling the app.
- **Christmas theme** (temporary: 1 December 2026 up to and including 6 January 2027, `core/xmas.js`; the dates are also in
  `index.html`, for the first paint): on by itself, off by itself, with a switch in ⚙︎ → Weergave (`pa-xmas`, this device).
  Berry red with snow and baubles, light and dark (`xmas.css`, on `<html data-xmas>`; the falling snow, clouds, twinkles, the moon in the dark and Santa, who
  flies by every few minutes, are `snow.js`; `__santa()` in the console calls him), a red-and-white logo in the snow
  (`img/logo-round-xmas.webp`, `tools/logo-xmas.py`), and the celebration rings "jingle
  all the way" (`core/jingle.js`) on two glockenspiel recordings (VCSL, CC0, `core/samples/LICENSE-VCSL.txt`).
- **Visual metronome**: whenever a metronome / play-along runs (`metro.visual` {t0, bpm, bar, groups, maat}), a bar at
  the bottom shows a wooden metronome whose pendulum is at the end of its swing on every click (angle = 26°·cos(π·beats),
  from the audio clock minus output latency; the weight sits higher for slow tempos), one dot per beat of the bar
  (orange = beat 1, amber = start of a group of three), the bpm and ■ Stop. Note games don't show it.
- **Time signature** (`maat` on a song, override per part in ⚙︎): 4/4, 3/4, 2/4, 6/8, 12/8, 9/8, 5/4, 7/8. The metronome
  counts that many clicks per bar (x/8: the eighths), high click on 1, middle click on each group of three in 6/8 / 9/8 / 12/8.
- ⚙︎ Instellen per part: tempos, video start, PDF pages for this part (`2-3`), a note.
- pdf.js 3.11.174 is self-hosted in `lib/` (loaded only when a PDF is shown).
- Installable as its own app "Gitaar" (`manifest.webmanifest`, scope `/gitaar/`, icons in `img/`): 📲 App button on
  Chrome/Android (browser prompt) and iPhone (steps for Safari → Zet op beginscherm). `sw.js` = network first, cached copy
  offline; Firestore uses persistentLocalCache so songs and PDFs opened before also work without internet.
- `?demo`: try it without signing in; everything stays in that browser.
- **Pilot numbers** (`#/pilot`, owner only, ⚙︎ → Delen → 📊 Pilotcijfers; `screens/pilot.js`, `core/pilot-stats.js`):
  per teacher, how many linked students practised or opened the app this week, and for week 1–6 after joining how
  many of those who got that far practised that week. Week 3 is the number to watch. The student's app writes
  `pilotWeeks/<sid>` {teacher, joined, opened, practised} (Mondays only, no names or content); deleted with the entry.
- **Without an account** (`core/local.js`): "Probeer zonder account" on the start screen (and on the no-access screen)
  sets `pa-local` and runs the real app on the demo store, everything in this browser. A note on the list and the
  account sheet ask to sign in (Safari erases a site's storage after about 7 days unused). After signing in with
  access, the app offers to move songs, files, practice days, routines, goals and instruments into the account,
  then clears the browser copy. An iPhone home-screen app has its own storage, so the install steps say to sign in first.

## Name
Placeholder name "🎵 Perfecting Practice" (short name under the home-screen icon: "Practice"). It is set in one place, `core/brand.js`, plus
`index.html` and `manifest.webmanifest`. Storage keys, Firestore folders (`gitaar/<uid>`) and invite links keep
"gitaar", so nothing existing breaks. Icon: a metronome in front of a guitar, piano, cello and drumstick (`img/icon-source.png`, 960 px, the PNGs are made from it; the maskable one with more margin so it stays inside the safe circle; `favicon-32.png` is the metronome alone). Link preview: `img/og-image.jpg` (1200 × 630, the og: tags in `index.html`).

## Files
- `index.html`: the page shell and the safety-net script (shows "Laden lukt niet" + repair if nothing loads in 12 s).
- `app.css`: all styles.
- `main.js`: sign-in and start-up (the entry point). `router.js`: `#/` = list, `#/oefen/<id>/<part>` = practice screen, `#/bibliotheek(/<id>)` = the exercise library.
- `core/`: not guitar-specific. `dom.js` (el/put/toast, dates, prefs), `store.js` (Firebase + demo store, sharing,
  files in chunks), `state.js` (loaded songs + meta, section progress, tempos), `metronome.js` (metronome, visual
  metronome, wake lock), `media.js` (pdf.js, video, PDF/photo blocks), `install.js` (install as app).
- `guitar/`: shared guitar parts. `theory.js` (note names, scales, tunings: `TUNINGS`, `tuningOf`), `chords.js`
  (chord list, CAGED/triads, progressions), `neck.js` (fretboard SVG, chord diagrams), `sound.js` (recorded and Karplus-Strong
  pluck, strum, click, step sequencer), `mic.js` (YIN pitch detection), `tab.js` (tab → parts), `sheets.js` (chord
  sheets, transposing, lyrics, song search, songbook).
- `modules/`: one file per kind of practice item: `scale.js` (toonladder), `chords.js` (akkoorden),
  `note-finder.js` (noten), `groove.js` (groove, drums). `index.js` lists them (`MODULES`) and does the shared parts: list row, form overlay,
  save/delete. The interface is described at the top of `index.js`. Adding a module = a new file + one line in
  `MODULES`; nothing else in the app mentions the kinds.
- **Rudiments** (`modules/rudiment.js`, kind "rudiment", drums): 11 standard rudiments (rolls, diddles, flams,
  drags) as one bar of snare + sticking, or your own sticking (">RLRR >LRLL", repeated to fill 8ths/triplets/16ths).
  Shown as a big sticking (accents, flam/drag grace notes) and as a Drumsheet link (`Stickings=`), embedded like a
  groove. Option: bass drum on every beat. `bpm` = target tempo, ladder 60/80/100%.
- **Polyrhythms** (`modules/polyrhythm.js`, maths and link in `polyrhythm-data.js`, kind "polyritme", drums): a:b on
  two drum voices of your choice (cowbell, ride, bell, hi-hat, snare, cross-stick, toms, bass drum, hi-hat foot; on
  different lines), written and played by Drumsheet like a groove. One layer is on the beat (B when the other fits
  in 2/3/4/6/8 per beat, else A: 5:4 = 5/4 with 16ths), in 4/4 when the pulse is 2 or 4, else its own meter. What
  Drumsheet plays: both, without A, without B (you play it), or alternating (2 bars both, 2 without A); switchable on
  the practice screen. Optional third layer, the anchor (`voiceC` + `rhythmC`: every beat, 2 and 4, 1 and 3, the &,
  or the 1 of each cycle), e.g. hi-hat foot; bass drum + hi-hat foot may share a line (X). Mode "only the anchor":
  you play A and B. Sticking R/L (B = both hands). `bpm` = the beat, ladder 60/80/100%. 5:7-like ratios can't be
  written (Drumsheet has no quintuplets/septuplets yet).
- **Independence** (`modules/independence.js`, data and link in `independence-data.js`, kind "onafhankelijkheid",
  drums): an ostinato that keeps going (hi-hat 8ths/16ths, with kick or snare, ride + hi-hat foot, four on the floor,
  jazz ride in triplets) and variations on top: one rhythmic cell (which notes of a beat: 1 e & a / 1 trip let) on
  every beat, on snare or bass drum, from 1 note to all (15 cells on 16ths, 7 on triplets). Form "fill": 1 or 3 bars
  of groove (backbeat added where free, crash on the 1), then a bar where the cell goes around snare, toms and floor
  tom with R/L. Practice screen: variation n / total, ◀ ▶ 🎲 (an unticked one), ✓ per variation; saved in
  `sections.main.cur` / `.vars`. Changing the list in ✏️ starts again at the first.
- **Reading** (`modules/reading.js`, data and link in `reading-data.js`, kind "lezen", drums): random bars at a level
  (quarters and rests → eighths → simple 16ths → all 16ths → triplets → all triplets; never a bar of only rests), on
  snare, snare + bass drum mixed, or snare over hi-hat eighths; 1, 2 or 4 bars. 🎲 makes new bars (not saved: every
  visit is new reading). Read first, then ▶ to check.
- **Timing: op de tel** (`modules/timing.js`, patterns and the analysis in `timing-data.js`, listening in
  `core/timing.js`, kind "timing", drums for now): play along with the click and see afterwards how precisely you were
  on the grid. A tempo button = one bar count-in, then 4–16 bars of click (optionally with silent bars: "2 on, 2
  silent"…), while an AudioWorklet hears every attack to the sample (onset detection, instrument-neutral). Every hit
  is matched to the nearest note of the pattern (half the distance to its neighbours, at most 150 ms) and gets an
  offset in ms (− = in front of the beat, + = behind). Shown: % within 10 / 25 ms, the average per drum (bass drum,
  snare, hi-hat, fill: the drum the grid step belongs to; on beats with two drums the snare, else the bass drum)
  as a spread chart, "the 1 after the fill", "the 1 after the silence", silent bars against bars with click, whether
  the fills speed up or slow down (last notes against the first), and the whole take on the grid (a lane per drum,
  each hit moved from its grid line by its offset, enlarged). Patterns: quarters / eighths / sixteenths / triplets
  (voice "x": any instrument), bass drum 1 & 3 + snare 2 & 4 (clearest for kick against snare), rock beats, four on
  the floor, rock beat + fill (on beat 4, or a bar of eighths / sixteenths / triplets every 4th bar). **The phone's
  delay** (output + input latency) is measured once per device under ⚙︎ Kalibreren (`prefs.timing.lat`): by ear (the
  phone plays clicks through its speaker and hears them back, no headphones) or by tapping along (with headphones;
  your own feel counts, so best done by the teacher). Not calibrated: the spread and the differences between drums are
  still right, only the absolute early/late shifts. Click bleed through the speaker is ignored (a pure tone right on
  a click, about as loud as in the calibration); headphones are best. Progress: `sections.main.tlast` (the last take:
  offsets per expected note, extras; the teacher sees it in 👀) and `tlog` (the last 40 takes: mean, spread, % tight).
- **Ear training** (`modules/ear.js`, data in `ear-data.js`; kinds "gehoor" guitar, "gehoor-piano" and "gehoor-zang" with
  the piano sound, one implementation `makeEar`): hear an interval (ascending,
  descending, together or mixed) or a chord (arpeggio, then strummed) in the plucked guitar sound and tap what it
  is; 4 levels each, every level adds to the one before. Free practice (▶ Start, a new one after every answer), or
  the time ladder (`unit: "s"`, 8 · 5 · 3): a round of 10 with that many seconds per question. Stops when you leave.
- **Piano** (instrument "piano" 🎹): songs without tuning/capo/UG, with key; `piano/keyboard.js` (an SVG keyboard:
  marks root/in/left hand, `.light()` for what sounds), `piano/sound.js` (a recorded Steinway B from the Versilian
  Community Sample Library, CC0 (`piano/samples/LICENSE-VCSL.txt`), every whole tone A#1–C7, `tools/samples.py`; a
  struck-string synth until they have loaded; same audio clock and limiter as the guitar; `loadKeys(ins)` loads them), `piano/voicing.js` (chords as MIDI,
  inversions, progressions with smooth voice leading: each chord takes the inversion that moves least).
  Modules: **pianoladder** (scale on the keyboard, 1–2 octaves, right/left/both hands, played up and down) and
  **pianoakkoorden** (one chord in all inversions, broken then block; or a progression from PROGS with voice leading,
  bass in the left hand, chord on every beat or held).
- **Organ** (instrument "organ" ⛪): songs like piano; an organ sound in `piano/sound.js` (a recorded pipe organ from
  the VCSL, every minor third C1–C6, its held part evened out with a seamless loop in `piano/samples/organ-loops.js`,
  so a note sounds as long as it's held; a drawbar synth until loaded); `keysSound(instrument)` gives a module the piano or organ.
- **Shared modules**: a module can list `instruments` (piano scale and chords: piano + organ; ear training: guitar,
  piano, organ, voice). The item stores its `instrument` (from the tab you add it on; the form asks on "Alles" when
  you play more than one of them), `instrumentOf` reads it, and the module picks its sound. Old kinds live on as
  `aliases` (gehoor-piano / gehoor-zang → ear training for piano / voice).
- **Chords form** (`modules/chords.js`): your chords as diagrams on top, a search field (also finds chords outside the
  list, with a shape worked out by `shapeFor`), the groups in one row. `listen` on a module gives its form
  "▶ Beluister" and a button bar that stays in view (`modules/index.js`). All modules that play notes have it; quizzes,
  the microphone and the drum forms (their Drumsheet preview has its own ▶) don't.
- **Scale positions** (`guitar/scales.js`, no browser needed, tests in `agent/test/guitar.test.mjs`): scales 2 or 3 notes
  per string, arpeggios within one hand position (`arpBox`). Scale items also have `order` (up and down, thirds, groups
  of 3 / 4) and `sub` (notes per beat, 2 when missing); the whole neck ignores both.
- **Jamming on guitar and bass**: the module below, with the neck instead of the keyboard (guitar: over a strummed guitar);
  extra fields `ladder` ("pent" / "heel") and `pos`. The scale (`keyScale`, all instruments) follows the I chord, not
  the first chord, and may be mixolydian, dorian or harmonic minor when that fits the chords better.
- **What plays along** (since 2026-12-30, only the owner for now: `jamOn`; replaced the Groove switch): one line in the
  tempo card ("Wat speelt mee · Metronoom", `screens/play-along.js`) that folds open to switches for the metronome, drums
  and the exercise's own notes, in any combination; only the metronome to start with. Kept in `sections.<part>.along`.
  `core/backing.js` is told of every beat by `startMetronome` and by `click()` inside `startSeq`, plays the drums and says
  whether the click sounds, so a new exercise that clicks has it by itself. It returns `meter` when it isn't in 4/4, and
  `own: true` when the app plays its notes, which it then only does if `ownOn()`. A count-in stays a click:
  `click(t, accent, "count")`; `"bar"` = a bar of the piece starts here. On these screens the metronome's options (count-in,
  faster, quiet bars: `barPlan`) work in `startSeq` too.
  A drum exercise gives `groove()`, and its tempo buttons then play it in the app (`core/band.js`), with or without the
  drums; Drumsheet's own ▶ in the notation still works, and one stops the other. The notation doesn't move along yet.
  Not in Jammen, the games on time, and the timing trainer (it listens with the microphone).
- **Jammen** (`modules/jam.js`, kind "improviseren"; since 2026-12-28 **only for the owner**, `jamOn` in `modules/index.js`;
  everyone else has Improviseren, `modules/improvise.js`: piano, organ and guitar, no grooves; every instrument but drums): a band loops and you play over it. `beat` = a drum groove (the query of a Drumsheet link, like `groove` in the
  groove module; not named `groove`, so the library and Drumsheet don't take it for a drum exercise), `prog` "" = only drums.
  The app plays the groove itself, not Drumsheet: `modules/beat-data.js` reads the notes (and has the ready-made ones),
  `core/drums.js` plays a recorded kit (`core/drumkit/`, CC0, made by `tools/drum-samples.py`), `core/band.js` loops bar
  after bar at a tempo that can change while it plays (the slider). On the screen you choose another groove, the tempo,
  and drums / bass / chords on or off (kept in `sections.main.jam`). **Jam hierover** on a drum groove in the library
  makes such an exercise with only that groove.
  The progression comes from PROGS (bass + voice-led chords on 1 and 3; with a groove the bass follows the bass drum, without
  one there is an optional click); the keyboard shows what fits the chord that sounds now: its chord
  tones (root red), the key's scale (major / natural minor / blues for blues progressions), or both (scale light,
  chord tones strong), plus the next chord. **Lead sheet**: the chords module's third mode "lead": only the chord
  symbols (the current one marked), the app gives the beat (and the bass), 👁 shows a voice-led voicing to compare.
- **Organ pedal** (`modules/pedal.js`, lines in `piano/pedal-data.js`, kind "pedaal", organ only): a pedal board
  (C2–D4) with the note that sounds lit and the foot (L / R toes). Patterns: the major scale up and down (alternating),
  root–fifth per chord in half notes (root left, fifth right), octave leaps, a walking bass (root, third, fifth, a
  half step to the next root), or only the root on 1. For the chord patterns the manual plays the chords (organ
  sound) and, if `pedalOn`, the pedal too. To check with an organist: the footing (heel/toe, crossing) is kept simple.
- **Sheet music** (piano + organ): `piano/abc.js` draws ABC with abcjs 6.4.4 (MIT, vendored in `lib/abcjs/`, loaded
  only when needed; bars light up while it plays: `.bar(n)` via abcjs' `abcjs-mm<n>` classes) and plays notes with a
  count-in; `piano/sheet-data.js` (browser-free) generates the pieces, holds the melodies and reads their ABC.
  **notenlezen**: a note on the staff (treble, bass, both, with accidentals) → tap the key; time ladder.
  **bladlezen**: an 8-bar piece at a level (1: five notes RH … 4: wider, eighths; left hand from level 2) in C, G, F,
  D, Bb or A minor; the seed is saved (`sections.main.seed`), so it survives a reload; a 30-minute study clock
  (`studyStart`), 🎲 new piece, ▶ the app's version. Field `keysig` (not `key`: a song field shown as a chip).
  **begeleiding**: public-domain melodies (Twinkle, Ode to Joy, Frère Jacques, Jingle Bells, Amazing Grace) with or
  without chord symbols; ▶ plays the melody (with "voorbeeld": plus a left-hand accompaniment from the symbols);
  👁 shows the harmonisation; the tip names I, IV, V of the tune's key.
- **Voice** (instrument "voice" 🎤): songs with notes per part (breathing, high notes) and the lyrics; no tab sites.
  `voice/data.js`: voice types (bass … soprano, a comfortable range each), warm-up patterns, cents off a target.
  Modules: **inzingen** (a pattern sung from the bottom of your range up by a half step and back, the piano gives a
  cue chord and plays along, keys lit; 🎤 shows the note you sing and how many cents off) and **toonraken** (the
  piano plays a note in your range, you sing it; a meter shows the cents, hold it ±25 (strict ±15) for 1 s; an
  octave off counts if you want; time ladder: rounds of 10). `guitar/mic.js` has a third callback for every clear
  pitch, also out of tune.
- **Metronome options** (`core/metronome.js`, ⚙︎ in the metronome bar, per device in `prefs.metro`): speed training
  (+N bpm every M bars, up to +10/+20/+40 or no limit) and gaps (N bars click, M bars silent; the bar dims). Read
  at every bar, so changes apply at once; `metro.bpm` stays the tempo you started (the ladder button), the bar shows
  the tempo that plays. For the click only (songs, exercises, routines, the full-neck scale): Drumsheet exercises
  play their own tempo.
- **Exercise library** (`screens/library.js`, data in `core/library.js`, `#/bibliotheek`, `#/bibliotheek/<id>` = the
  share link of one item; "📚 Bibliotheek" behind +). Everyone with access shares, but only what the app can build:
  a module item ("Delen in de bibliotheek" in the ⋯ menu of a "Nu oefenen" row and of its practice screen; "Link sturen"
  there sends the link of what is in the library, and else goes through the same form first), a routine
  ("📤 Delen in de bibliotheek" in the routine form; module steps go along with their settings, free steps keep their label, songs and
  homework stay home) or a short theory card (title, up to 3000 characters in paragraphs, optional notation in abc up to
  600 characters, drawn with abcjs). No PDFs, photos, tabs, lyrics or songs: an item's files, notes, progress
  (`sections`) and where it came from are stripped (`cleanConfig`), a groove may be at most 8 bars.
  - **Shelves**: "Bewezen" (a curator put it there, or the 5th "Heeft me geholpen" did; it stays there) and "Nieuw"
    (newest first). Curators are the owner (OWNER in `core/store.js`) and teachers he added (`teachers/<uid>`): they can share
    straight to Bewezen ("Meteen bij Bewezen") and move items between the shelves.
  - **Browse** by instrument (starts on the instrument the list shows), kind (a module, routines, theory), level and a
    search that also matches tags (tap a tag on an item).
  - **Voting**: only "Heeft me geholpen", no downvotes; one vote per person, not on your own item
    (`library/<id>/votes/<uid>`, the counter `helped` moves by 1 in the same batch, like the ideas board).
  - **Level**: the author picks Makkelijk / Gemiddeld / Moeilijk; anyone else answers "Te makkelijk / Juist goed / Te
    moeilijk" after practising (`fits/<uid>`, can be changed; counters in `fit`). From 5 answers on, when more than
    half say too easy (or too hard) the item shows one level easier (harder). Worked out when shown (`levelOf`), not
    stored, so nobody has to write it.
  - **Melden**: a reason (someone else's song/material, not right, inappropriate, something else) + optional words
    (`reports/<uid>`, once per person). At 3 reports the rules hide the item from everyone but its author and the
    owner; the owner sees "⚙︎ Beheren · n gemeld", reads the reasons on the item and picks "Bekeken, mag blijven"
    (reports back to 0; the same people can't report it again) or "Verwijderen".
  - **Toevoegen aan mijn oefenlijst**: a copy in your own list (`fromLib` = the library id; a module item pinned under
    "Nu oefenen"; a routine with its exercises as new items; a theory card as an exercise with the text and the
    notation on its practice screen). Later edits by the author don't change your copy. The instrument is switched on
    if you hadn't chosen it.
  - **The author** edits title, explanation, level, tags and name, can update the exercise itself from their own
    (changed) version (the shared item remembers its source: `libId` on the song or routine), or takes it out of the
    library (copies stay). The owner can delete anything.
  - **Opening it**: until the owner opens it (`libraryConfig/main {open}`, "Openen voor iedereen" under ⚙︎ Beheren)
    only curators see the library. "Jouw materiaal delen" there lists your own exercises and routines that aren't in
    it yet: tick them, pick a level each, "Delen op Bewezen". That is how it starts filled with Ben's drum and guitar
    material before anyone else sees it.
  - **Public page** (`library/index.html` + `library/public.js`, `practime.app/library/`, `?id=<id>` = one item):
    once the library is open, what's on Bewezen and not hidden can be read by anyone, without signing in (the rules
    allow exactly the query `shelf == "proven"` + `hidden == false`; two equality filters, so no extra index). It is
    the app's own code: the same cards, previews and notation (`<base href="../">`, so everything resolves from the
    app root; `window.__publicPage` makes `main.js` skip signing in). Read-only: no voting, levels or reporting.
    "Toevoegen aan mijn oefenlijst" opens the item in the app (`./#/bibliotheek/<id>`), where you sign in and get your
    copy. "🔗 Link" in the app gives this public address for a Bewezen item once the library is open (the app's
    `#/bibliotheek/<id>` otherwise; both keep working). A link to something not public says so and offers the app.
  - **Demo** (`?demo`): five examples and everything you do stay in this browser (`gitaar-demo-lib`).
  - **Testing against the emulators**: on localhost, `?emu` connects the app to the Firestore (:8080) and Auth (:9099)
    emulators (`core/store.js`), e.g. `npx firebase emulators:start --only firestore,auth --project practice-app-503d7`
    from the repository root (`firebase.json`) and `python3 -m http.server` in `app/`. In Playwright, route
    `https://www.gstatic.com/firebasejs/10.14.1/*` to the npm `firebase@10.14.1` files of the same name, and sign in
    with `signInWithCredential(auth, GoogleAuthProvider.credential('{"sub":…,"email":…,"email_verified":true}'))`.
- **Ideas board** (`screens/ideas.js`, `#/ideeen`, "💡 Ideeënbord" next to "Mis je iets?"): what the app should do next.
  Everyone with access sees the approved ideas, votes (one vote each, `suggestions/<id>/votes/<uid>`, counter and vote
  in one batch) and follows the status (open, planned, in progress, done, not planned) and the owner's reply. New ideas
  come through "Mis je iets?": what needs building is put on the board by the agent (waiting for approval, the
  author sees it), and the request shows the board's status. The owner (OWNER in core/store.js) approves, sets the
  status, replies, edits, hides, deletes, posts directly, and can put Claude's list of ideas on it at once. Rules:
  `firestore.rules` (`suggestions`). Demo: four example ideas, votes in the browser (`d.admin` = owner tools).
- **Requests** (`screens/requests.js`, "Mis je iets?" behind +): a request is stored in your own
  folder (`gitaar/<uid>/requests/<id>`, covered by the existing rules); the agent in `agent/` answers it (status,
  reply, and maybe an item or routine you add with ➕). `modules/rudiment-data.js` holds the rudiment data without
  browser code, so the agent can check answers against it. The start screen only shows requests that want a look
  (an answer to add, or news from the last 7 days), small at the bottom; all of them are folded on the ideas board.
- **Language** (`core/i18n.js`, one `core/i18n-<language>.js` each): the app is written in Dutch; the other 23 languages (`LANGS`: English,
  French, Spanish, German, Portuguese (Brazil), Italian, Polish, Russian, Arabic, Turkish, Indonesian, Ukrainian, Japanese, Korean,
  Chinese (simplified), Swedish, Danish, Norwegian, Finnish, Czech, Romanian, Hungarian, Greek) are a layer on top that translates what's on screen with a dictionary per language (Dutch →
  that language). Numbers don't need their own entries ("Lukt op 80" = "Lukt op {#}"); `EN_RULES` / `FR_RULES` / … handle texts
  with your own content in them ("Hierna: <step> · 5 min"); texts made of parts (" · ", " – ", " → ") or sentences
  are translated piece by piece; a leading note name or emoji stays. Only the dictionary of the language in use is
  loaded (`loadLang`; none for Dutch; `index.html` starts it next to the app), so every dictionary has to be complete: there is no
  fallback to another language. Players are addressed informally (tu / tú / du / ty / sen…; Japanese です・ます, Korean 해요; Polish, Russian, Ukrainian and Czech without a gendered past tense: "Gotowe", not "zrobiłeś").
  Plurals in Polish, Russian, Ukrainian, Czech, Romanian and Arabic: `{#} [takt|takty|taktów]` in a dictionary or rule; the form follows the number (`FORMS`). Note names: letters (C D E) or do ré mi (`note()`, `NOTE_SPOTS` in
  `core/i18n.js`; ⚙︎ → Nootnamen, `prefs.notes`), by default do ré mi in the languages of `DO_LANGS`, written their own way (`DO_AS`: До Ре Ми, دو ري مي, Ντο Ρε Μι); only on screen,
  items keep letters, and chord symbols, keys of a progression and tabs are always letters. In German, Polish, Czech, Hungarian, Finnish and the Scandinavian languages (`H_LANGS`) there is a third choice: H for B, and B for Bb. Show a note name in new code with `note("F#")`.
  Never translated: inputs, textareas, `<pre>` (tabs, chord sheets), `.lyrics-text`, `[data-notr]` (song titles,
  artists, part names). Language: ⚙︎ → Taal, saved per device (`prefs.lang`; the page reloads once the dictionary is in); not set = the browser's (a language
  the app doesn't have → en; nb and nn → no). Dates use `locale()` (`LOCALES`). The demo's own texts are next to each dictionary (`XX_DEMO`). confirm()/alert() and the
  browser-tab title are translated too. A teacher picks the student's language (any of them) for homework titles.
  **New text in the code?** Add its English to `core/i18n-en.js` and the same key to every other `core/i18n-<language>.js`. In a test,
  `window.__i18nMissing` lists what is shown but in no dictionary.
  `node tools/check-i18n.mjs` reads the code and lists every text without a translation in one of the languages; it is
  also a test (`agent/test/i18n.test.mjs`), so a push with an untranslated text turns red. `tools/add-i18n.mjs` adds texts to all of them.
  **A new language?** Besides its dictionary: `LANGS`, `LOCALES` (+ `H_LANGS`/`DO_LANGS`) in `core/i18n.js`, the lists in `index.html` and
  `library/index.html`, the per-language texts in `homework.js`, `teacher.js`, `write.js`, `agent/lib.mjs`, a section in `leraren/`, `scholen/`
  and `privacy/`, `tools/build-pages.mjs`, and the lists in `tools/` and `agent/test/i18n.test.mjs`.
- **Right to left** (Arabic): `<html dir="rtl">`, set before the first paint in `index.html` and by `core/i18n.js`. So in `app.css` and inline styles write
  `margin-inline-start`, `inset-inline-end`, `text-align: start`… instead of left and right. What musicians read from left to right
  in every language (necks, keyboards, staves, tabs, sticking, strums, beats, chords) is set to `direction: ltr` at the end of
  `app.css`; add new notation there. `marks()` in `core/i18n.js` keeps "C#" and "+5" in one piece. " → " in a joined text turns into " ← ".
- **Instruments** (`core/instruments.js`): you choose what you play ("Wat speel je?" on the list until chosen, later
  ⚙︎), saved as `meta.instruments`. Until then: the instruments of your items (old data = guitar). With one
  instrument the list only shows that; with more, tabs 🎸 Gitaar | 🥁 Drums | Alles (`prefs.tab`, per device).
  An item's instrument = its module's `instrument`, else `item.instrument` (songs/exercises; the form asks when you
  play more than one; empty = guitar). Routines show on a tab when one of their steps is for it (or they only have
  free steps); they can mix instruments. Nothing is deleted when you switch an instrument off.
  A **drum song or exercise** shows no guitar things: no tuning, capo, key, UG links/field or chord tools (transpose,
  chord diagrams); the form hides them as soon as you pick 🥁 (class `gtr-only`). Songsterr, YouTube (searches a drum
  cover), tempo, time signature, parts, PDF/photo and lyrics stay; the text box asks for a drum tab or notes.
- **Grooves** (`modules/groove.js`, kind "groove"): `groove` = the query of a Drumsheet / Groove Scribe link,
  `bpm` = its tempo (top of the ladder, 60% → 80% → 100%), `name`. Drumsheet (drumsheet.app, GPL v2, a separate
  program) draws and plays it in an iframe (`GrooveEmbed.html?…&Tempo=<ladder step>`); a tempo button reloads it at
  that tempo, you play it with ▶ inside the groove. The form shows the full Drumsheet editor in an iframe: Drumsheet's
  `js/hostBridge.js` posts `{type: "drumsheet-groove", url}` after every change, to the origins it lists
  (drumhof.com, bengladine.github.io, localhost:8778); this app only accepts it from https://drumsheet.app.
  Pasting a link works too. Needs internet (Drumsheet has no offline copy).
  Drumsheet also posts `{type: "drumsheet-play", playing}` when an embedded groove plays/stops: the card shows
  "▶ speelt", and a paused routine timer starts when you press ▶ in the groove (event "groove-play").
- **Tuning** (scales and note games): field `tuning` = a key of `TUNINGS` (standaard, dropd, halfdown, dropc,
  openg, opend, dadgad); empty = standard. Fretboard, tab, string names and the notes follow it, and the title
  gets " · Drop D". `tuningOf` also reads a song's free text ("Drop D"). Chords stay standard: their shapes are
  standard-tuning shapes.
- `screens/`: `list.js`, `practice.js`, `forms.js`, `routine.js`.
- **Routines** (`screens/routine.js`, "Mijn routines" on the list): your own practice session = steps that each
  point at a part of an item (`{song, part, min}`) or are free (`{label, min}`). Stored in the folder doc as
  `meta.routines` (no extra Firestore rules). ▶ Start → `#/routine/<id>/<step>`: the normal practice screen with a
  sticky bar on top (countdown, pause, ← / Volgende →, what's next). When a step's time is up it rings and turns
  green, and keeps counting (+0:12); it doesn't skip by itself. The timer keeps running when you go back to the list
  ("▶ Verder met …"). Finishing ticks today in the streak. `saveMeta` merges, so the streak and routines don't
  overwrite each other.
- Plain ES modules, no build step. A top-level variable that another file changes has a setter in the file that owns
  it (`setStore`, `setUser`, `setSongs`, `setMeta`, `setAudio`, `setMetro`); an imported variable can't be assigned directly.

## Data (Firebase, project practice-app-503d7)
One folder per person (Firebase uid), separate from the drum homework and the bookkeeping:
- `gitaar/<uid>` {days: […]}: practice streak.
- `gitaar/<uid>/songs/<id>`: songs, exercises, scales, chords, note games (kind, tab, lyrics, sections {pin, done, tempos, ticks, best, …}).
- `gitaar/<uid>/files/<id>` {name, mime, size, chunks} + `/chunks/<n>` {d}: PDFs/photos as base64 in ≤900 kB pieces.
- `gitaarAccess/<e-mail>` {added, invite? | student?}: left from the invite-only time (old invite and student links still
  write it); the rules no longer check it: anyone signed in with a verified e-mail may use the app.
- `teachers/<uid>` {name?, email?, invite?, added}: who is a teacher besides the owner (students, homework, messages;
  curator in the library). The owner makes one with a **teacher link** (⚙︎ → 👥 Delen → Leraren, `screens/teacher-invite.js`):
  `teacherInvites/<code>` {created, name}; the link is the invite link plus `&teacher=<code>`, so someone new gets in
  and becomes a teacher in one go. On sign-in the app writes `teachers/<uid>` and deletes the invite in one batch; the
  rules allow that once, for your own account, within 14 days. The list shows the teachers (✕ = no longer a teacher;
  their students stay theirs, they can't add new ones) and unused links (📤 send again, ✕ withdraw).
- `gitaarInvites/<code>` {created}: the old invite links; teacher links still carry one (`?invite=…&teacher=…`).
  👥 Delen (owner only): the app's address to send, "📤 Uitleg voor leraren" (practime.app/leraren/, the pilot page for
  teachers in every language), the teacher links and 📊 Pilotcijfers.

- `library/<id>` {type: item | routine | theory, title, desc, instrument, kind, level, tags, author, item | routine |
  theory, uid, shelf: new | proven, helped, fit {easy, right, hard}, reports, hidden, created, updated} + `votes/<uid>`,
  `fits/<uid>` {v}, `reports/<uid>` {reason}: the exercise library (see above). `libraryConfig/main` {open}.
  The rules: anyone with access creates on "new" with all counters at 0 (curators may create on "proven"); only the
  author changes the content (title ≤ 80, text ≤ 1000, theory ≤ 3000 + abc ≤ 600, ≤ 6 tags, ≤ 20 routine steps);
  each counter only moves by exactly 1 together with your own vote/answer/report doc (the 5th vote may set shelf
  "proven", the 3rd report must set hidden: true); curators change the shelf; the owner sets reports back to 0 (and
  hidden to false); author or owner deletes. Reading needs `reports < 3` (or being the author or owner), so a list
  query must say so: `where("reports", "<", 3)` plus `where("uid", "==", me)` for your own hidden ones. Anyone, also
  without signing in, reads `shelf == "proven" && hidden == false` once `libraryConfig/main.open` is true (the public
  page); `libraryConfig` is readable by anyone.
  Tests: `rules-test/` (`npm install`, then `npm test`: starts the Firestore emulator, needs Java), which also check
  that the existing collections still work.

Rules: the whole file is `firestore.rules` in the repository root (published by `.github/workflows/firestore-rules.yml` when it changes on main). The part about this data:
```
function gitaarAllowed() {
  return request.auth != null && request.auth.token.email_verified == true
    && (isTeacher() || exists(/databases/$(database)/documents/gitaarAccess/$(request.auth.token.email.lower())));
}
match /gitaar/{uid}/{document=**} { allow read, write: if gitaarAllowed() && request.auth.uid == uid; }
match /gitaarAccess/{email} {
  allow get: if request.auth != null && request.auth.token.email.lower() == email;
  allow create: if request.auth != null && request.auth.token.email_verified == true
    && request.auth.token.email.lower() == email
    && request.resource.data.keys().hasOnly(["added", "invite"]) && request.resource.data.invite is string
    && exists(/databases/$(database)/documents/gitaarInvites/$(request.resource.data.invite));
  allow read, write: if isTeacher();
}
match /gitaarInvites/{code} { allow read, write: if isTeacher(); }
```
Before that, the teacher's data was in `private/_gitaar`; the first load after the rules are published copies it to
`gitaar/<uid>`, checks it, then removes the old copy. Someone signed in but not added sees "nog geen toegang".
