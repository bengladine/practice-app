import { ask, askText, showCopy } from "../core/ask.js";
import { CONTACT } from "../core/brand.js";
import { DEMO, LOCAL, el, toast } from "../core/dom.js";
import { clearLocal, leaveLocal } from "../core/local.js";
import { deleteAccount, exportData, freshSignIn, isOwnerAccount } from "../core/erase.js";
import { lang, tr } from "../core/i18n.js";
import { studentCode, teacherOk } from "../core/homework.js";
import { teacherCode } from "./teacher-invite.js";
import { store, user } from "../core/store.js";
import { overlay } from "./forms.js";
import { icon } from "../core/icons.js";

// ================= account =================
// The round button in the header: your Google photo (or first letter). It shows which account you're signed in
// with, and lets you sign out or switch (Google then always asks which account). In the demo: "Demo" + sign in.
// While Google's window is open, <html> has the class "signing-in": the sign-in buttons are switched off and show
// "Inloggen…" with a spinner (app.css), and pressing again doesn't open a second window.
// Firebase only notices after some seconds that you closed Google's window, so coming back to this page (focus) already
// frees the buttons. A sign-in that does succeed after that still arrives through onAuthStateChanged (main.js).
let pending = null;
function signIn() {
  if (pending) return pending;
  const { A, auth } = store;
  const p = new A.GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });           // always the account chooser, so you can switch
  document.documentElement.classList.add("signing-in");
  let mine = null, timer = 0;
  const back = () => { clearTimeout(timer); timer = setTimeout(free, 1000); };   // a moment, for a sign-in that worked
  const free = () => {
    clearTimeout(timer);
    window.removeEventListener("focus", back);
    window.removeEventListener("pageshow", shown);
    if (pending !== mine) return;                                // a newer attempt has started: that one is busy now
    pending = null; document.documentElement.classList.remove("signing-in");
  };
  // back from Google's page (the redirect below) with the browser's back button: the page returns as it was left
  const shown = e => { if (e.persisted) free(); };
  window.addEventListener("focus", back);
  window.addEventListener("pageshow", shown);
  mine = pending = A.signInWithPopup(auth, p).catch(e => {
    const c = e.code || "";
    if (/cancelled|closed-by-user/.test(c)) return;       // you closed the window yourself: just stay here
    // no window possible here (blocked, or an in-app browser): sign in on Google's own page instead
    if (/popup|operation-not-supported|web-storage/.test(c)) return A.signInWithRedirect(auth, p);
    toast(e.message);
  }).finally(free);
  return mine;
}
// shown while an account's data loads (main.js, after signing in or switching)
// the logo with what is loading under it: the same as in index.html, so opening the app looks like one screen
const loadingScreen = text => el("div", { class: "boot" }, el("span", { class: "boot-logo" }, el("img", { src: "img/logo-round.webp", alt: "", width: 240, height: 240 }), el("img", { class: "boot-arm", src: "img/logo-arm.svg", alt: "" })),
  el("p", { class: "sub loading" }, el("span", { class: "spinner", "aria-hidden": "true" }), text));
function signOut() { return store.A.signOut(store.auth); }

