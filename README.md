# practice-app (placeholder name: Perfecting Practice)

*Practice doesn't make perfect. Perfect practice does.*

A practice app for any instrument that every user can shape into their own tool: ready-made modules, a builder to
combine them, and a request flow where a Claude agent builds what's missing (after approval).

- Live at **https://practime.app** (GitHub Pages via `.github/workflows/pages.yml`: the `app/` folder is the site root;
  old `…github.io/practice-app/app/` links are forwarded).
- `app/`: the practice app (it started as the guitar app on drumhof-site, `gitaar/`, and kept its history). Runs on
  its own from any folder (`index.html` at the root redirects to it). Its own Firebase project is
  **practice-app-503d7** (`app/firebase-config.js`, rules in `firestore.rules`); `migrate/` copies the old
  drumhof.com/gitaar users over once. Dutch, English, French, Spanish and German (`app/core/i18n*.js`).
- **Teachers and students** (`app/core/homework.js`, `app/screens/teacher.js`, `app/screens/homework.js`): a teacher
  (the owner, or an account in `teachers/`) adds students under 👩‍🏫, sends each one a link with a random id
  (`?leerling=…`), and gives homework made of Practime items (any module) or free exercises. The student signs in once
  with the link; the homework shows at the top of their app and their ticks and practice days go back to the teacher.
  Teacher: student cards (since last lesson, 14 days), "👀 Bekijk" on a student's page (`#/leraar/<sid>/bekijk`,
  `app/screens/preview.js`: the homework as the student sees it; tap an exercise for its practice screen read-only, with the
  conversation to answer; in the lesson "✓ Kan het" / "↻ Nog niet" per exercise, only the teacher sees it, and "+ Huiswerk"
  offers the "nog niet" ones to tick and give again); a homework can carry a **routine** (steps: its exercises or free ones, with
  minutes; the student runs it with the normal routine timer, `#/routine/hw~<sid>~<hid>/<n>`), and the teacher sets
  **goals** for a student (🎯 Doel, `app/screens/teacher-goals.js`: one exercise, from/to tempo, by a date, milestones
  and "on schedule", shown above the student's homework), bookkeeping (rate, lessons, payments, overview, CSV: teacher
  only, `app/core/ledger.js`) and writing homework in Drumsheet (`app/screens/write.js`, needs practime.app in
  Drumsheet's `js/hostMessages.js`).
  The agenda (`app/core/calendar.js`): lessons live in the app (`gitaar/<uid>/agenda/<id>`), with a week overview,
  next lesson per student, plan (once or weekly) / change / delete, and other appointments. Syncing with Google
  Calendar is optional ("Synchroniseren met Google Agenda", any Google account when `googleClientId` in
  `app/firebase-config.js` is set): every change then goes to that account's primary calendar, changes made while
  Google's one-hour key is gone wait and go with the next save or "Synchroniseren", and lessons moved or deleted in
  Google come back. Needs the Google Calendar API switched on in the Google Cloud project practice-app-503d7.
  Under each exercise the student can send a message ("Bericht sturen"), with an audio recording (≤ 60 s) added if they like, and the teacher answers
  (`app/screens/messages.js`); unread ones are marked on both sides.
  Data in `students/<id>` (+ `homework/`, `progress/`, `messages/`, `clips/`); rules in `firestore.rules`.
- **End date on an exercise** (`app/core/due.js`, `app/screens/due.js`): any exercise or song can get an end date and
  practice days in its own form ("Einddatum"; on the item: `due`, `dueFrom`, `dueDays`). "Nu oefenen" shows the date and
  a thin bar with the time left (orange when it's close or you're behind), the practice screen the day each tempo step is
  due, the streak card what's planned today. Each part keeps the days it was practised (`sections.<part>.prac`, last 60),
  shown as "4 d" once it's 3 days ago. This replaced "Doel stellen" in the + menu; goals made before
  (`app/screens/goals.js`) still show and can be edited.
- **Privacy and your data** (`app/privacy/`, `app/core/erase.js`, Account sheet in `app/screens/account.js`): the
  privacy notice at practime.app/privacy/ (Dutch, English, French, Spanish, German; GDPR, Belgian DPA, digital consent from 13).
  Everyone can download their data (one JSON file) and delete their account themselves: their folder, what they shared
  in the library, their part of a teacher's entry (the entry is marked `student: "left"`, so the link can't be reused),
  as a teacher their students' entries, their access, this device's storage, and the sign-in account. The owner's
  account can't be deleted from the app. "Meld een probleem" opens an e-mail to `CONTACT` (`app/core/brand.js`).
- `docs/architecture.md`: the plan: core, modules, items, the three customization
  layers, data model and order of work.
- `agent/`: the request agent ("Mis je iets?" in the app): Claude answers requests with a ready-made item or
  routine, or writes a spec that is built as a pull request after the owner approves. Setup and costs:
  `agent/README.md`. Workflows in `.github/workflows/`.
