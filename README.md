# practice-app (placeholder name: Perfecting Practice)

*Practice doesn't make perfect. Perfect practice does.*

A practice app for any instrument that every user can shape into their own tool: ready-made modules, a builder to
combine them, and a request flow where a Claude agent builds what's missing (after approval).

- Live at **https://practime.app** (GitHub Pages via `.github/workflows/pages.yml`: the `app/` folder is the site root;
  old `…github.io/practice-app/app/` links are forwarded).
- `app/`: the guitar practice app, moved here from drumhof-site (`gitaar/`) with its full history. Runs on its own
  from any folder (`index.html` at the root redirects to it). Still uses the drumhof Firebase project, so the same
  Google account sees the same songs. drumhof.com/gitaar is unchanged and stays the live version for now.
- **Teachers and students** (`app/core/homework.js`, `app/screens/teacher.js`, `app/screens/homework.js`): a teacher
  (the owner, or an account in `teachers/`) adds students under 👩‍🏫, sends each one a link with a random id
  (`?leerling=…`), and gives homework made of Practime items (any module) or free exercises. The student signs in once
  with the link; the homework shows at the top of their app and their ticks and practice days go back to the teacher.
  Teacher: student cards (since last lesson, 14 days), bookkeeping (rate, lessons, payments, overview, CSV: teacher
  only, `app/core/ledger.js`) and writing homework in Drumsheet (`app/screens/write.js`, needs practime.app in
  Drumsheet's `js/hostMessages.js`).
  Lessons from Google Calendar (`app/core/calendar.js`): week overview, next lesson per student, plan / cancel;
  needs the Google Calendar API switched on in the Google Cloud project practice-app-503d7.
  Under each exercise the student can ask a question or send an audio recording (≤ 60 s) and the teacher answers
  (`app/screens/messages.js`); unread ones are marked on both sides.
  Data in `students/<id>` (+ `homework/`, `progress/`, `messages/`, `clips/`); rules in `firestore.rules`.
- `docs/architecture.md`: the plan: core, modules, items, the three customization
  layers, data model and order of work.
- `agent/`: the request agent ("Mis je iets?" in the app): Claude answers requests with a ready-made item or
  routine, or writes a spec that is built as a pull request after the owner approves. Setup and costs:
  `agent/README.md`. Workflows in `.github/workflows/`.
