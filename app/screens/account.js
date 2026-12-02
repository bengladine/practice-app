import { DEMO, el, toast } from "../core/dom.js";
import { store, user } from "../core/store.js";
import { overlay } from "./forms.js";

// ================= account =================
// The round button in the header: your Google photo (or first letter). It shows which account you're signed in
// with, and lets you sign out or switch (Google then always asks which account). In the demo: "Demo" + sign in.
function signIn() {
  const { A, auth } = store;
  const p = new A.GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });           // always the account chooser, so you can switch
  return A.signInWithPopup(auth, p).catch(e => {
    if (/popup|operation-not-supported|web-storage/.test(e.code || "")) return A.signInWithRedirect(auth, p);
    if (!/cancelled|closed-by-user/.test(e.code || "")) toast(e.message);
  });
}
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
      await store.A.sendSignInLinkToEmail(store.auth, email, { url: location.origin + location.pathname, handleCodeInApp: true });
      try { localStorage.setItem(EMAIL_KEY, email); } catch (e) {}
      ov.querySelector(".sheet").replaceChildren(el("h2", null, "Kijk in je mailbox"),
        el("p", null, "We stuurden een link naar ", el("b", { "data-notr": "" }, email), ". Tik erop en je bent ingelogd."),
        el("p", { class: "hint" }, "Niets gekregen? Kijk ook bij spam of ongewenst. De link werkt een paar uur."),
        el("div", { class: "row" }, el("button", { onclick: () => ov.remove() }, "Oké")));
    } catch (e) { send.disabled = false; status.textContent = "Versturen lukte niet (" + (e.code || e.message) + ")."; }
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
  if (DEMO) return el("button", { class: "small acct demo", title: "Demo", onclick: accountSheet }, "Demo");
  if (!user) return null;
  const letter = (user.displayName || user.email || "?").trim()[0].toUpperCase();
  return el("button", { class: "acct", title: user.email, "aria-label": "Account: " + user.email, onclick: accountSheet },
    user.photoURL ? el("img", { src: user.photoURL, alt: "", referrerpolicy: "no-referrer" }) : el("span", null, letter));
}

function accountSheet() {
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
      el("button", { onclick: async () => { ov.remove(); await signOut(); await signIn(); } }, "🔄 Ander account"),
      el("button", { onclick: async () => { ov.remove(); await signOut(); } }, "Uitloggen"),
      el("button", { onclick: () => ov.remove() }, "Sluiten")));
}

export { accountButton, accountSheet, completeEmailLink, emailSignIn, signIn, signOut };
