import { CONTACT } from "../core/brand.js";
import { el, toast } from "../core/dom.js";
import { setTeacherOk, teacherOk, teacherSwitchedOff } from "../core/homework.js";
import { store, user } from "../core/store.js";
import { route } from "../router.js";
import { overlay } from "./forms.js";

// ================= signing up as a teacher =================
// Without the owner: practime.app/leraren/ → "Ik doe mee" opens the app with ?rol=leraar → sign in (Google or e-mail)
// → this sheet: the beta terms and "Ja, ik ben leraar" → teachers/<uid> {name, email, self: true, terms, added}
// (firestore.rules allow that for yourself) → the teacher screen, ready to add a student. Also from the Account
// sheet ("Ik geef les"). The owner sees everyone in ⚙︎ → Delen → Leraren and can switch someone off (teacherOff/<uid>).
// The teacher links from the owner (screens/teacher-invite.js) keep working as before.
// TERMS: which terms they agreed to; change it when the terms change (the admin list shows it per teacher).
// "pilot-2026-12": 6 months free after the launch. "beta-2026-12": free until the launch in September 2027, then €3 a
// month for the first year, normally €5. "beta-2026-12-3": free until the launch, then €3 a month for everyone.
// Teachers who agreed to the pilot terms keep them.
const TERMS = "beta-2026-12-3";
const KEY = "pa-want-teacher";
// ?rol=leraar in the address (kept on this device until answered, also through signing in)
const wantsTeacher = (() => {
  const q = /[?&]rol=leraar\b/.test(location.search);
  try { if (q) localStorage.setItem(KEY, "1"); return q || localStorage.getItem(KEY) === "1"; } catch (e) { return q; }
})();
function forget() {
  try { localStorage.removeItem(KEY); } catch (e) {}
  if (/[?&]rol=/.test(location.search)) {
    const u = new URL(location.href);
    u.searchParams.delete("rol");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  }
}

// the beta terms, as on practime.app/leraren/ (and practime.app/scholen/)
const pilotTerms = () => el("div", { class: "pilot-terms" },
  el("p", { class: "label", style: "margin:0 0 4px" }, "Practime is in bèta"),
  el("ul", null,
    el("li", null, "Gratis voor jou tot de lancering in september 2027. Leerlingen betalen nooit."),
    el("li", null, "Daarna kost het €3 per maand. Je beslist dan zelf of je verder doet."),
    el("li", null, "Stoppen kan altijd: Account → Account verwijderen.")));

// the sheet; done() after a yes (default: to the teacher screen)
function teacherSignup() {
  forget();
  if (!user || !store || !store.F) return;
  if (teacherOk) { location.hash = "#/leraar"; return; }
  if (teacherSwitchedOff) {
    const ov = overlay("Leraar in Practime",
      el("p", { style: "margin-top:0" }, "Je leraarsaccount staat uit. Je leerlingen en hun huiswerk blijven bewaard."),
      el("p", { class: "hint" }, "Vragen? Mail ", el("a", { href: "mailto:" + CONTACT, "data-notr": "" }, CONTACT), "."),
      el("button", { class: "primary", onclick: () => ov.remove() }, "Oké"));
    return;
  }
  const name = el("input", { maxlength: 80, value: user.displayName || "", autocomplete: "name" });
  const agree = el("input", { type: "checkbox" });
  const yes = el("button", { class: "primary", disabled: true, onclick: async () => {
    const n = name.value.trim().slice(0, 80);
    if (!n) { name.focus(); return toast("Vul je naam in: zo zien je leerlingen je."); }
    try {
      await store.F.setDoc(store.F.doc(store.db, "teachers", user.uid),
        { name: n, email: (user.email || "").toLowerCase(), self: true, terms: TERMS, added: Date.now() });
    } catch (e) { return toast("Dat lukte niet (" + (e.code || e.message) + "). Probeer het later opnieuw, of mail " + CONTACT + ".", 6000); }
    setTeacherOk(true);
    ov.remove();
    location.hash = "#/leraar";
    route();
    toast("Welkom! Voeg je eerste leerling toe met ‘+ Leerling’ en stuur hem of haar de link.", 6000);
  } }, "Ja, ik ben leraar");
  agree.onchange = () => { yes.disabled = !agree.checked; };
  const ov = overlay("Leraar worden in Practime",
    el("p", { style: "margin-top:0" }, "Je krijgt een lijst van je leerlingen. Voeg een leerling toe, stuur de link, en zie voor de les wat ze oefenden: dagen, afgevinkt huiswerk, opnames en vragen."),
    pilotTerms(),
    el("label", { class: "field" }, "Je naam (zo zien je leerlingen je)", name),
    el("label", { class: "check", style: "margin:4px 0 0" }, agree, "Ik ga akkoord met de bètavoorwaarden hierboven."),
    el("p", { class: "hint", style: "margin:4px 0 0" }, el("a", { href: "privacy/", target: "_blank", rel: "noopener" }, "Privacy"), " · ",
      el("a", { href: "leraren/", target: "_blank", rel: "noopener" }, "Hoe het werkt voor leraren")),
    el("div", { class: "row" }, yes, el("button", { onclick: () => ov.remove() }, "Nee, ik ben leerling")));
}

export { TERMS, pilotTerms, teacherSignup, wantsTeacher };
