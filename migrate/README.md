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
