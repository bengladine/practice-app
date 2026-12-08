import { CONTACT } from "../core/brand.js";
import { DEMO, LOCAL, el, toast } from "../core/dom.js";
import { clearLocal, leaveLocal } from "../core/local.js";
import { deleteAccount, exportData, freshSignIn, isOwnerAccount } from "../core/erase.js";
import { lang, tr } from "../core/i18n.js";
import { studentCode, teacherOk } from "../core/homework.js";
import { teacherCode } from "./teacher-invite.js";
import { store, user } from "../core/store.js";
import { overlay } from "./forms.js";

// ================= account =================
// The round button in the header: your Google photo (or first letter). It shows which account you're signed in
// with, and lets you sign out or switch (Google then always asks which account). In the demo: "Demo" + sign in.
// While Google's window is open, <html> has the class "signing-in": the sign-in buttons are switched off and show
// "Inloggen…" with a spinner (app.css), and pressing again doesn't open a second window.
let pending = null;
function signIn() {
  if (pending) return pending;
  const { A, auth } = store;
  const p = new A.GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });           // always the account chooser, so you can switch
  document.documentElement.classList.add("signing-in");
  pending = A.signInWithPopup(auth, p).catch(e => {
    if (/popup|operation-not-supported|web-storage/.test(e.code || "")) return A.signInWithRedirect(auth, p);
    if (!/cancelled|closed-by-user/.test(e.code || "")) toast(e.message);
  }).finally(() => { pending = null; document.documentElement.classList.remove("signing-in"); });
  return pending;
}
// shown while an account's data loads (main.js, after signing in or switching)
const loadingScreen = text => el("p", { class: "loading" }, el("span", { class: "spinner", "aria-hidden": "true" }), text);
function signOut() { return store.A.signOut(store.auth); }

