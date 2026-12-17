# Practice reminders (push notifications)

Under ⚙︎ Instellingen › Meldingen a user turns on **Meldingen op dit toestel**, then picks per kind (saved on the device
doc `gitaar/<uid>/devices/<id>`):

| Switch | Who sees it | When turned on | Field |
|---|---|---|---|
| Herinnering om te oefenen (+ time) | everyone | on, 18:00 | `hour`/`minute` (-1 = off) |
| Berichten | teachers and students | on | `msgs` (missing = on) |
| Nieuw huiswerk | students | on | `hw` (missing = on) |
| Nieuw in de bibliotheek (new + reported items) | the owner | **off** | `lib` (missing = off) |

Turning every switch off unsubscribes the device (the same as the top switch). Devices saved before these switches
existed keep what they had (`hour`, messages and homework on); only the library is off until the owner turns it on.

- Practice: on days without a tick, "🔥 Al geoefend vandaag?" / "🔥 Practised yet today?" from that time (sent at
  the next run, up to 3 h later).
- App side: `app/core/remind.js` (the switches, subscription), `app/sw.js` (shows it), `app/push-config.js` (public
  key). iPhone: only from the home-screen app (iOS 16.4+); the app says so.
- **Teachers and students**: a student gets new homework, and exercises added to a homework they already had (once the
  teacher stopped editing it for 10 min), and the teacher's replies; the teacher gets the students' questions and
  recordings. Tapping one opens the exercise or the student. State in `pushState/main`.
- Sending: `push/send.mjs`, run by `.github/workflows/push.yml`. No rules change needed: devices live in the user's own folder.

## Setup (once)

1. **Secrets** (GitHub → practice-app → Settings → Secrets and variables → Actions):
   - `VAPID_PRIVATE`: the private push key (given to Ben separately; never commit it).
   - `FIREBASE_SERVICE_ACCOUNT`: already there if the request agent is set up (see `agent/README.md`); same key.
2. **cron-job.org** (GitHub runs the schedule only every few hours): a second cronjob, same as the drumhof one, with
   URL `https://api.github.com/repos/bengladine/practice-app/actions/workflows/push.yml/dispatches`, every 15 minutes,
   POST, headers `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`,
   `Content-Type: application/json`, body `{"ref":"main"}`. The token needs **Actions: Read and write** on practice-app
   (edit the existing fine-grained token and add the repo). Test run → **204**.
3. Check: GitHub → Actions → "Practice reminders" → a run → step "Send" prints `Done: … sent`.
