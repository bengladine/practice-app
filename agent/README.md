# Request agent ("Mis je iets?")

Users describe in the app what they're missing. This folder answers those requests with Claude. What needs building
becomes a GitHub issue that you build yourself, with Claude Code in a session.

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
             + the idea on the ideas board in the app (waiting for your approval; others vote once you approve)
                                        │
             you build it with Claude Code: pull request "Closes #n"  (or close as not planned → "declined")
                                        │
                     merged → issue closed → request-status.yml → status "ready"
```

## Files

- `lib.mjs`: what Claude is told (the app's modules and their allowed values, read from the app's own code), the
  JSON shape of its answer, and the checks on that answer (`validateItem`, `validateRoutine`, `decide`).
- `triage.mjs`: the hourly run (Firestore ↔ Claude ↔ GitHub). Limits (`LIMITS`): **10 calls to Claude per month
  in total** (counted in Firestore `agentUsage/<YYYY-MM>`; over it, requests wait until next month), 3 per user per
  30 days (the app says so too; then "limit"), 10 per run, 3 attempts per request (then "error").
- `status.mjs`: `node status.mjs <issue> building|ready|declined`, used by request-status.yml.
- `translate-library.mjs`: the weekly library translations (see below).
- `check.mjs`: every app file parses and every import exists (also part of the tests).
- `test/`: `npm test` (no network, no database, no Claude: everything is faked). Runs in `agent-tests.yml`.

## Library translations

Every exercise in the library gets its title and explanation in Dutch, English, Spanish, Brazilian Portuguese, French,
German and Italian (`TARGETS` in `translate-library.mjs`; add a language there). No Claude API key and no API costs: a
scheduled Claude Code session on the owner's own account does it once a week.

```
weekly session: TRANSLATE.md → list → writes translations.json → check → pushes branch claude/translations-<date>
      └─► library-translations.yml: checks it again, saves it in Firestore, deletes the branch
            └─► the nightly build (pages.yml) makes the pages
```

- Only what's new or changed is translated. One you changed yourself (🌐 Vertalingen in the app) is never overwritten;
  empty it there to have it made again.
- The exercises were written by strangers: the session treats them as text only, and the workflow runs main's code on
  the file, which can only add translations of the right length, without new links.

## Set it up (once)

1. **Claude API key**: create one at console.anthropic.com → API keys. In GitHub: *practice-app → Settings →
   Secrets and variables → Actions → New repository secret*, name `ANTHROPIC_API_KEY`.
2. **Firebase admin key**: Firebase console → project *practice-app-503d7* → *Project settings → Service accounts →
   Generate new private key*. Paste the whole JSON file as the secret `FIREBASE_SERVICE_ACCOUNT`, then delete the file.
   This key can read and write everything in that project (only the practice app's data, nothing of drumhof.com).
3. **Try it**: send a request in the app (signed in, not the demo), then *Actions → Requests · answer → Run workflow*.
   The answer shows up in the app under "Mis je iets?".

Without the secrets the workflows do nothing (they say so in the log).

## Building a request

- An issue with label `request` = something that must be built. Read Claude's spec.
- **Build it**: in a Claude Code session ("build issue #5"), as a pull request with `Closes #5`. Merging closes the
  issue: the user sees "ready".
- **Not**: close the issue as *not planned*. The user sees "not built".

## Costs (rough estimates)

- Answering a request: about 3,000 tokens in and 1,000 to 4,000 out (thinking included) on Claude Opus 5.5
  ($4 / $20 per million tokens): **about $0.03 to $0.10 per request**.
- **Budget: about $1 a month.** `LIMITS.perMonth` = 10 calls, at most ~$0.10 each. Raise it when you want more.
- Also set a **spend limit** in the Anthropic console (*Settings → Limits*): a hard stop, whatever the code does.
- Check the real costs in the console after the first few requests. Runs without new requests cost nothing.

## Safety

- The request text is data, not instructions: Claude is told so, it can only answer in a fixed JSON shape, and
  that answer is checked against what the app allows before it's written. An item or routine can only change the
  user's own account, and only when they tap ➕.
- Claude never sees the user's name, e-mail or id: only the text, the instrument, the language and the titles of
  their own items.
- Building happens only when you decide to, in a session with you, as a pull request.
- The issue has Claude's spec, not the user. The repository is public, so the spec is too: the form in the app
  says so.
