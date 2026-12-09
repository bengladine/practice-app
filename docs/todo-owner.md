# To do: things only Ben can do

Things Claude can't do from a session: consoles, accounts, legal details, decisions. Tick them off here (`[x]`), or
delete a line once it's done. Newest at the bottom of each list.

## Before inviting teachers (pilot)

- [ ] **Publish the Firestore rules**: copy all of `firestore.rules` → Firebase console → project practice-app-503d7 →
      Firestore Database → Rules → Publish. Needed for "Account verwijderen" (delete account); without it the delete
      stops halfway with a permission error, and 📊 Pilotcijfers (⚙︎ → Delen) stays empty.
      **Publish again after 2026-12-07**: the new rules open sign-in to everyone (until then, a new account sees
      "no access yet").
- [ ] **Privacy page details** (`app/privacy/index.html`, all five languages; also the footer of `app/leraren/index.html`): check "Ben (Drumhof), Gent". Add your
      full name or company name and address.
- [ ] **Contact address**: drumhof.gent@gmail.com is used for problem reports and privacy questions. If you want e.g.
      hello@practime.app instead: change `CONTACT` in `app/core/brand.js` and the address on the privacy page.
- [ ] **Spend limit** in the Anthropic console (Settings → Limits), for the request agent.
- [ ] **Budget alert** in Google Cloud (project practice-app-503d7 → Billing → Budgets & alerts), for Firestore.
- [ ] **Check the French** (`app/core/i18n-fr.js`) with a French-speaking teacher or friend: Claude translated it;
      music words and tone (vous / tu) are worth a native check. The app says "tu" to players, like the Dutch "je".
- [ ] **Check the Spanish and German** (`app/core/i18n-es.js`, `app/core/i18n-de.js`) the same way: Claude translated
      them (informal tú / du; "profe"/"Lehrkraft"). Worth a native read before you invite Spanish or German speakers.
      German uses de-BE dates (Belgium's German-speaking community); say if you'd rather have de-DE.
- [ ] **Note names in French**: the app shows C D E F G A B everywhere (also in French), like chord charts and tabs.
      Classically trained French speakers say do ré mi. Decide whether that matters for your pilot teachers; switching
      is a bigger change (Claude can do it in a session).
- [ ] **Read the teacher page** (practime.app/leraren/): it promises a free pilot of about six weeks, that students
      never pay, and that pilot teachers get 6 months free after launch. Keep track of who took part (the teachers
      list in ⚙︎ → Delen), so you can honour that when payments start.
- [ ] **Google Search Console** (search.google.com/search-console): add the domain practime.app (Google gives you a
      TXT record to add at your domain registrar), then under Sitemaps submit `sitemap.xml`. Google then lists the
      site within days to weeks, and you see what people search for to find it. (Do this after the merge that removes
      "noindex" from the home page.)
- [ ] **Pick 3–5 pilot teachers** (different instruments): first send the teacher page (⚙︎ → Delen → 📤 Uitleg voor
      leraren); whoever says yes gets a teacher link (⚙︎ → Delen → Leraren).

- [ ] **Publish the Firestore rules again (teachers signing up themselves, 2026-12-09)**: copy all of `firestore.rules`
      → Firebase console → Firestore Database → Rules → Publish. Until then "Ik doe mee" on /leraren/ ends in an error
      for new teachers (existing teachers and teacher links keep working either way). The same publish also turns on
      translating library items (🌐 Vertalingen on an item) and the per-student numbers on 📊 Pilotcijfers (practice
      days, newest homework ticked); until then those apps quietly keep sending weeks only. The rules tests pass
      (`cd rules-test && npm install && npm test`).
- [ ] **Translated drum library**: put 20–30 good drum items on Bewezen (or ask your pilot teachers to) and give each
      a title and description in the other languages with 🌐 Vertalingen on the item. They show in the app and on
      the public pages (practime.app/en/library/… after the next deploy) in the visitor's language.
- [ ] **Practime e-mail address**: get one (e.g. hello@practime.app) to replace drumhof.gent@gmail.com, then change
      `CONTACT` in `app/core/brand.js`, the address in `firestore.rules` (the owner check, only if the owner account
      changes too), `app/privacy/index.html` and `app/leraren/index.html`.

## Before teachers pay

- [ ] **Enterprise number (KBO/BCE)** and VAT status; put them on the privacy page (and later the terms).
- [ ] **Payment provider**: Paddle or Lemon Squeezy (they handle EU VAT as merchant of record) or Stripe.
- [ ] **Price**: e.g. free up to 3 students or a 30-day trial, then a flat monthly price (€8–12).
- [ ] **Terms of use** (algemene voorwaarden), with the price and how to cancel.
