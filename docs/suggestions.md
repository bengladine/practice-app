# Suggestions

Everything Claude has proposed for the app (and Drumsheet), so nothing gets lost. Kept up to date: new ideas are added,
done ones move to the bottom. Order within a section = rough priority.

## Roadmap (Ben, 2026-12-01)

1. **Finish the teacher part, move the drum students**: questions and audio recordings per exercise, notifications
   for new homework and replies, PDFs with homework, sign-in with an e-mail link (for students without Google),
   then copy the drum students from drumhof.com/huiswerk (like the guitar users) and send them their links.
2. **More instruments + research** (before the library: more instruments = more people who can test). Research per
   instrument what learners practise most and what existing apps miss; ask teachers of those instruments.
   Candidates: ~~bass~~ (done 2026-12-04: scales, notes on the neck, ear, basslines over chords), ukulele, violin/strings, wind instruments.
   Bass next: the request agent (agent/lib.mjs) still treats bass as guitar; slap/muting, walking bass over a whole
   standard, groove-lock with a Drumsheet drum groove, ask a bass teacher what learners practise most.
3. **Before going public**: e-mail-link sign-in, "delete my account and data", a privacy policy, automatic
   Firestore backups, limits on costs (reads, Claude requests), smarter onboarding (pick instrument + level → a
   starter routine instead of an empty screen). Then the Play Store (Trusted Web Activity, needs practime.app).
4. **Shared exercise library** (see below: anyone shares what the app can build, votes, levels), then paid courses for teachers.

## Open: exercise library

**First version built** (2026-12-07, `screens/library.js`, `#/bibliotheek`; see app/README.md): sharing module items,
routines and theory cards, the two shelves, "helped me", levels that follow the answers, reporting and the owner's
view, "Toevoegen aan mijn oefenlijst", browsing by instrument/kind/level/tags, a share link per item, and "Jouw
materiaal delen" to fill it before it opens. Plus a public read-only page, practime.app/library/ (Bewezen only, no
sign-in; adding opens the app). Still open from the plan below: collections ("30 days of rudiments"),
selling by teachers, private sharing with a link to specific people, Claude screening titles/descriptions for song
titles and artist names, and a Cloud Function (or a stored field) for the shelf/level once the library is too big to
load whole.

