import { APP_ICON, APP_NAME } from "./core/brand.js";
import { DEMO, LOCAL, app, el, put, toast } from "./core/dom.js";
import { lang, langReady, startI18n } from "./core/i18n.js";
import { reload, setSongs } from "./core/state.js";
import { OWNER, demoStore, firebaseStore, setStore, setUser, store, user } from "./core/store.js";
import { firebaseConfig } from "./firebase-config.js";
import { completeEmailLink, emailSignIn, loadingScreen, signIn, verifyScreen } from "./screens/account.js";
import { attach as attachHomework, studentCode } from "./core/homework.js";
import { redeemTeacherLink, teacherCode } from "./screens/teacher-invite.js";
import { teacherSignup, wantsTeacher } from "./screens/teacher-signup.js";
import { hadAccount, localContent, markAccount, offerMove, startLocal, wantsSignIn } from "./core/local.js";

// ================= sign-in / boot =================
let needsRules = false;
const isOwner = () => !DEMO && user && (user.email || "").toLowerCase() === OWNER;
function screen(...kids) { window.__booted = true; app.textContent = ""; put(app, el("div", { class: "top" }, el("h1", null, APP_ICON + " " + APP_NAME)), kids); }
setSongs(null);
const i18n = langReady().then(startI18n);   // the dictionary of your language, before anything is on screen

