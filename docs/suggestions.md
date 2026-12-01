# Suggestions

Everything Claude has proposed for the app (and Drumsheet), so nothing gets lost. Kept up to date: new ideas are added,
done ones move to the bottom. Order within a section = rough priority.

## Roadmap (Ben, 2026-12-01)

1. **Finish the teacher part, move the drum students**: questions and audio recordings per exercise, notifications
   for new homework and replies, PDFs with homework, sign-in with an e-mail link (for students without Google),
   then copy the drum students from drumhof.com/huiswerk (like the guitar users) and send them their links.
2. **More instruments + research** (before the library: more instruments = more people who can test). Research per
   instrument what learners practise most and what existing apps miss; ask teachers of those instruments.
   Candidates: bass (guitar modules with 4 strings, little work), ukulele, violin/strings, wind instruments.
3. **Before going public**: e-mail-link sign-in, "delete my account and data", a privacy policy, automatic
   Firestore backups, limits on costs (reads, Claude requests), smarter onboarding (pick instrument + level → a
   starter routine instead of an empty screen). Then the Play Store (Trusted Web Activity, needs practime.app).
4. **Curated exercise library** (see below, no open uploads), then paid courses for teachers.

## Open: exercise library

Decision (2026-12-01): **no open library** where anyone uploads. A rule like "no copying" can't be enforced (people
tab out existing songs all the time) and checking uploads is too much work. Instead:

- **Curated, not open**: only Ben (later: teachers he trusts) can publish to the public library. Keeps out junk too.
- **Limited by format, not by rules**: a public exercise can only be what the modules express (a rudiment, a scale,
  a groove of at most 4–8 bars, a polyrhythm…). No PDFs, tabs or free text. A short pattern is generally not a
  protected work, so a whole song or solo doesn't fit in.
- **Private sharing stays free**: teacher → own students, or a share link to specific people (free text and PDFs
  allowed). Teachers writing out songs for their own students is widely tolerated (legally grey, low risk); it isn't
  public, and the platform removes anything that is reported.
- Optional: Claude screens the title/description of a public exercise for song titles and artist names.
- When it comes: **"Add to my practice"** copies an item into your own list (later edits by the author don't change
  your copy); organised by instrument, module, level and tags; "👍 helped me" and "too easy / just right / too hard";
  collections ("30 days of rudiments"), later sellable by teachers (their own material only); a share link per
  exercise or collection. Start filled with Ben's own drum material plus a basic set per instrument.
- Background: transcriptions/tabs of existing songs need a publisher licence (Ultimate Guitar and Songsterr have
  licence deals and pay royalties). EU platforms whose main purpose is sharing user uploads have extra duties;
  small new ones mainly need a working report-and-remove process. Not legal advice: a copyright lawyer before
  selling anything.
- **Smart progress** (not library, but nearby): after ticking a tempo, suggest the next one (+5 bpm); best tempo
  over time as a small chart (also for the teacher before a lesson).

## Open: app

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
- **Open to everyone** or invite-only (now invite-only); per-user and monthly limits on requests are in place.
- **Teachers pay, players free**: the teacher → student link exists (first version); payment not yet.

## For Ben to do

- Delete the merged branch `request-5` in practice-app (Branches).
- Untick "Allow GitHub Actions to create and approve pull requests" (no longer needed).

## Done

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
