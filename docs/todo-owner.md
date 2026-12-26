# To do: things only Ben can do

Things Claude can't do from a session: consoles, accounts, legal details, decisions. Tick them off here (`[x]`), or
delete a line once it's done. Newest at the bottom of each list.

## Before inviting teachers (pilot)

- [x] **Firestore rules**: published by GitHub since 2026-12-26, whenever `firestore.rules` changes on main
      (`.github/workflows/firestore-rules.yml`; the rules from before are kept on the run). No more pasting.
- [x] **Publish the Firestore rules**: copy all of `firestore.rules` → Firebase console → project practice-app-503d7 →
      Firestore Database → Rules → Publish. Needed for "Account verwijderen" (delete account); without it the delete
      stops halfway with a permission error, and 📊 Pilotcijfers (⚙︎ → Delen) stays empty.
      **Publish again after 2026-12-07**: the new rules open sign-in to everyone (until then, a new account sees
      "no access yet").
- [ ] **Privacy page details** (`app/privacy/index.html`, all languages; also the footer of `app/leraren/index.html`): check "Ben (Drumhof), Gent". Add your
      full name or company name and address.
- [x] **Contact address**: hello@practime.app (Porkbun forwards it to your Gmail; Gmail sends as it via "Send mail
      as"), in `CONTACT` (`app/core/brand.js`), the privacy page and /leraren/. Your login (the owner check in
      `app/core/store.js`, `firestore.rules`, `agent/triage.mjs`) stays drumhof.gent@gmail.com.
- [ ] **Spend limit** in the Anthropic console (Settings → Limits), for the request agent.
- [ ] **Budget alert** in Google Cloud (project practice-app-503d7 → Billing → Budgets & alerts), for Firestore.
- [ ] **Check the French** (`app/core/i18n-fr.js`) with a French-speaking teacher or friend: Claude translated it;
      music words and tone (vous / tu) are worth a native check. The app says "tu" to players, like the Dutch "je".
- [ ] **Check the Spanish and German** (`app/core/i18n-es.js`, `app/core/i18n-de.js`) the same way: Claude translated
      them (informal tú / du; "profe"/"Lehrkraft"). Worth a native read before you invite Spanish or German speakers.
      German uses de-BE dates (Belgium's German-speaking community); say if you'd rather have de-DE.
      Music terms were compared with sources in December 2026 (Griffbrett, polirritmia). German notes: B by default, H is a
      choice under ⚙︎ → Nootnamen.
- [ ] **Have a musician who speaks it read the app once** in every language added since December 2026: Portuguese, Italian, Polish,
      Russian, Arabic, Turkish, Indonesian, Ukrainian, Japanese, Korean, Chinese, Swedish, Danish, Norwegian, Finnish, Czech, Romanian,
      Hungarian and Greek (⚙︎ → Taal, and practime.app/pt/, /ja/, /tr/… with their /leraren/, /scholen/ and /privacy/#…): Claude wrote all of it. Terms to look at
      first: tempo-trap, sticking, rudiment, "Nu oefenen", and in Arabic كورد (or تآلف) and غروف.
- [x] **Publish `firestore.rules`** again: a library item can now be translated into any language, so a new language needs no new rules.
- [x] **Note names in French**: do ré mi is the default in French and Spanish (and for Italian, Portuguese, Arabic…
      browsers), and a choice for everyone under ⚙︎ → Nootnamen. Chords (Am, G7) and tabs stay letters.
- [ ] **Read the teacher page** (practime.app/leraren/): it promises a free pilot of about six weeks, that students
      never pay, and that pilot teachers get 6 months free after launch. Keep track of who took part (the teachers
      list in ⚙︎ → Delen), so you can honour that when payments start.
- [ ] **Google Search Console** (search.google.com/search-console): add the domain practime.app (Google gives you a
      TXT record to add at your domain registrar), then under Sitemaps submit `sitemap.xml`. Google then lists the
      site within days to weeks, and you see what people search for to find it. (Do this after the merge that removes
      "noindex" from the home page.)
- [ ] **Pick 3–5 pilot teachers** (different instruments): first send the teacher page (⚙︎ → Delen → 📤 Uitleg voor
      leraren); whoever says yes gets a teacher link (⚙︎ → Delen → Leraren).

- [x] **Publish the Firestore rules again (teachers signing up themselves, 2026-12-09)**: copy all of `firestore.rules`
      → Firebase console → Firestore Database → Rules → Publish. Until then "Ik doe mee" on /leraren/ ends in an error
      for new teachers (existing teachers and teacher links keep working either way). The same publish also turns on
      translating library items (🌐 Vertalingen on an item) and the per-student numbers on 📊 Pilotcijfers (practice
      days, newest homework ticked); until then those apps quietly keep sending weeks only. The rules tests pass
      (`cd rules-test && npm install && npm test`).
- [ ] **Translated drum library**: put 20–30 good drum items on Bewezen (or ask your pilot teachers to) and give each
      a title and description in the other languages with 🌐 Vertalingen on the item. They show in the app and on
      the public pages (practime.app/en/library/… after the next deploy) in the visitor's language.
- [x] **Practime e-mail address**: hello@practime.app, done 2026-12-09 (see "Contact address" above).

- [ ] **Google Calendar for every teacher (2026-12-19)**: lessons now live in the app's own agenda; syncing with
      Google Calendar is optional. For a teacher to sync with *any* Google account (also one who signs in with
      e-mail, or wants a school account), the app needs this project's Google client ID:
      1. ~~Web client ID into `googleClientId` in `app/firebase-config.js`~~: done 2026-12-19.
      2. Google Cloud console (project practice-app-503d7) → APIs & Services → Credentials → that same web client →
         Authorized JavaScript origins: add `https://practime.app`.
      3. Google Cloud → APIs & Services → OAuth consent screen (Google Auth Platform → Audience): if it says
         "Testing", only the test users listed there can connect a calendar; everyone else gets "access blocked".
         Either add each teacher's Google address as a test user, or press "Publish app". Calendar access is a
         "sensitive" scope: until Google verifies the app, teachers see a "Google hasn't verified this app"
         warning they can click through (Advanced → Go to …), and there's a cap of 100 users.
      4. Check that the Google Calendar API is switched on (APIs & Services → Library → Google Calendar API).
      Without step 1, syncing works only for teachers who sign in to Practime with Google, with that same account.
- [ ] **Google verification for Calendar access** (before schools sync with Google Calendar): the checklist, the text to
      paste and what to show in the demo video are in `docs/google-verification.md`.

## Before teachers pay

- [ ] **Enterprise number (KBO/BCE)** and VAT status; put them on the privacy page (and later the terms).
- [ ] **Payment provider**: Paddle or Lemon Squeezy (they handle EU VAT as merchant of record) or Stripe.
- [ ] **Price**: e.g. free up to 3 students or a 30-day trial, then a flat monthly price (€8–12).
- [ ] **Terms of use** (algemene voorwaarden), with the price and how to cancel.