(async function boot() {
  if (/[?&]reset\b/.test(location.search)) return;   // the safety-net script is repairing
  if (window.__publicPage) return;                     // library/index.html: the public library, no sign-in
  await i18n;
  try {
    if (DEMO || !firebaseConfig) {
      setStore(demoStore()); await reload();
      // a first visit without an account starts on drums: a groove, a rudiment and an independence exercise to play
      const { instrumentsChosen } = await import("./core/instruments.js");
      if (LOCAL && !instrumentsChosen()) { const { seedStarters } = await import("./core/local.js"); if (await seedStarters(["drums"])) await reload(); }
      return;
    }
    window.__step = "Firebase laden";
    setStore(await firebaseStore());
    attachHomework(store);
    const { auth, A } = store;
    window.__step = "inloggen";
    A.getRedirectResult(auth).catch(() => {});
    await completeEmailLink();
    A.onAuthStateChanged(auth, async u => {
      setUser(u);
      try { sessionStorage.removeItem("pa-retry"); } catch (x) {}
      window.__step = "je liedjes ophalen";
      if (u) markAccount();
      // a first visitor, or someone with work in this browser without an account: straight to their list (core/local.js);
      // signing in is a button there (it opens this page with ?inloggen)
      if (!u && !studentCode && !teacherCode && !wantsTeacher && !wantsSignIn() && (!hadAccount() || localContent())) return startLocal();
      if (!u) return screen(el("section", { class: "card" },
        // opened a link from your teacher (or from the owner): say what signing in is for
        studentCode ? el("p", { class: "link-note" }, "Je leraar stuurde je deze link. Log in, dan staat je huiswerk meteen in de app. Dat kan met Google of met je e-mailadres.")
          : teacherCode ? el("p", { class: "link-note" }, "Met deze link word je leraar in Practime. Log in om verder te gaan.")
          : wantsTeacher ? el("p", { class: "link-note" }, "Leraar worden in Practime: log in met Google of met je e-mailadres. Daarna kies je ‘Ja, ik ben leraar’.") : null,
        el("p", { style: "margin-top:0" }, "Log in met Google of met je e-mailadres. Je oefeningen en vinkjes worden daaraan bewaard, zodat je ze op elk toestel terugvindt."),
        el("div", { class: "row signin" },
          el("button", { class: "primary", onclick: () => signIn() }, "Inloggen met Google"),
          el("button", { onclick: () => emailSignIn() }, "Inloggen met e-mail")),
        el("p", { class: "hint signin-new", style: "margin:10px 0 0" }, "Nog geen account? ", el("a", { href: "#", onclick: ev => { ev.preventDefault(); emailSignIn(true); } }, "Maak er een met je e-mailadres"), " of gebruik Google."),
        el("p", { class: "loading signin-wait" }, el("span", { class: "spinner", "aria-hidden": "true" }), "Inloggen…"),
        // no account needed to start: everything stays in this browser until you sign in (core/local.js)
        studentCode || teacherCode ? (localContent() ? el("p", { class: "hint", style: "margin:16px 0 0" }, "Wat je zonder account maakte, neem je mee als je inlogt.") : null) : [
          el("p", { class: "hint", style: "margin:16px 0 6px" }, localContent() ? "Je hebt al iets gemaakt zonder account; log in om het mee te nemen."
            : "Eerst rondkijken? Dan blijft alles in deze browser, en neem je het mee als je later inlogt."),
          el("button", { class: "ghost signin", onclick: startLocal }, localContent() ? "Verder zonder account" : "Probeer zonder account")]),
        // what this is, for a first visitor (and for search engines, which see this screen)
        el("section", { class: "about" },
          el("p", null, "Een oefenapp voor gitaar, bas, ukelele, drums, piano, orgel, cello en zang: metronoom en tempo-ladder, toonladders en akkoorden, grooves en rudimenten, gehoortraining en bladlezen. Je leraar kan er huiswerk in zetten en ziet wat je oefent. Gratis voor leerlingen."),
          el("p", { class: "links" }, el("a", { href: "leraren/" }, "Voor leraren"), " · ", el("a", { href: "scholen/" }, "Voor scholen"), " · ", el("a", { href: "library/" }, "Bibliotheek"), " · ", el("a", { href: "privacy/" }, "Privacy"))));
      // a new account with a password: first confirm the address (the database only opens for a confirmed one)
      if (!u.emailVerified) return screen(verifyScreen(u));
      // until your data is in: nothing to press twice. Still on the opening screen: only its text changes, the metronome swings on
      window.__booted = true;
      const loading = loadingScreen("Je account laden…"), boot = app.querySelector(".boot");
      if (boot) boot.querySelector(".loading").replaceWith(loading.querySelector(".loading")); else app.replaceChildren(loading);
      try {
        const how = await store.open(u);
        if (how === "denied") return screen(el("section", { class: "card" },
          el("p", { style: "margin-top:0" }, "Je bent ingelogd als ", el("b", null, u.email), ", maar dit account heeft nog geen toegang."),
          el("p", { class: "hint" }, store.badInvite ? "Deze uitnodigingslink werkt niet meer. Vraag een nieuwe link aan wie je hem stuurde."
            : "Open de uitnodigingslink die je kreeg (of vraag er een), en log daarna in."),
          el("div", { class: "row" }, el("button", { class: "primary", onclick: () => location.reload() }, "Opnieuw proberen"),
            el("button", { onclick: () => A.signOut(auth) }, "Ander account"), el("button", { onclick: startLocal }, "Zonder account verder"))));
        needsRules = how === "rules";
        const teacher = await redeemTeacherLink(u);   // opened a teacher link from the owner (screens/teacher-invite.js)
        await reload();
        if (teacher === "ok") toast("Welkom! Je bent nu leraar: tik bovenaan op het leerlingen-icoon om je leerlingen toe te voegen.", 6000);
        if (teacher === "bad") toast("Deze leraarlink werkt niet meer. Vraag een nieuwe.", 5000);
        if (how === "ok") offerMove(reload);   // made something without an account first? offer to move it in
        // came from "Ik doe mee" on practime.app/leraren/ (?rol=leraar): the teacher sign-up (screens/teacher-signup.js)
        if (wantsTeacher && teacher !== "ok") teacherSignup();
        if (store.joined && !wantsTeacher) toast("Welkom! Dit is je eigen oefen-app. Kies bovenaan welk instrument je speelt, en voeg je eerste oefening of liedje toe met +.", 5000);
      }
      catch (e) {
        if (e.code === "permission-denied") screen(el("p", { class: "error" }, "Geen toegang met " + u.email + "."),
          el("button", { onclick: () => A.signOut(auth) }, "Ander account"));
        else screen(el("p", { class: "error" }, "Fout bij laden: " + e.message));
      }
    });
  } catch (e) {
    // Firebase (www.gstatic.com) didn't load: a network hiccup, or a blocker. Try once more by itself; a first visitor
    // goes on without an account instead (everything in this browser, core/local.js)
    let tried = 0;
    try { tried = +sessionStorage.getItem("pa-retry") || 0; sessionStorage.setItem("pa-retry", String(tried + 1)); } catch (x) {}
    if (tried < 1) return setTimeout(() => location.reload(), 1500);
    try { sessionStorage.removeItem("pa-retry"); } catch (x) {}
    if ((!hadAccount() || localContent()) && !studentCode && !teacherCode && !wantsTeacher) return startLocal();
    screen(el("p", { class: "error" }, "Laden mislukt (" + e.message + ")."),
      el("p", { class: "hint" }, "Geen internet, of blokkeert een adblocker www.gstatic.com? Probeer opnieuw, of ga verder zonder account."),
      el("div", { class: "row" }, el("button", { class: "primary", onclick: () => location.reload() }, "Opnieuw proberen"),
        el("button", { onclick: startLocal }, "Zonder account verder")));
  }
})();

