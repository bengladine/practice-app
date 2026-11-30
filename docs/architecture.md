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
| Fretboard, chord diagrams, Karplus-Strong sound | Shared **guitar** views and sound |

The app is a single 3,000-line `index.html`. The plan is to split it step by step, keeping a working app at every
step, not to rewrite it in one go.

## Building blocks

```
┌──────────────────────────────────────────────────────────────┐
│ Core: accounts, library, practice screen, tempo ladder,      │
│ metronome, timer, streak/log, files, recordings, sharing     │
├──────────────────────────────────────────────────────────────┤
│ Modules (scale, chords, song, …)                             │
│ each: config schema + render + progress                      │
├──────────────────────────────────────────────────────────────┤
│ Items = module + config, per account                         │
└──────────────────────────────────────────────────────────────┘
```

### 1. Core (the same for every instrument)
Sign-in, a library of the user's items, the practice screen (pin, "now practising", next/previous), the tempo ladder,
metronome (time signatures, accents, visual), timer and routines, streak and practice log, PDFs/photos, audio
recordings (as in the drum homework), sharing and invites, offline mode, and translations (the UI is Dutch now;
anything public needs at least NL + EN).

### 2. Instruments: just guitar for now
There is one instrument, **guitar**. Tuning (standard, drop D, open G, …) and capo are **options**, set per song or
item, as the app already does. They are not separate instruments.

The only rule for now: **don't hard-code "6 strings, EADGBE"** in new code. Read the strings from the tuning setting,
so the fretboard, scales and chord shapes stay correct in drop D or open G. That small habit is also what makes
bass or ukulele cheap to add later. A real instrument system (what drums or piano need) gets designed **when the
second instrument is actually built**, based on what it turns out to need, not guessed now.

### 3. Modules (code, in this repo)
A module is one file with one small, fixed interface. This is what's built now (`app/modules/index.js`):

```js
const scaleModule = {
  id: "scale", kind: "toonladder",              // kind = what's stored in the item
  addLabel: "🎼 Toonladder oefenen", formName: "toonladder", icon: "🎼", kicker: () => "Toonladder",
  unit: "bpm",                                  // or "s" when the ladder counts seconds
  title(config) { … },                          // the item's title
  practice(item, part) { … },                   // → { cards, play(bpm, button), playLabel, hint }
  preview(item) { … },                          // shown in the item's row on the list
  form(item, preview) { … },                    // → { content, read() → config or null }
  defaultTempos(item) { … }, onEdit(old, config) { … }   // optional
};
```

Later additions to this interface, when they're needed: a `configSchema` (so Claude/the builder can make items
without the form), a `version` + `migrate`, and translations.

`ctx` is everything a module may use: the current tuning, `ctx.audio` (metronome, playNote, playChord),
`ctx.progress` (read/write this item's progress), `ctx.ui` (buttons, diagrams, fretboard/keyboard/drum-grid views)
and `ctx.t` (translations). **Modules never touch Firebase, sign-in or other users' data.** This keeps a module
(including one Claude wrote from a request) small, easy to review and unable to break anything outside itself.

The first modules, ported from the guitar app:

| Module | From |
|---|---|
| `song` | songs |
| `exercise` (text, PDF, photo, video link) | exercises |
| `scale` | `toonladder` |
| `chords` (positions / changes / progression) | `akkoorden` |
| `note-finder` (find it, flash, ear training, mic) | `noten` |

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
3. If not, it writes a short spec as a GitHub issue. Status → "waiting for approval".
4. The owner decides, and builds it together with Claude Code in a session (an automatic build by an agent was tried
   and dropped: modules this central deserve a hands-on design). Merged with "Closes #n" → status "ready";
   closed as not planned → "declined".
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
`module`, fields → `config`, `sections` → `progress`). Since 2026-11-30 `app/` runs on its own Firebase project (practice-app-503d7), still with the `gitaar/<uid>` layout.

## Tech choices (proposal)

- **Plain JavaScript ES modules, no build step**, like now, hosted on GitHub Pages. Each module is its own file and
  loads only when it's used. A build tool (Vite) can come later if it's needed.
- **Firebase** (Auth + Firestore) in its own project, practice-app-503d7 (rules: `firestore.rules`).
- **Sound**: one `ctx.audio` (Karplus-Strong pluck, already there). Other sounds come with other instruments.
- **Tests**: per module, a test that renders every config in its `defaults` and examples without errors. CI runs it
  on every pull request, which matters most for Claude-written modules.

## Order of work

1. **Now**: `app/` here, unchanged; this sketch.
2. **Done: make `app/` standalone**: own copy of the Firebase config (now `../huiswerk/firebase-config.js`), own URL, scope
   and service worker. Still the drumhof Firebase project.
3. **Done: split out the core**: helpers, store, audio and metronome into `core/` files. The app looks the same.
4. **Done: first modules**: `scale`, `chords` and `note-finder` behind the module interface; scales and note games
   follow the tuning (drop D, open G, …).
5. **Second instrument, started: drums.** A `groove` module played and written in Drumsheet (embedded, so the GPL
   code stays a separate program). Next for drums: rudiments, and Drumsheet telling the app when it plays/stops.
6. **Builder + routines.** Routines are done (your own session from your items, with a timer per step). Still to do: Claude
   turning a description into an item or routine, and choosing what the home screen shows.
7. **New Firebase project, migration, open sign-up.**
8. **Done (needs the keys, see agent/README.md): request flow** with the Claude agent: answers from existing modules
   right away, new modules as a pull request after approval.

## Open questions

- Name and domain (working name: practice-app; tagline *"Practice doesn't make perfect. Perfect practice does."*).
- Free vs paid. Current idea: **free for players** (to get users), **teachers pay** to use it with their students.
  Keep a teacher → student link possible in the data model, but don't build it yet. Note that requests cost money
  (each one is a Claude run), so even in a free app they probably need a monthly limit.
- Copyright: songs stay "bring your own tab" plus links, as now. A public app can't ship copyrighted lyrics or tabs.
- The drum homework **stays on drumhof**. It works and students use it. Once this app has a teacher feature that
  can do everything it does, moving it can be reconsidered.
