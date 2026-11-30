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

export { accountButton, accountSheet, signIn, signOut };
