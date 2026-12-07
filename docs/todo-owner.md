# To do: things only Ben can do

Things Claude can't do from a session: consoles, accounts, legal details, decisions. Tick them off here (`[x]`), or
delete a line once it's done. Newest at the bottom of each list.

## Before inviting teachers (pilot)

- [ ] **Publish the Firestore rules**: copy all of `firestore.rules` → Firebase console → project practice-app-503d7 →
      Firestore Database → Rules → Publish. Needed for "Account verwijderen" (delete account); without it the delete
      stops halfway with a permission error, and 📊 Pilotcijfers (⚙︎ → Delen) stays empty.
- [ ] **Privacy page details** (`app/privacy/index.html`, all three languages): check "Ben (Drumhof), Gent". Add your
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
- [ ] **Invite-only vs. "Probeer zonder account"**: anyone can now use the app without an account, but signing in
      still needs an invite. Someone who tried it without one and then signs in sees "no access yet", and their work
      stays in the browser ("Zonder account verder" keeps them going). Fine for the pilot; when you open up to
      students, decide whether anyone may sign in (Claude can change `gitaarAllowed()` in a session).
- [ ] **Pick 3–5 pilot teachers** (different instruments) and send them a teacher link (⚙︎ → Delen → Leraren).

## Before teachers pay

- [ ] **Enterprise number (KBO/BCE)** and VAT status; put them on the privacy page (and later the terms).
- [ ] **Payment provider**: Paddle or Lemon Squeezy (they handle EU VAT as merchant of record) or Stripe.
- [ ] **Price**: e.g. free up to 3 students or a 30-day trial, then a flat monthly price (€8–12).
- [ ] **Terms of use** (algemene voorwaarden), with the price and how to cancel.