// ---- sign in with e-mail (no Google account needed; Firebase: Authentication → Email/Password, with Email link on) ----
// Two ways: an e-mail address with a password you choose, or a link mailed to you (no password). A new password
// account gets a mail to confirm the address first (the database only opens for a confirmed address: main.js shows
// "Bevestig je e-mailadres" until then). A link counts as confirmed right away.
// The address for a link is remembered on this device so the link opens without asking; on another device we ask for it again.
const EMAIL_KEY = "pa-email-signin";
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// where a mailed link brings you back: with the student or teacher link you opened, because on a phone it often
// opens in another browser than this one (which then doesn't know the code)
function backUrl() {
  const back = new URL(location.origin + location.pathname);
  if (studentCode) back.searchParams.set("leerling", studentCode);
  if (teacherCode) back.searchParams.set("teacher", teacherCode);
  try { if (localStorage.getItem("pa-want-teacher") === "1") back.searchParams.set("rol", "leraar"); } catch (e) {}   // signing up as a teacher
  back.searchParams.set("inloggen", "1");   // back from the e-mail: to the sign-in screen, also with work in this browser
  return back.href;
}
function emailSignIn(startNew) {
  const { A, auth } = store;
  auth.languageCode = lang();                                     // Firebase's mails (confirm, new password, link) in the app's language
  let fresh = !!startNew;                                         // true: make a new account
  const email = el("input", { type: "email", autocomplete: "email", placeholder: tr("jij@voorbeeld.be"), "data-notr": "" });
  try { email.value = localStorage.getItem(EMAIL_KEY) || ""; } catch (e) {}
  const pw = el("input", { type: "password", autocomplete: "current-password", "data-notr": "" });
  const show = el("button", { type: "button", class: "ghost small", onclick: () => { pw.type = pw.type === "password" ? "text" : "password"; show.textContent = tr(pw.type === "password" ? "Toon" : "Verberg"); } }, "Toon");
  const status = el("p", { class: "hint", role: "status" });
  const go = el("button", { class: "primary" });
  const swap = el("button", { type: "button", class: "ghost" });
  const forgot = el("button", { type: "button", class: "ghost" }, "Wachtwoord vergeten?");
  const intro = el("p", { style: "margin-top:0" });
  const pwHint = el("p", { class: "hint", style: "margin:4px 0 0" });
  function mode() {
    go.textContent = tr(fresh ? "Account aanmaken" : "Inloggen");
    swap.textContent = tr(fresh ? "Ik heb al een account" : "Nieuw account maken");
    intro.textContent = tr(fresh ? "Kies je e-mailadres en een wachtwoord. Je krijgt een mail om je adres te bevestigen." : "Log in met je e-mailadres en wachtwoord.");
    pwHint.textContent = fresh ? tr("Minstens 8 tekens.") : "";
    pw.autocomplete = fresh ? "new-password" : "current-password";
    forgot.hidden = fresh; status.textContent = "";
  }
  swap.addEventListener("click", () => { fresh = !fresh; mode(); (email.value ? pw : email).focus(); });
  const busy = on => { go.disabled = swap.disabled = forgot.disabled = on; };
  go.addEventListener("click", async () => {
    const a = email.value.trim();
    if (!EMAIL_OK.test(a)) { email.focus(); status.textContent = tr("Vul je e-mailadres in."); return; }
    if (fresh && pw.value.length < 8) { pw.focus(); status.textContent = tr("Kies een wachtwoord van minstens 8 tekens."); return; }
    if (!pw.value) { pw.focus(); status.textContent = tr("Vul je wachtwoord in."); return; }
    busy(true); status.textContent = tr(fresh ? "Account maken…" : "Inloggen…");
    try {
      try { localStorage.setItem(EMAIL_KEY, a); } catch (e) {}
      if (fresh) {
        const cred = await A.createUserWithEmailAndPassword(auth, a, pw.value);
        await A.sendEmailVerification(cred.user, { url: backUrl() }).catch(() => {});
      } else await A.signInWithEmailAndPassword(auth, a, pw.value);
      ov.remove();                                                // main.js takes over (onAuthStateChanged)
    } catch (e) {
      busy(false);
      const c = e.code || "";
      status.textContent = tr(
        /invalid-credential|wrong-password|user-not-found|invalid-login/.test(c) ? "E-mailadres of wachtwoord klopt niet. Logde je eerder in met Google of met een link? Doe dat dan opnieuw, of tik op ‘Wachtwoord vergeten?’ om een wachtwoord te kiezen."
        : c === "auth/email-already-in-use" ? "Er is al een account met dit adres. Log in, of tik op ‘Wachtwoord vergeten?’ om een wachtwoord te kiezen. Logde je eerder in met Google, dan kan dat ook gewoon opnieuw."
        : c === "auth/weak-password" ? "Kies een wachtwoord van minstens 8 tekens."
        : c === "auth/too-many-requests" ? "Te veel pogingen. Wacht even, of tik op ‘Wachtwoord vergeten?’."
        : c === "auth/network-request-failed" ? "Inloggen lukte niet: geen verbinding met de inlogdienst. Controleer je internet, zet een adblocker voor deze site uit, of probeer het in een andere browser."
        : c === "auth/operation-not-allowed" ? "Inloggen met een wachtwoord staat nog niet aan. Gebruik voorlopig Google of een inloglink."
        : null) || tr("Inloggen lukte niet") + " (" + (c || e.message) + ").";
      if (c === "auth/email-already-in-use") { fresh = false; mode(); status.textContent = tr("Er is al een account met dit adres. Log in, of tik op ‘Wachtwoord vergeten?’ om een wachtwoord te kiezen. Logde je eerder in met Google, dan kan dat ook gewoon opnieuw."); }
    }
  });
  forgot.addEventListener("click", async () => {
    const a = email.value.trim();
    if (!EMAIL_OK.test(a)) { email.focus(); status.textContent = tr("Vul eerst je e-mailadres in."); return; }
    busy(true);
    try {
      await A.sendPasswordResetEmail(auth, a, { url: backUrl() });
      status.textContent = tr("Als er een account met dit adres is, kreeg je een mail om een (nieuw) wachtwoord te kiezen. Kijk ook bij spam.");
    } catch (e) {
      status.textContent = e.code === "auth/network-request-failed" ? tr("Versturen lukte niet: geen verbinding met de inlogdienst. Controleer je internet, zet een adblocker voor deze site uit, of probeer het in een andere browser.") : tr("Versturen lukte niet") + " (" + (e.code || e.message) + ").";
    }
    busy(false);
  });
  [email, pw].forEach(i => i.addEventListener("keydown", e => { if (e.key === "Enter") go.click(); }));
  const ov = overlay("Inloggen met e-mail", intro,
    el("label", { class: "field" }, "E-mailadres", email),
    el("label", { class: "field" }, "Wachtwoord", el("div", { class: "row", style: "flex-wrap:nowrap;margin:0" }, pw, show), pwHint),
    status,
    el("div", { class: "row" }, go, swap, forgot),
    el("p", { class: "hint", style: "margin:16px 0 6px" }, "Liever zonder wachtwoord? Dan mailen we je een link om in te loggen."),
    el("div", { class: "row" }, el("button", { onclick: () => linkSignIn(ov, email.value.trim()) }, "Stuur me een link"),
      el("button", { onclick: () => ov.remove() }, "Annuleren")));
  pw.style.flex = "1";
  mode();
  setTimeout(() => (email.value ? pw : email).focus(), 0);
}
// the link instead of a password, in the same window
function linkSignIn(ov, address) {
  const input = el("input", { type: "email", autocomplete: "email", placeholder: tr("jij@voorbeeld.be"), "data-notr": "", value: address || "" });
  const status = el("p", { class: "hint" });
  const send = el("button", { class: "primary" }, "Stuur me een link");
  send.addEventListener("click", async () => {
    const email = input.value.trim();
    if (!EMAIL_OK.test(email)) { input.focus(); status.textContent = tr("Vul je e-mailadres in."); return; }
    send.disabled = true; status.textContent = tr("Versturen…");
    try {
      await store.A.sendSignInLinkToEmail(store.auth, email, { url: backUrl(), handleCodeInApp: true });
      try { localStorage.setItem(EMAIL_KEY, email); } catch (e) {}
      ov.querySelector(".sheet").replaceChildren(el("h2", null, "Kijk in je mailbox"),
        el("p", null, "We stuurden een link naar ", el("b", { "data-notr": "" }, email), ". Tik erop en je bent ingelogd."),
        el("p", { class: "hint" }, "Niets gekregen? Kijk ook bij spam of ongewenst. De link werkt een paar uur."),
        el("div", { class: "row" }, el("button", { onclick: () => ov.remove() }, "Oké")));
    } catch (e) {
      send.disabled = false;
      status.textContent = e.code === "auth/network-request-failed" ? "Versturen lukte niet: geen verbinding met de inlogdienst. Controleer je internet, zet een adblocker voor deze site uit, of probeer het in een andere browser."
        : e.code === "auth/quota-exceeded" ? "Er zijn vandaag te veel inloglinks verstuurd. Log in met Google of probeer het morgen opnieuw."
        : "Versturen lukte niet (" + (e.code || e.message) + ").";
    }
  });
  input.addEventListener("keydown", e => { if (e.key === "Enter") send.click(); });
  ov.querySelector(".sheet").replaceChildren(el("h2", null, "Inloggen met een link"),
    el("p", { style: "margin-top:0" }, "Vul je e-mailadres in. Je krijgt een link om in te loggen, zonder wachtwoord."),
    el("label", { class: "field" }, "E-mailadres", input), status,
    el("div", { class: "row" }, send, el("button", { onclick: () => ov.remove() }, "Annuleren")));
  setTimeout(() => input.focus(), 0);
}
// signed in with a password, but the address isn't confirmed yet (main.js): the mail, and a button to go on
function verifyScreen(u) {
  const { A, auth } = store;
  auth.languageCode = lang();
  const status = el("p", { class: "hint", role: "status" });
  async function check(quiet) {
    try { await u.reload(); } catch (e) {}
    if (store.auth.currentUser && store.auth.currentUser.emailVerified) {
      await store.auth.currentUser.getIdToken(true).catch(() => {});   // a token that says "verified", for the database
      location.reload(); return;
    }
    if (!quiet) status.textContent = tr("Nog niet bevestigd. Tik op de link in de mail en probeer het dan opnieuw.");
  }
  const onBack = () => { if (document.visibilityState === "visible") check(true); };
  document.addEventListener("visibilitychange", onBack);
  return el("section", { class: "card" },
    el("h2", { style: "margin-top:0" }, "Bevestig je e-mailadres"),
    el("p", null, "We stuurden een mail naar ", el("b", { "data-notr": "" }, u.email), ". Tik op de link erin en kom dan hier terug."),
    el("p", { class: "hint" }, "Niets gekregen? Kijk ook bij spam of ongewenst."),
    status,
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: () => check(false) }, "Ik heb bevestigd"),
      el("button", { onclick: async ev => {
        ev.currentTarget.disabled = true;
        try { await A.sendEmailVerification(u, { url: backUrl() }); status.textContent = tr("Nieuwe mail verstuurd."); }
        catch (e) { status.textContent = e.code === "auth/too-many-requests" ? tr("Even wachten voor je een nieuwe mail vraagt.") : tr("Versturen lukte niet") + " (" + (e.code || e.message) + ")."; }
      } }, "Stuur opnieuw"),
      el("button", { class: "ghost", onclick: () => { document.removeEventListener("visibilitychange", onBack); A.signOut(auth); } }, "Uitloggen")));
}
// opened from the e-mail: finish signing in (main.js, before the app loads)
async function completeEmailLink() {
  const { A, auth } = store;
  if (!A.isSignInWithEmailLink(auth, location.href)) return;
  let email = null;
  try { email = localStorage.getItem(EMAIL_KEY); } catch (e) {}
  if (!email) email = await askText("Met welk e-mailadres vroeg je de link aan?", { type: "email", autocomplete: "email" });
  if (!email) return;
  try {
    await A.signInWithEmailLink(auth, email.trim(), location.href);
    try { localStorage.removeItem(EMAIL_KEY); } catch (e) {}
  } catch (e) { toast("Deze inloglink werkt niet meer. Vraag een nieuwe aan.", 6000); }
  history.replaceState(history.state, "", location.pathname + location.hash);   // the link's codes out of the address bar
}

