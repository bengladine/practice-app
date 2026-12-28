# How to practise well, and how Practime measures up (2026-12-06)

A quick look at research and teaching sources on effective practice, in general and per instrument, held against
what the app does. Most instrument advice is from teachers and magazines, not controlled studies; the general
principles have more research behind them (sources at the bottom). ✓ = the app does this well, ~ = partly, ✗ = not yet.

## General principles

| Principle | What the sources say | Practime |
|---|---|---|
| Short and often | 15 min five days a week beats 2 hours once; spreading practice over the day helps memory | ✓ streak, reminders, routines with minutes per step |
| Slow first, then faster | Slow, accurate practice, then step the tempo up | ✓ the tempo ladder everywhere; ~ no "next tempo" suggestion yet (+5 bpm, already on the roadmap) |
| Accuracy, not repetitions | Duke, Simmons & Cash (2009): next-day playing followed how *correctly* students practised, not how long or how often; stop and fix an error until it's stable | ~ a tempo is ticked by feel; nothing asks for "3 times without a mistake" before ticking |
| Work on the hard bit | Chunking: isolate a few bars, slow, then put it back | ✓ song parts, Drumsheet bar selection; ✗ nothing for a piece that is only a PDF |
| Mix, don't block | Interleaving (switching between tasks) feels harder but sticks better than one thing at a time | ~ routines mix items; ✗ no "shuffle" option |
| Come back later | Retrieval after a gap (spacing) makes it last | ✗ "Kan ik" items never come back for a check-up |
| Record and listen | Recording yourself shows rushing, dragging and tone you don't hear while playing | ~ only as a voice message to your teacher |
| Goal and reflection | A goal per session and a two-line note afterwards | ~ notes per item; no note per session |
| Use it in music | Play the scale over a backing track, the chord change in a song | ~ songs, accompaniment (piano), the bassline plays the chords; few backing tracks |

## Per instrument

- **Guitar**: warm-up, technique, chord changes (1-minute changes), scales over backing tracks, songs.
  ✓ chords + 1-minute changes, scales, notes on the neck, songs, ear, tuner. ✓ strumming patterns, ✗ rhythm reading,
  ✓ backing to improvise over (2026-12-26).
- **Bass**: lock with the kick drum, root–fifth, walking lines (beat 1 root, 4 approach note), note length, record
  yourself against the drums. ✓ basslines over progressions incl. approach notes, scales. ✗ playing with a drum
  groove (the line only has a click), ✗ note length / muting.
- **Drums**: rudiments slowly with a click, independence, reading, playing with music. ✓ the strongest part of the
  app (grooves, rudiments, independence, polyrhythms, reading, speed training, gaps). ~ playing along with music
  (YouTube links), ✗ timing feedback through the microphone (on the roadmap).
- **Piano**: slow practice, chunking, hands separately briefly then together, sight-reading daily.
  ✓ scales, chords, sight-reading, note reading, accompaniment. ✗ a structure for your own piece: "hands separately
  → together → up to tempo" per chunk; ✗ fingering (on the roadmap, needs a piano teacher).
- **Organ**: pedal exercises (heel/toe, scales), hands and feet together, registration.
  ✓ pedal module, the piano modules. ✗ hands-and-feet coordination exercises (one hand + pedal), ✗ registration notes.
- **Voice**: warm-up (measurably helps), breath, pitch matching, range.
  ✓ warm-ups, pitch matching with the microphone, ear. ✗ breath exercises (straw phonation, long hissed "s"),
  ✗ range finder (on the roadmap).
- **Ukulele**: one chord with several strum patterns, then changes with a metronome, then songs.
  ✓ chords + 1-minute changes, scales, tuner. ✗ **strum patterns**, the core of beginner ukulele.
- **Cello**: scales slowly against a **drone** (the tonic), without vibrato first; bowing on open strings; études;
  pieces in short sections. ✓ scales with fingering, bowing on open strings, intonation with the microphone, tuner.
  ✗ the drone, ✗ shifting exercises, ~ études/pieces only as PDF.

## What would help most (suggested order)

1. ~~Record and listen back on every practice screen~~ (done 2026-12-07: `screens/record.js`, on this device).
2. ~~"Foutloos" counter~~ (done: 3 clean runs in a row tick the tempo, `screens/practice.js`).
3. ~~Check-ups for "Kan ik"~~ (done: after 1 week, 2 weeks, 1, 2, 4 months, "Even checken" on the list).
4. ~~Strum patterns~~ (done: `modules/strum.js`, guitar and ukulele).
5. **A drone** under cello scales and the intonation trainer (small; the main string-player method).
6. **Bass with drums**: jamming over a drum groove on bass is there (2026-12-28, kind "improviseren"); the bassline exercise itself still has a click.
7. **Shuffle in routines** (interleaving), and a "next tempo" suggestion.
8. Smaller: breath exercises (voice), one hand + pedal (organ), chunk plan for a PDF piece (piano).

## Sources

- Duke, Simmons & Cash (2009), "It's Not How Much; It's How", JRME 56(4): https://journals.sagepub.com/doi/10.1177/0022429410396093 · summary: https://www.structural-learning.com/research-briefings/practise-the-hard-bit
- Carter & Grahn (2016), blocked vs interleaved practice: https://pmc.ncbi.nlm.nih.gov/articles/PMC4989027
- UT Austin, Intelligent Music Practice: https://cml.music.utexas.edu/online-resources/intelligent-music-practice
- JustinGuitar, Effective Practice: https://justinguitar.com/modules/effective-practice
- TrueFire, practice roadmap: https://blog.truefire.com/guitar-lessons/how-to-build-a-practice-roadmap-that-actually-works/
- Soundbrenner, drum practice routine: https://www.soundbrenner.com/blogs/articles/how-to-build-effective-drum-practice-routine
- Yamaha Hub, 12 practice tips (piano): https://hub.yamaha.com/music-educators/prof-dev/teaching-tips/12-practice-tips/
- Tim Topham, chunking: https://timtopham.com/tortoise-and-hare-chunking/
- Fundamentals of Piano Practice, hands separate: https://fundamentals-of-piano-practice.readthedocs.io/chapter1/ch1_procedures/II.7.html
- Cellopedia drone: https://practice.cellopedia.org/drone · The Strad, scales for cellists: https://www.thestrad.com/playing-hub/a-lifetime-journey-of-learning-the-cellists-guide-to-scales-and-arpeggios/18334.article
- University of Arkansas cello text, practising: https://uark.pressbooks.pub/cello/chapter/chapter-1/
- Warm-up and voice quality: https://www.researchgate.net/publication/7835038_Evaluating_the_Influence_of_Warmup_on_Singing_Voice_Quality_Using_Acoustic_Measures
- Yamaha Hub, bass groove: https://hub.yamaha.com/guitars/bass/three-ways-to-improve-any-groove/ · walking lines: https://www.guitarworld.com/lessons/bring-a-new-level-of-rhythm-and-groove-to-your-guitar-playing-with-jazz-walking-basslines
- MasterClass, ukulele practice: https://www.masterclass.com/articles/how-to-practice-ukulele
- BYU OrganTutor, pedal practice: https://organ.byu.edu/organtutor/pedal_technique/intro/practicing/page3.htm · The Diapason, organ method: https://www.thediapason.com/content/teaching-15