// ================= demo song =================
// An original exercise (not a real song), so the demo has something to click. Made in the visitor's language:
// it's stored like your own songs, and those aren't translated afterwards.
function exampleSong() { const EXAMPLE = {     // inside the function: boot() above runs before a top-level const exists
  nl: ["Voorbeeld", "Powerchord-rock (oefenliedje)", "Demo. Tik rechtsboven op ⋯ → Op ‘Nu oefenen’ zetten; het stuk komt dan bovenaan je lijst."],
  en: ["Example", "Power-chord rock (practice song)", "Demo. Tap ⋯ (top right) → Add to ‘Practising now’; the part then goes to the top of your list."],
  fr: ["Exemple", "Rock en power chords (morceau d'exercice)", "Démo. Touche ⋯ (en haut à droite) → Ajouter à ‘En cours’ ; la partie se place alors en haut de ta liste."],
  es: ["Ejemplo", "Rock con power chords (canción de práctica)", "Demo. Toca ⋯ (arriba a la derecha) → Añadir a ‘Practicando ahora’; la parte sube entonces arriba de tu lista."],
  de: ["Beispiel", "Powerchord-Rock (Übungslied)", "Demo. Tipp oben rechts auf ⋯ → Zu ‘Jetzt üben’ hinzufügen; der Teil steht dann oben in deiner Liste."],
  pt: ["Exemplo", "Rock com power chords (música de estudo)", "Demo. Toque em ⋯ (no canto superior direito) → Colocar em ‘Praticando agora’; a parte vai então para o topo da sua lista."],
  it: ["Esempio", "Rock con power chord (brano di studio)", "Demo. Tocca ⋯ (in alto a destra) → Metti in ‘In studio’; la parte va allora in cima alla tua lista."],
  pl: ["Przykład", "Rock na power chordach (utwór do ćwiczenia)", "Demo. Stuknij ⋯ (w prawym górnym rogu) → Dodaj do „Teraz ćwiczę”; ta część trafi wtedy na górę listy."],
  ru: ["Пример", "Рок на пауэр-аккордах (учебная песня)", "Демо. Нажми ⋯ (справа вверху) → Добавить в «Сейчас учу»; эта часть поднимется наверх списка."],
  ar: ["مثال", "روك بالباور كورد (أغنية للتمرّن)", "نسخة تجريبية. اضغط ⋯ (في الأعلى) ← أضف إلى «أتمرّن الآن»؛ فينتقل الجزء إلى أعلى قائمتك."]
};
  const [artist, title, notes] = EXAMPLE[lang()] || EXAMPLE.en; return {
  kind: "liedje", artist, title, tuning: "Standaard", capo: 0, bpm: 120,
  notes,
  ug: "", video: "", files: [], created: 1, updated: 1,
  tab: [
    "[Intro]",
    "e|-----------------|-----------------|",
    "B|-----------------|-----------------|",
    "G|-----------------|-----------------|",
    "D|-----------------|-----------------|",
    "A|-2-2-2-2-2-2-2-2-|-5-5-5-5-3-3-3-3-|",
    "E|-0-0-0-0-0-0-0-0-|-3-3-3-3-1-1-1-1-|",
    "",
    "[Riff 1]",
    "e|-------------------|-------------------|",
    "B|-------------------|-------------------|",
    "G|-------------------|-------------------|",
    "D|-------------------|-------------------|",
    "A|-------2---2-------|-------2---5-3-----|",
    "E|-0-0-3---0---0-0-3-|-0-0-3---0-------0-|",
    "",
    "[Chorus]",
    "G5          D5          E5     C5",
    "Hier komt de tekst van het refrein",
    "",
    "[Riff 2]",
    "e|-------------------|",
    "B|-------------------|",
    "G|-------7-5---------|",
    "D|---5-7-----7-5-----|",
    "A|-7-------------7-5-|",
    "E|-------------------|",
    "",
    "[Chorus]"
  ].join("\n"),
  sections: { "riff-1": { pin: true, tempos: [70, 90, 120] }, "intro": { done: true } }
}; }

export { exampleSong, isOwner, needsRules, screen };