// the header's account button: your photo or initial (a person icon without an account) with "Account" under it.
// onclick: what a tap does (the list's account menu); the account sheet itself is accountSheet()
function accountButton(onclick) {
  const go = onclick || accountSheet;
  const face = LOCAL || DEMO || !user ? icon("user", 22)
    : user.photoURL ? el("img", { src: user.photoURL, alt: "", referrerpolicy: "no-referrer" }) : el("span", null, (user.displayName || user.email || "?").trim()[0].toUpperCase());
  if (!LOCAL && !DEMO && !user) return null;
  return el("button", { type: "button", class: "hbtn acct-btn", title: user && !LOCAL && !DEMO ? user.email : "Account", "aria-label": "Account en instellingen", "aria-haspopup": "menu", "aria-expanded": "false", onclick: e => go(e.currentTarget) },
    el("span", { class: "acct" + (LOCAL || DEMO || !user ? " none" : "") }, face), el("span", { class: "hlbl" }, "Account"));
}

// for a student: send the teacher page to your own teacher (practime.app/leraren/, in the app's language); and for a
// teacher who isn't one in the app yet: "Ik geef les" signs them up (screens/teacher-signup.js)
function teacherShare() {
  if (teacherOk) return null;
  const page = new URL("./leraren/#" + lang(), location.href.split("#")[0].split("?")[0]).href;
  return el("div", null,
    el("p", { class: "label", style: "margin:18px 0 6px" }, "Je leraar"),
    el("p", { class: "hint", style: "margin:0 0 8px" }, "Heb je een muziekleraar? Dan kan die je huiswerk in de app geven en zien wat je oefent."),
    el("button", { onclick: async () => {
      const msg = tr("Ik oefen met Practime. Je kan me daar huiswerk in geven:") + " " + page;
      if (navigator.share) { try { await navigator.share({ title: "Practime", text: msg }); return; } catch (e) { if (e.name === "AbortError") return; } }
      try { await navigator.clipboard.writeText(msg); toast("Bericht met link gekopieerd: plak het in WhatsApp of een mail"); } catch (e) { showCopy("Kopieer dit bericht:", msg); }
    } }, "📤 Stuur naar je leraar"),
    el("p", { class: "hint", style: "margin:12px 0 0" }, "Ben je zelf leraar? ", el("a", { href: page, target: "_blank", rel: "noopener" }, "Zo werkt het voor leraren")),
    // signing up as a teacher (screens/teacher-signup.js); without an account first to the sign-in screen
    el("div", { class: "row", style: "margin-top:8px" }, el("button", { onclick: () => {
      if (LOCAL || !user) return location.assign(location.pathname + "?rol=leraar&inloggen=1");
      document.querySelectorAll(".overlay").forEach(o => o.remove());
      import("./teacher-signup.js").then(m => m.teacherSignup());
    } }, "👩‍🏫 Ik geef les")));
}

