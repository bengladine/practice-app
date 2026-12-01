# Suggestions

Everything Claude has proposed for the app (and Drumsheet), so nothing gets lost. Kept up to date: new ideas are added,
done ones move to the bottom. Order within a section = rough priority.

## Open: app

- **Keys / organ** (feedback from an organist, 1 Dec 2026). One shared building block for most of these: **sheet music
  on screen** (abcjs, the library Drumsheet already uses), which also gives piano sheet reading below.
  - **Improvising over a looping progression**: the progression keeps playing (chords + bass, optionally a beat), and
    the keyboard shows which notes fit the chord that's playing now (chord tones / the scale). Reuses the piano
    chords and voice leading. Quickest to build.
  - **Playing progressions yourself**: a lead sheet (only chord symbols, in a key and at a tempo), you voice them;
    afterwards the app shows a good voicing to compare. Extends the existing piano chords module.
  - **Sight-reading**: a short piece at your level (key, range, note values, one or two hands), generated, on a
    staff; ‘learn it within half an hour’ with a timer, then play it and listen to the app's version.
  - **Accompaniment**: a melody on a staff (public-domain tunes), you play an accompaniment to it: first with chord
    symbols, later without (find the chords yourself), then compare with a suggested harmonisation.
  - **Organ-specific**: pedal exercises (bass lines for the feet); maybe the piano instrument becomes "Toetsen"
    (piano, organ, keyboard).
- **Piano: fingering** (finger numbers per scale, both hands): needs a correct table per key; better checked by a
  piano teacher than guessed.
- **Piano: sheet music reading** (notes on the staff → key), like the note finder for guitar.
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

- **Final name** (placeholder "Perfecting Practice").
- **Open to everyone** or invite-only (now invite-only); per-user and monthly limits on requests are in place.
- **Teachers pay, players free**: a teacher → student link (assign items/routines, see progress).

## For Ben to do

- Delete the merged branch `request-5` in practice-app (Branches).
- Untick "Allow GitHub Actions to create and approve pull requests" (no longer needed).

## Done

- Own Firebase project (practice-app-503d7), rules in `firestore.rules`.
- Request flow: answers in the app, modules as GitHub issues built in a session; owner without per-user limit;
  stopgap exercise while a module waits; 10 Claude calls a month, 3 per user.
- Drum songs without guitar things; instruments filter; English.
- Polyrhythm on the kit in Drumsheet, with a third layer (anchor).
- Independence (ostinato + variations, fills), reading trainer, ear training (guitar).
- Piano (keyboard, sound, scales, chords: inversions and voice leading) and voice (warm-ups, pitch matching with
  the microphone); ear training for piano and voice too; a list of all suggestions (this file).
- Metronome options: speed training and gaps in the click.
- Ideas board in the app (votes, statuses, owner tools), fed by "Mis je iets?".
- Drumsheet: drag sound fixed, play/stop messages, host bridge.
