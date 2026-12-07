import { current, route } from "../router.js";
import { overlay } from "../screens/forms.js";
import { APP_ICON } from "./brand.js";
import { DEMO, LOCAL, el, toast } from "./dom.js";

// ================= install as app =================
// Chrome/Edge/Android: the browser's own install prompt. iPhone/iPad: no prompt exists, so show the steps.
let installPrompt = null;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; if (current.screen === "list") route(); });
window.addEventListener("appinstalled", () => { installPrompt = null; toast("Geïnstalleerd " + APP_ICON); if (current.screen === "list") route(); });
function installButton() {
  if (standalone() || (!installPrompt && !isIOS)) return null;
  return el("button", { class: "small", title: "Op je beginscherm zetten", onclick: async () => {
    if (installPrompt) { installPrompt.prompt(); await installPrompt.userChoice.catch(() => {}); installPrompt = null; route(); return; }
    const ov = overlay("Op je beginscherm zetten",
      el("ol", { style: "padding-left:20px;margin:0 0 12px" },
        el("li", null, "Open deze pagina in ", el("b", null, "Safari"), "."),
        el("li", null, "Tik onderaan op ", el("b", null, "Deel"), " (vierkantje met pijltje omhoog)."),
        el("li", null, "Kies ", el("b", null, "Zet op beginscherm"), " en tik op ", el("b", null, "Voeg toe"), "."),
        el("li", null, "Open de app en log één keer opnieuw in.")),
      // the home-screen app on an iPhone has its own storage: what you made without an account isn't in it
      LOCAL ? el("p", { class: "hint" }, "Zonder account zit je werk niet in de app op je beginscherm. Log eerst hier in, dan neem je het mee.") : null,
      el("button", { class: "primary", onclick: () => ov.remove() }, "Oké"));
  } }, "📲", el("span", { class: "add-txt" }, " App"));
}
// not for ?demo (a quick look); without an account it is the real app, so it should work offline too
if ("serviceWorker" in navigator && (!DEMO || LOCAL)) navigator.serviceWorker.register("sw.js").catch(e => console.warn("sw:", e));

export { installButton, installPrompt, isIOS, standalone };