function accountSheet() {
  if (LOCAL) {
    const ov = overlay("Zonder account",
      el("p", { style: "margin-top:0" }, "Alles wat je maakt, staat alleen in deze browser. Als je inlogt, neem je het mee naar je account en vind je het op elk toestel terug."),
      el("p", { class: "hint" }, "Safari wist de gegevens van een site die je een week niet opende. Inloggen voorkomt dat."),
      el("div", { class: "row" },
        el("button", { class: "primary", onclick: leaveLocal }, "Inloggen"),
        el("a", { class: "btn", href: "privacy/#" + lang(), target: "_blank", rel: "noopener" }, "Privacy"),
        el("button", { onclick: () => ov.remove() }, "Sluiten")),
      teacherShare(),
      el("div", { class: "row", style: "margin-top:18px" },
        el("button", { class: "ghost", style: "color:#b3261e", onclick: async () => {
          if (!(await ask("Alles wat je zonder account maakte, wissen? Dit kan niet ongedaan worden.", { yes: "Wissen", danger: true }))) return;
          await clearLocal(); location.replace(location.pathname);
        } }, "🗑 Alles wissen")));
    return;
  }
  if (DEMO) {
    const ov = overlay("Account",
      el("p", { style: "margin-top:0" }, "Je gebruikt de demo: alles blijft in deze browser, zonder account."),
      el("div", { class: "row" }, el("a", { class: "btn primary", href: location.pathname }, "Inloggen met Google"),
        el("button", { onclick: () => ov.remove() }, "Sluiten")));
    return;
  }
  const ov = overlay("Account",
    el("div", { class: "row", style: "align-items:center;gap:12px;margin:0 0 12px;flex-wrap:nowrap" },
      el("span", { class: "acct big" }, user.photoURL ? el("img", { src: user.photoURL, alt: "", referrerpolicy: "no-referrer" }) : el("span", null, (user.email || "?")[0].toUpperCase())),
      el("div", { style: "min-width:0" }, user.displayName ? el("b", { "data-notr": "" }, user.displayName) : null,
        el("p", { class: "hint", style: "margin:0;overflow-wrap:anywhere", "data-notr": "" }, user.email))),
    el("p", { class: "hint" }, user.providerData.some(p => p.providerId === "google.com") ? "Je liedjes, oefeningen en vinkjes horen bij dit Google-account." : "Je liedjes, oefeningen en vinkjes horen bij dit account."),
    el("div", { class: "row" },
      el("button", { onclick: async ev => { if (pending) return; ev.currentTarget.disabled = true; ov.remove(); const google = user.providerData.some(p => p.providerId === "google.com"); await signOut(); if (google) await signIn(); } }, "🔄 Ander account"),
      el("button", { onclick: async () => { ov.remove(); await signOut(); } }, "Uitloggen")),
    el("p", { class: "label", style: "margin:18px 0 6px" }, "Je gegevens"),
    el("div", { class: "row" },
      el("a", { class: "btn", href: "privacy/#" + lang(), target: "_blank", rel: "noopener" }, "Privacy"),
      el("button", { onclick: async ev => {
        const b = ev.currentTarget; b.disabled = true;
        try { await exportData(); } catch (e) { toast("Downloaden lukte niet (" + (e.code || e.message) + ")."); }
        b.disabled = false;
      } }, "⬇ Download je gegevens"),
      el("button", { onclick: problemReport }, "Meld een probleem")),
    teacherShare(),
    el("div", { class: "row", style: "margin-top:18px" },
      el("button", { class: "ghost", style: "color:#b3261e", onclick: () => { ov.remove(); deleteSheet(); } }, "🗑 Account verwijderen"),
      el("button", { style: "margin-inline-start:auto", onclick: () => ov.remove() }, "Sluiten")));
}

