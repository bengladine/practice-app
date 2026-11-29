# Architecture sketch

Status: first draft, for discussion. Nothing here is built yet.

## The idea in one paragraph

A practice app for **any instrument** that every user can shape into their own perfect tool. There are three layers of
customization: **settings** (toggles), the **builder** (users combine ready-made modules into their own tools and
routines, saved as data) and **requests** (when the modules can't do it, a user asks; a Claude agent drafts it, the
owner approves, and it becomes a new module). Approved requests make the app better for everyone, and there is
still only one codebase.

## Starting point: the guitar app (`app/`)

`app/` is the guitar app from drumhof.com/gitaar, moved here with its history. It already has most of the pieces:

| Already in the guitar app | Becomes |
|---|---|
| Items with a `kind` (`toonladder`, `akkoorden`, `noten`, songs, exercises) | **Modules** |
| The fields on an item (`{root, type, pos}`, `{chords, beats}`) | A module's **config** |
| `sections.<part>` {pin, done, tempos, ticks, best} | The **progress** the core stores for a module |
| Tempo ladder, metronome, visual metronome, time signatures | **Core**: every module can use them |
| PDFs/photos in chunks, wake lock, offline cache | **Core** |
| One data folder per Google account, invite links, access list | **Core**: accounts and sharing |
| Fretboard, chord diagrams, Karplus-Strong sound | The **fretted** instrument family |

The app is a single 3,000-line `index.html`. The plan is to split it step by step, keeping a working app at every
step, not to rewrite it in one go.

## Four building blocks

```
┌──────────────────────────────────────────────────────────────┐
│ Core: accounts, library, practice screen, tempo ladder,      │
│ metronome, timer, streak/log, files, recordings, sharing     │
├──────────────┬───────────────────────────────────────────────┤
│ Instrument   │ Modules (scale, chords, song, groove, …)      │
│ profiles     │ each: config schema + render + progress       │
│ (guitar,     ├───────────────────────────────────────────────┤
│ drums, …)    │ Items = module + config, per account          │
└──────────────┴───────────────────────────────────────────────┘
```

### 1. Core (the same for every instrument)
Sign-in, a library of the user's items, the practice screen (pin, "now practising", next/previous), the tempo ladder,
metronome (time signatures, accents, visual), timer and routines, streak and practice log, PDFs/photos, audio
recordings (as in the drum homework), sharing and invites, offline mode, and translations (the UI is Dutch now;
anything public needs at least NL + EN).

### 2. Instrument profiles (data, not code)
An instrument is a description that modules read:

```js
{ id: "guitar",  family: "fretted", strings: ["E2","A2","D3","G3","B3","E4"], frets: 22, sound: "pluck" }
{ id: "bass",    family: "fretted", strings: ["E1","A1","D2","G2"], frets: 20, sound: "pluck" }
{ id: "ukulele", family: "fretted", strings: ["G4","C4","E4","A4"], frets: 15, sound: "pluck" }
{ id: "piano",   family: "keys",    range: ["A0","C8"], sound: "piano" }
{ id: "drums",   family: "drums",   pieces: ["kick","snare","hihat","ride","crash","tom1","tom2","floor"], sound: "kit" }
{ id: "voice",   family: "voice",   range: ["C3","C5"], sound: "sine" }
```

A user can have several instruments, and changing a tuning is just a different `strings` list. Adding an instrument
from an existing family (mandolin, 7-string, banjo) needs no new code.

### 3. Modules (code, in this repo)
A module is a folder with one small, fixed interface:

```js
// modules/scale/index.js
export default {
  id: "scale",
  version: 1,
  families: ["fretted", "keys", "voice"],     // or ["*"] for every instrument
  title: { nl: "Toonladder", en: "Scale" },
  configSchema: { root: "note", scale: ["major", "minor", "pentatonic-minor", "blues", …], position: "int?" },
  defaults: (instrument) => ({ root: "A", scale: "pentatonic-minor" }),
  render(container, config, ctx) { … },      // draws the module, returns a cleanup function
};
```