Decision (2026-12-03, replaces 2026-12-01's "curated only"): **everyone can share, but only what the app can build**,
and the community sorts it. Exercises, routines and theory are shared; people vote on what helped; every item has a
level (easy / intermediate / hard).

- **Limited by format, not by rules**: a shared item can only be what the modules express (a rudiment, a scale, a
  groove of at most 4–8 bars, a polyrhythm, a routine of those) or a short theory card (title, a few paragraphs,
  maybe a small notation example). No PDFs, photos, tabs or songs. A paradiddle or the circle of fifths belongs to
  nobody; a whole song does, and the format keeps songs out without checking each post.
- **Two shelves, "New" and "Proven"**: a new item starts in New and moves to Proven after enough "helped me" votes.
  Ben (later: teachers he trusts) can move items to Proven straight away. Most people browse Proven, so junk stays
  out of sight.
- **Pages per library item** (tools/build-pages.mjs): one page as written, plus one per language it is translated into
  (`app/library/pages.js`), and a drawing for a groove: about 20 to 40 kB per item. GitHub Pages allows about 1 GB, so
  room for some 25,000 items. Before that: pages only for Bewezen, then pages made on request (other hosting).
- **Voting kept warm**: only "👍 helped me", no downvotes. One vote per user (`library/<id>/votes/<uid>`, counter
  and vote in one batch, like the ideas board).
- **Level, corrected by users**: the author picks easy / intermediate / hard; after practising, people tap "too easy /
  just right / too hard". When most say otherwise, the item moves a level.
- **Report button**: an item is hidden after a few reports until Ben looks at it (the report-and-remove process a
  small platform needs). Optional: Claude screens titles/descriptions for song titles and artist names.
- **"Add to my practice"** copies an item into your own list (later edits by the author don't change your copy);
  organised by instrument, module, level and tags; a share link per item; later collections ("30 days of
  rudiments"), sellable by teachers (their own material only).
- **Private sharing stays free**: teacher → own students, or a share link to specific people (free text and PDFs
  allowed). Not public; anything reported is removed.
- **Timing**: after more instruments and the before-going-public list. An empty library feels dead: start it filled
  with Ben's own drum and guitar material and the routines his students already use.
- Background: transcriptions/tabs of existing songs need a publisher licence (Ultimate Guitar and Songsterr have
  licence deals and pay royalties). EU platforms whose main purpose is sharing user uploads have extra duties;
  small new ones mainly need a working report-and-remove process. Not legal advice: a copyright lawyer before
  selling anything.
- **Smart progress** (not library, but nearby): after ticking a tempo, suggest the next one (+5 bpm); best tempo
  over time as a small chart (also for the teacher before a lesson).

## Open: app

- **From the practice research** (`docs/practice-research.md`, 2026-12-06), in order: record & listen back on every
  practice screen; a "foutloos" counter (3× without a mistake before ticking a tempo); check-ups for "Kan ik" items
  after 1/2/4 weeks; strum patterns (guitar + ukulele); a drone under cello scales; bass over a drum groove; shuffle in
  routines + a next-tempo suggestion; smaller: breath exercises (voice), hand + pedal (organ), chunk plan for a PDF piece.

- **Sight-reading from your own sheet music**: (1) a PDF or photo as a sight-reading piece, with the 30-minute
  clock, the metronome and an optional YouTube link (no sound from the PDF itself); (2) MusicXML import (MuseScore,
  many score sites): shown and played like the generated pieces, the bar lit; (3) maybe Claude reading a PDF into
  notes: fine for simple melodies, not error-free, a few cents a page.
- **Score links like Drumsheet**: paste a musescore.com / Noteflight / Flat.io link and the app embeds the score with
  its own player, plus "Open in MuseScore" (public scores only; some musescore.com scores need a paid account to
  play). Sibelius and Finale are desktop programs (Finale discontinued in 2024): those come in as MusicXML.
- **Keys / organ, still open**: more melodies to accompany (and in other keys), sight-reading in 3/4 and with
  accidentals, organ: changing manuals and registration, legato with finger substitution; check the pedal footing
  with an organist.
- **Piano: fingering** (finger numbers per scale, both hands): needs a correct table per key; better checked by a
  piano teacher than guessed.
- **Voice: range finder** (sing as low and as high as is comfortable; sets your voice type), sirens with a live pitch
  line, and singing intervals (hear one note, sing the third/fifth above).
- **Ear training for drums**: rhythm dictation (hear a bar, pick or tap the rhythm).
- **Describe it, Claude builds the item** in the builder ("a routine that goes up 5 bpm every 2 minutes"): like the
  request agent, but instant and only data (no code).
- **A Drumsheet groove per song part** (verse groove, chorus groove) in drum songs.
- **Independence: your own ostinato** (paste a Drumsheet link), and a polyrhythm as ostinato.
- **Guitar, still open** (review 2026-12-26): a short riff writer (1–8 bars of tab with playback, for teachers' homework;
  ask 2–3 guitar teachers first), with ready-made fingerpicking and technique patterns in it; A–B loop and speed for the
  video; more scales (phrygian, lydian, locrian, melodic minor) and chords (9, 13, 6, dim7); chords in other tunings.
- **Forms**: the fixed button bar (forms with "▶ Beluister" have it) in the quiz and drum forms too; "▶ Beluister" in the
  teacher's exercise form; Begeleiden cuts off long titles above the staff.
- **Reading for guitar**: rhythm reading (strumming patterns) with the same generator.
- **Timing feedback through the microphone** ("you're dragging on beat 3"): big project, would make the app unique.
- **Polyrhythm**: three ratios against each other (4:3:2); rare, skipped for now.
- Small: the Drumsheet frame height is estimated (some white space under long notation); in "without A" Drumsheet
  shows no sticking above the notes you play yourself.

## Open: Drumsheet (pull requests only, Ben merges: others use it)

- **Quintuplets and septuplets** (Div 20/28): unlocks 5:4 and 7:4 in plain 4/4 in the polyrhythm module.
- **Speed training and gaps for the embedded player** (URL parameters), so the Drumsheet exercises get them too.
- The drag sample is about half as loud as a normal snare hit (original sample); maybe even it out.

## Open: decisions and business

- **Name**: Practime (practime.app, since 2026-12-01). The app's own texts still say "Perfecting Practice" (`core/brand.js`, manifest).
- **Open to everyone** (since 2026-12-07; teachers still by teacher link); per-user and monthly limits on requests are in place.
- **Teachers pay, players free**: the teacher → student link exists (first version); payment not yet.

## For Ben to do

- Delete the merged branch `request-5` in practice-app (Branches).
- Untick "Allow GitHub Actions to create and approve pull requests" (no longer needed).

## Done

- Jamming (2026-12-28): Improviseren became Jammen: over a drum groove (also from the library: Jam hierover), with a tempo
  slider and drums / bass / chords on or off.
  Metronome, drums and the exercise's own notes, each on or off, in every exercise that clicks and in the drum exercises
  ("Wat speelt mee", 2026-12-30). Riffs for bass or guitar in it (2026-12-30): written on a neck
  or typed, recorded over the click, or ready-made; only for the owner still. Also with homework: the student
  gets it, and can switch it on or off (screens/teacher.js, copyRiffs). Written riffs can be
  shared to the library (kind "riff", screens/library.js; recordings can't) and chosen from it, only seen by the owner still
  (forMe there, library/public.js and tools/build-pages.mjs leave them out). Later: open for everyone, also in Gewoon spelen, the notation
  that moves along when the app plays the groove.
- Guitar (2026-12-26): arpeggios in one position, improvising on the neck, scales in thirds / groups / triplets /
  sixteenths, strumming in 3/4 and 6/8 and your own pattern.
- Practice reminders (push, `push/`), practime.app (Pages from `app/`), guitar users moved from drumhof.com/gitaar
  (`migrate/`), teachers and students first version (students, invite link, homework from items, progress).
- Own Firebase project (practice-app-503d7), rules in `firestore.rules`.
- Request flow: answers in the app, modules as GitHub issues built in a session; owner without per-user limit;
  stopgap exercise while a module waits; 10 Claude calls a month, 3 per user.
- Drum songs without guitar things; instruments filter; English.
- Polyrhythm on the kit in Drumsheet, with a third layer (anchor).
- Independence (ostinato + variations, fills), reading trainer, ear training (guitar).
- Piano (keyboard, sound, scales, chords: inversions and voice leading) and voice (warm-ups, pitch matching with
  the microphone); ear training for piano and voice too; a list of all suggestions (this file).
- Metronome options: speed training and gaps in the click.
- Keys/organ: organ as an instrument, modules shared by instruments, improvising over a loop, lead sheets, pedal
  exercises, sheet music (note reading, sight-reading with a 30-minute clock, accompanying melodies).
- Ideas board in the app (votes, statuses, owner tools), fed by "Mis je iets?".
- Drumsheet: drag sound fixed, play/stop messages, host bridge.