// ---- problems: an e-mail with what we know about the device already filled in ----
function problemReport() {
  const info = ["", "", "—", "App: " + location.href.split("?")[0], "Browser: " + navigator.userAgent,
    "Scherm: " + innerWidth + "×" + innerHeight, "Taal: " + (document.documentElement.lang || navigator.language),
    user ? "Account: " + user.email : "Demo"].join("\n");
  location.href = "mailto:" + CONTACT + "?subject=" + encodeURIComponent(tr("Probleem met Practime")) +
    "&body=" + encodeURIComponent(tr("Wat ging er mis, en wat deed je net daarvoor?") + info);
}

// ---- delete your account (core/erase.js): type DELETE-style confirmation, then step by step ----
function deleteSheet() {
  if (isOwnerAccount()) {
    const ov = overlay("Account verwijderen", el("p", { style: "margin-top:0" }, "Dit is het account van de eigenaar van de app. Dat kan je hier niet verwijderen."),
      el("div", { class: "row" }, el("button", { onclick: () => ov.remove() }, "Sluiten")));
    return;
  }
  const word = tr("VERWIJDER");
  const input = el("input", { autocomplete: "off", autocapitalize: "characters", "data-notr": "", placeholder: word });
  const status = el("p", { class: "hint" });
  const go = el("button", { class: "primary danger", disabled: true }, "Alles verwijderen");
  input.addEventListener("input", () => { go.disabled = input.value.trim().toUpperCase() !== word; });
  go.addEventListener("click", async () => {
    go.disabled = true; input.disabled = true;
    if (!(await freshSignIn())) {
      status.textContent = tr("Log voor de zekerheid eerst opnieuw in (Uitloggen, dan weer inloggen) en probeer het dan nog eens.");
      go.disabled = false; input.disabled = false; return;
    }
    try {
      await deleteAccount(s => { status.textContent = tr("Bezig met verwijderen:") + " " + tr(s) + "…"; });
      ov.querySelector(".sheet").replaceChildren(el("h2", null, "Je account is verwijderd"),
        el("p", null, "Al je gegevens zijn weg. Bedankt om Practime te gebruiken."),
        el("div", { class: "row" }, el("button", { class: "primary", onclick: () => location.replace(location.pathname) }, "Oké")));
    } catch (e) {
      console.warn("verwijderen:", e);
      status.textContent = tr("Niet alles kon verwijderd worden") + " (" + (e.code || e.message) + "). " +
        tr("Probeer het opnieuw; wat al weg is, blijft weg. Lukt het niet, mail dan naar") + " " + CONTACT + ".";
      go.disabled = false; input.disabled = false;
    }
  });
  const ov = overlay("Account verwijderen",
    el("p", { style: "margin-top:0" }, "Dit verwijdert je account en alles wat erbij hoort, voor altijd:"),
    el("ul", { class: "hint", style: "margin:0 0 10px;padding-inline-start:20px" },
      el("li", null, "je liedjes, oefeningen, bestanden, doelen, routines en je reeks"),
      el("li", null, "wat je deelde in de bibliotheek en je vragen aan je leraar"),
      el("li", null, "als je lesgeeft: je leerlingen, hun huiswerk, berichten en je boekhouding"),
      el("li", null, "je opnames en instellingen op dit toestel")),
    el("p", { class: "hint" }, "Wil je eerst een kopie? Gebruik ‘Download je gegevens’ bij Account."),
    el("label", { class: "field" }, tr("Typ") + " " + word + " " + tr("om te bevestigen"), input), status,
    el("div", { class: "row" }, go, el("button", { onclick: () => ov.remove() }, "Annuleren")));
  setTimeout(() => input.focus(), 0);
}

export { accountButton, accountSheet, completeEmailLink, emailSignIn, verifyScreen, signIn, signOut, loadingScreen };