// ---- sign in with an e-mail link (no Google account needed; Firebase: Authentication → Email link) ----
// You type your address, Firebase mails you a link, tapping it signs you in (and counts as a verified address).
// The address is remembered on this device so the link opens without asking; on another device we ask for it again.
const EMAIL_KEY = "pa-email-signin";
function emailSignIn() {
  const input = el("input", { type: "email", autocomplete: "email", placeholder: "jij@voorbeeld.be", "data-notr": "" });
  const status = el("p", { class: "hint" });
  const send = el("button", { class: "primary" }, "Stuur me een link");
  send.addEventListener("click", async () => {
    const email = input.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { input.focus(); status.textContent = "Vul je e-mailadres in."; return; }
    send.disabled = true; status.textContent = "Versturen…";
    try {
      // the link in the mail carries a student or teacher link you opened, because on a phone it often opens in
      // another browser than this one (which then doesn't know the code)
      const back = new URL(location.origin + location.pathname);
      if (studentCode) back.searchParams.set("leerling", studentCode);
      if (teacherCode) back.searchParams.set("teacher", teacherCode);
      await store.A.sendSignInLinkToEmail(store.auth, email, { url: back.href, handleCodeInApp: true });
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
  const ov = overlay("Inloggen met e-mail",
    el("p", { style: "margin-top:0" }, "Geen Google-account? Vul je e-mailadres in. Je krijgt een link om in te loggen, zonder wachtwoord."),
    el("label", { class: "field" }, "E-mailadres", input), status,
    el("div", { class: "row" }, send, el("button", { onclick: () => ov.remove() }, "Annuleren")));
  setTimeout(() => input.focus(), 0);
}
// opened from the e-mail: finish signing in (main.js, before the app loads)
async function completeEmailLink() {
  const { A, auth } = store;
  if (!A.isSignInWithEmailLink(auth, location.href)) return;
  let email = null;
  try { email = localStorage.getItem(EMAIL_KEY); } catch (e) {}
  if (!email) email = prompt("Met welk e-mailadres vroeg je de link aan?");
  if (!email) return;
  try {
    await A.signInWithEmailLink(auth, email.trim(), location.href);
    try { localStorage.removeItem(EMAIL_KEY); } catch (e) {}
  } catch (e) { toast("Deze inloglink werkt niet meer. Vraag een nieuwe aan.", 6000); }
  history.replaceState(history.state, "", location.pathname + location.hash);   // the link's codes out of the address bar
}

function accountButton() {
  if (LOCAL) return el("button", { class: "small acct demo", title: "Zonder account", onclick: accountSheet }, "Account");
  if (DEMO) return el("button", { class: "small acct demo", title: "Demo", onclick: accountSheet }, "Demo");
  if (!user) return null;
  const letter = (user.displayName || user.email || "?").trim()[0].toUpperCase();
  return el("button", { class: "acct", title: user.email, "aria-label": "Account: " + user.email, onclick: accountSheet },
    user.photoURL ? el("img", { src: user.photoURL, alt: "", referrerpolicy: "no-referrer" }) : el("span", null, letter));
}

// for a student: send the teacher page to your own teacher (practime.app/leraren/, in the app's language); and for a
// teacher who isn't one in the app yet: how to join (the page's "Ik doe mee" mails the owner, who sends a teacher link)
function teacherShare() {
  if (teacherOk) return null;
  const page = new URL("./leraren/#" + lang(), location.href.split("#")[0].split("?")[0]).href;
  return el("div", null,
    el("p", { class: "label", style: "margin:18px 0 6px" }, "Je leraar"),
    el("p", { class: "hint", style: "margin:0 0 8px" }, "Heb je een muziekleraar? Dan kan die je huiswerk in de app geven en zien wat je oefent."),
    el("button", { onclick: async () => {
      const msg = tr("Ik oefen met Practime. Je kan me daar huiswerk in geven:") + " " + page;
      if (navigator.share) { try { await navigator.share({ title: "Practime", text: msg }); return; } catch (e) { if (e.name === "AbortError") return; } }
      try { await navigator.clipboard.writeText(msg); toast("Bericht met link gekopieerd: plak het in WhatsApp of een mail"); } catch (e) { prompt("Kopieer dit bericht:", msg); }
    } }, "📤 Stuur naar je leraar"),
    el("p", { class: "hint", style: "margin:12px 0 0" }, "Ben je zelf leraar? ", el("a", { href: page, target: "_blank", rel: "noopener" }, "Zo werkt het voor leraren")));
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
          if (!confirm("Alles wat je zonder account maakte, wissen? Dit kan niet ongedaan worden.")) return;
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
    el("p", { class: "hint" }, "Je liedjes, oefeningen en vinkjes horen bij dit Google-account."),
    el("div", { class: "row" },
      el("button", { onclick: async ev => { if (pending) return; ev.currentTarget.disabled = true; ov.remove(); await signOut(); await signIn(); } }, "🔄 Ander account"),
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
      el("button", { style: "margin-left:auto", onclick: () => ov.remove() }, "Sluiten")));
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
    el("ul", { class: "hint", style: "margin:0 0 10px;padding-left:20px" },
      el("li", null, "je liedjes, oefeningen, bestanden, doelen, routines en je reeks"),
      el("li", null, "wat je deelde in de bibliotheek en je vragen aan je leraar"),
      el("li", null, "als je lesgeeft: je leerlingen, hun huiswerk, berichten en je boekhouding"),
      el("li", null, "je opnames en instellingen op dit toestel")),
    el("p", { class: "hint" }, "Wil je eerst een kopie? Gebruik ‘Download je gegevens’ bij Account."),
    el("label", { class: "field" }, tr("Typ") + " " + word + " " + tr("om te bevestigen"), input), status,
    el("div", { class: "row" }, go, el("button", { onclick: () => ov.remove() }, "Annuleren")));
  setTimeout(() => input.focus(), 0);
}

export { accountButton, accountSheet, completeEmailLink, emailSignIn, signIn, signOut, loadingScreen };
