# Request agent ("Mis je iets?")

Users describe in the app what they're missing. This folder answers those requests with Claude, and builds new
modules when you approve them. Nothing reaches the app without a check, and nothing is merged without you.

```
app: "Mis je iets?" ──► gitaar/<uid>/requests/<id>  (status "new", in the user's own Firestore folder)
                              │
        every hour: requests-triage.yml → triage.mjs → Claude (claude-opus-5-5, structured JSON answer)
                              │
   ┌──────────────┬──────────┴───────────┬─────────────────────────────┐
 "item"        "routine"             "module"                  "question" / "decline"
 checked by    checked: only the     GitHub issue (label        just a reply
 lib.mjs →     user's own items  →   "request") with Claude's
 user taps ➕   user taps ➕          spec, status "waiting"
                                        │
                     you add the label "approved"  (or close as not planned → "declined")
                                        │
        request-build.yml: Claude Code builds it in app/ only → check.mjs → pull request "Closes #n"
                                        │
                     you review and merge  →  request-status.yml → status "ready"
```

## Files

- `lib.mjs`: what Claude is told (the app's modules and their allowed values, read from the app's own code), the
  JSON shape of its answer, and the checks on that answer (`validateItem`, `validateRoutine`, `decide`).
- `triage.mjs`: the hourly run (Firestore ↔ Claude ↔ GitHub). Limits (`LIMITS`): **10 calls to Claude per month
  in total** (counted in Firestore `agentUsage/<YYYY-MM>`; over it, requests wait until next month), 3 per user per
  30 days (the app says so too; then "limit"), 10 per run, 3 attempts per request (then "error").
- `status.mjs`: `node status.mjs <issue> building|ready|declined`, used by the workflows.
- `check.mjs`: run before a build becomes a pull request: only files in `app/` changed, everything parses, every
  import exists. Also part of the tests.
- `test/`: `npm test` (no network, no database, no Claude: everything is faked). Runs in `agent-tests.yml`.

## Set it up (once)

1. **Claude API key**: create one at console.anthropic.com → API keys. In GitHub: *practice-app → Settings →
   Secrets and variables → Actions → New repository secret*, name `ANTHROPIC_API_KEY`.
2. **Firebase admin key**: Firebase console → *Project settings → Service accounts → Generate new private key*.
   Paste the whole JSON file as the secret `FIREBASE_SERVICE_ACCOUNT`.
   ⚠️ This key can read and write **everything** in that Firebase project. Today that's the drumhof project, with
   your students' homework and your bookkeeping. GitHub keeps secrets safe, and the workflows only give the key to
   the steps that need it (never to the step where Claude writes code), but the clean way is a separate Firebase
   project for the practice app first.
3. **Let Actions open pull requests**: *Settings → Actions → General → Workflow permissions* → tick
   "Allow GitHub Actions to create and approve pull requests".
4. **Try it**: send a request in the app (signed in, not the demo), then *Actions → Requests · answer → Run workflow*.
   The answer shows up in the app under "Mis je iets?".

Without the secrets the workflows do nothing (they say so in the log).

## Approving and building

- An issue with label `request` = something that must be built. Read Claude's spec.
- **Build it**: add the label `approved` (create it the first time). Claude Code builds it as a pull request
  `request-<n>`. Pull requests made by a workflow don't start other workflows, so the tests don't run on it by
  themselves: run them, or try the app from that branch.
- **Not**: close the issue as *not planned*. The user sees "not built".
- **Merge** the pull request when you're happy: the user sees "ready". Close it without merging if not.

## Costs (rough estimates)

- Answering a request: about 3,000 tokens in and 1,000 to 4,000 out (thinking included) on Claude Opus 5.5
  ($4 / $20 per million tokens): **about $0.03 to $0.10 per request**.
- Building a module: a Claude Code session that reads a part of the app and writes a module: **roughly $0.50 to $3
  per module**, depending on the size.
- **Budget: about $1 a month.** `LIMITS.perMonth` = 10 calls, at most ~$0.10 each. Raise it when you want more.
- Also set a **spend limit** in the Anthropic console (*Settings → Limits*): a hard stop, whatever the code does.
- Check the real costs in the console after the first few requests. Runs without new requests cost nothing.

## Safety

- The request text is data, not instructions: Claude is told so, it can only answer in a fixed JSON shape, and
  that answer is checked against what the app allows before it's written. An item or routine can only change the
  user's own account, and only when they tap ➕.
- Claude never sees the user's name, e-mail or id: only the text, the instrument, the language and the titles of
  their own items.
- Building happens only after your approval, only in `app/` (checked by `check.mjs`), with a limited set of tools,
  and ends as a pull request you review. Nothing is merged or deployed automatically.
- The issue has Claude's spec, not the user. The repository is public, so the spec is too: the form in the app
  says so.