`ctx` is everything a module may use: the instrument profile, `ctx.audio` (metronome, playNote, playChord),
`ctx.progress` (read/write this item's progress), `ctx.ui` (buttons, diagrams, fretboard/keyboard/drum-grid views)
and `ctx.t` (translations). **Modules never touch Firebase, sign-in or other users' data.** This keeps a module
(including one Claude wrote from a request) small, easy to review and unable to break anything outside itself.

The first modules, ported from the guitar app:

| Module | Families | From |
|---|---|---|
| `song` | all (tab/chords view for fretted, chart for drums, lead sheet for keys) | songs |
| `exercise` | all (text, PDF, photo, video link) | exercises |
| `scale` | fretted, keys, voice | `toonladder` |
| `chords` (positions / changes / progression) | fretted, keys | `akkoorden` |
| `note-finder` (find it, flash, ear training, mic) | fretted, keys | `noten` |
| `groove` (drum pattern + tempo ladder) | drums | new, comes from the drum homework |
| `rudiment` | drums | new |

### 4. Items (data, per account)
An item is a module plus a config plus progress, so the builder only ever writes data:

```js
{ module: "scale", v: 1, instrument: "guitar",
  title: "A minor pentatonic box 1",
  config: { root: "A", scale: "pentatonic-minor", position: 1 },
  progress: { pin: true, tempos: [60, 70, 80], ticks: {…}, best: … } }
```

`v` is the module version the config was made for. If a module changes its config, it ships a small `migrate(v, config)`.

## The three customization layers

**Settings**: theme, language, default tempo, which modules appear, which sections show on the home screen.

**Builder (no approval needed)**: pick a module, fill in its config, save it as an item. Combine items into
**routines** (warm-up 5 min scale → 10 min chord changes → song part with tempo ladder) and choose what the home
screen shows. A user can also describe what they want in words, and Claude turns it into an item or routine: *"a
routine that ramps the tempo by 5 BPM every 2 minutes and logs when I nail it"*. The result is only data checked
against the module's `configSchema`, so it goes live right away.

**Requests (approved by the owner)**: if no module can do it:

1. The user writes the request in the app → `requests/<id>` {uid, instrument, text, status: "new"}.
2. A Claude agent picks it up (a scheduled task, or a webhook on new requests). It first checks: *can existing
   modules do this?* If so, it replies with a ready-made item/routine and is done.
3. If not, it writes a short spec and a pull request with a new module (or an extra option on an existing one), plus
   tests. Status → "waiting for approval", and the owner gets a notification.
4. The owner reviews and merges or declines. On merge the app is deployed; status → "ready", and the user sees it.
5. Each module has `visibility`: `public` (in the builder for everyone, the default) or `private` with a list of
   uids. A private module is "account linked", but its code still lives in this repo and is reviewed and tested
   like everything else.

Safety rules for the agent: request text is untrusted input (anyone can type anything), so the agent can only open
a pull request, never merge or deploy. It works only inside `modules/`, and CI checks that a module imports nothing
outside `ctx`.

## Data (new Firebase project, separate from drumhof)

```
users/<uid>                 {name, lang, instruments: [...], settings, days: [...]}
users/<uid>/items/<id>      {module, v, instrument, title, config, progress}
users/<uid>/routines/<id>   {title, steps: [{item, minutes}]}
users/<uid>/files/<id>      + /chunks/<n>       (as now)
requests/<id>               {uid, instrument, text, status, reply, module?, pr?}
modules/<id>                {visibility, users: [uid]}   (only for private modules)
```

Moving existing guitar users: a one-time script copies `gitaar/<uid>/songs/*` to `users/<uid>/items/*` (`kind` →
`module`, fields → `config`, `sections` → `progress`). Until that is done, `app/` keeps working on the drumhof project.

## Tech choices (proposal)

- **Plain JavaScript ES modules, no build step**, like now, hosted on GitHub Pages. Each module is its own file and
  loads only when it's used. A build tool (Vite) can come later if it's needed.
- **Firebase** (Auth + Firestore) as now, in a new project with its own rules and quota.
- **Sound**: one `ctx.audio` with engines per family: pluck (Karplus-Strong, already there), piano (samples), drum
  kit (samples), sine/voice.
- **Tests**: per module, a test that renders every config in its `defaults` and examples without errors. CI runs it
  on every pull request, which matters most for Claude-written modules.

## Order of work

1. **Now**: `app/` here, unchanged; this sketch.
2. **Make `app/` standalone**: own copy of the Firebase config (now `../huiswerk/firebase-config.js`), own URL, scope
   and service worker. Still the drumhof Firebase project.
3. **Split out the core**: helpers, store, audio and metronome into `core/` files. The app looks the same.
4. **First modules**: `scale` and `chords` behind the module interface, reading the instrument profile, so they
   already work for bass and ukulele.
5. **Second family**: drums (`groove`, `rudiment`) or keys, to prove the design isn't guitar-shaped.
6. **Builder + routines.**
7. **New Firebase project, migration, open sign-up.**
8. **Request flow** with the Claude agent.

## Open questions

- Name and domain (working name: practice-app; tagline *"Practice doesn't make perfect. Perfect practice does."*).
- Free vs paid: is the builder free and requests paid, or are there request limits?
- Copyright: songs stay "bring your own tab" plus links, as now. A public app can't ship copyrighted lyrics or tabs.
- Does the drum homework (teacher → students) become a module/feature here, or stay on drumhof?
