# Moving the guitar users from drumhof.com/gitaar to Practime

One-time: copies everyone's guitar data from the drumhof Firebase project (drumhof-a1836) to Practime
(practice-app-503d7). `gitaar.mjs` explains the details; it never deletes or overwrites anything, so the old data
stays as a backup and running it twice is harmless.

1. **Secret** `DRUMHOF_SERVICE_ACCOUNT` (GitHub → practice-app → Settings → Secrets and variables → Actions):
   Firebase console → project **drumhof-a1836** → ⚙️ Project settings → Service accounts → Generate new private key →
   paste the whole JSON file as the secret, then delete the file. (`FIREBASE_SERVICE_ACCOUNT`, for Practime, is already there.)
2. **Dry run**: Actions → "Move guitar users" → Run workflow → mode `dry-run`. The log lists per user (e-mail masked)
   what would be copied and what is skipped. Nothing is written.
3. **Copy**: the same with mode `copy`.
4. Check on practime.app, then drumhof.com/gitaar is switched to a forwarding page (in the drumhof-site repo).
5. Afterwards the secret `DRUMHOF_SERVICE_ACCOUNT` can be deleted again.

# Moving drum homework students (drumhof.com/huiswerk) to Practime

`students.mjs`, workflow "Move drum students". Moves one or a few students at a time; it only **reads** the drum
homework, so the old page keeps working (a student can keep using it until they switch).

1. Secret `DRUMHOF_SERVICE_ACCOUNT` (see above; add it again if it was deleted after the guitar move).
2. Actions → **Move drum students** → Run workflow → students: their old codes (e.g. `ben`, or `casper, clea`), or
   `all` for everyone in the drum homework → mode **dry-run**. The log shows per student what would be copied and notes on anything that didn't fit.
3. The same with **copy**. Running it again adds only what is missing.
4. In Practime → 👩‍🏫 the student is there (with their homework, ticks, messages). Send them their link (Link); they
   sign in once (Google or e-mail) and their old practice days join their streak.
5. Tell them to use Practime from now on; ticks they make in the old page afterwards are not copied (run it again
   to pick up new messages or homework from the old page).

# Copying your practice data to another Practime account

`account.mjs`, workflow "Copy practice data to another account". Copies one person's own practice list (songs,
exercises, routines, files, streak days, instruments) from one Practime account to another, e.g. from the teacher
account to a personal one. The old account isn't changed. Teacher things (students, homework, ledger) aren't copied.
Neither are reminders (turn them on again in the new account) and "Mis je iets?" requests.

1. Sign in once on practime.app with the new account (the workflow needs it to exist; it gives it app access).
2. Actions → "Copy practice data to another account" → Run workflow → both e-mail addresses, mode `dry-run`.
   The log says what would be copied (addresses masked).
3. The same with mode `copy`, then reload the app in the new account.
