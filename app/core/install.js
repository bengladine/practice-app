import { overlay } from "../screens/forms.js";
import { APP_ICON } from "./brand.js";
import { DEMO, LOCAL, el, toast } from "./dom.js";

// ================= install as app =================
// The 📲 App button is in the header from the first render (not added when the browser's install offer arrives a
// second later: that made the header jump and taps land on the wrong button). It is only left out when the app is
// already installed (opened from the home screen).
// Tapped: Chrome/Edge/Android with an install offer → the browser's own prompt; anywhere else (iPhone/iPad, Firefox,
// Safari on a Mac, or Chrome before it offers it) → the steps for that platform. The button never waits on the
// browser: a prompt that doesn't answer can't leave it spinning or block the rest of the app.
let installPrompt = null;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const UA = navigator.userAgent;
const isIOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(UA);
const isMacSafari = !isIOS && /Macintosh/.test(UA) && /Safari\//.test(UA) && !/Chrome|Chromium|Edg|Firefox/.test(UA);
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; });
window.addEventListener("appinstalled", () => {
  installPrompt = null; toast("Geïnstalleerd " + APP_ICON);
  document.querySelectorAll(".install-btn").forEach(b => b.remove());
});

// the steps per platform, for when the browser has no install prompt to show
function installSteps() {
  const li = (...k) => el("li", null, ...k), b = t => el("b", null, t);
  const steps = isIOS ? [
    li("Open deze pagina in ", b("Safari"), "."),
    li("Tik onderaan op ", b("Deel"), " (vierkantje met pijltje omhoog)."),
    li("Kies ", b("Zet op beginscherm"), " en tik op ", b("Voeg toe"), "."),
    li("Open de app en log één keer opnieuw in.")]
    : isAndroid ? [
    li("Tik in je browser rechtsboven op het menu (⋮)."),
    li("Kies ‘App installeren’ of ‘Toevoegen aan startscherm’."),
    li("Open Practime daarna vanaf je startscherm.")]
    : isMacSafari ? [
    li("Kies in de menubalk Archief → Voeg toe aan Dock."),
    li("Open Practime daarna vanuit je Dock.")]
    : [
    li("Klik rechts in de adresbalk op het installeer-icoon, of open het menu van je browser (⋮ of …)."),
    li("Kies ‘Practime installeren’ of ‘App installeren’."),
    li("Lukt het niet in deze browser (bv. Firefox)? Open practime.app in Chrome of Edge.")];
  const ov = overlay("Op je beginscherm zetten",
    el("ol", { style: "padding-inline-start:20px;margin:0 0 12px" }, steps),
    // the home-screen app on an iPhone has its own storage: what you made without an account isn't in it
    LOCAL && isIOS ? el("p", { class: "hint" }, "Zonder account zit je werk niet in de app op je beginscherm. Log eerst hier in, dan neem je het mee.") : null,
    el("button", { class: "primary", onclick: () => ov.remove() }, "Oké"));
}

function install() {
  const p = installPrompt;
  if (!p) return installSteps();
  installPrompt = null;   // a prompt can only be shown once
  // not awaited: the button is free again at once, whatever the browser does with its prompt
  Promise.resolve().then(() => p.prompt()).then(() => p.userChoice).catch(() => installSteps());
}

function installButton() {
  if (standalone()) return null;
  return el("button", { type: "button", class: "small install-btn", title: "Op je beginscherm zetten", onclick: () => { install(); } }, "📲", el("span", { class: "add-txt" }, " App"));
}
// not for ?demo (a quick look); without an account it is the real app, so it should work offline too
if ("serviceWorker" in navigator && (!DEMO || LOCAL)) navigator.serviceWorker.register("sw.js").catch(e => console.warn("sw:", e));

export { install, installButton, installPrompt, installSteps, isIOS, standalone };
