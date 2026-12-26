import { el, toast } from "./dom.js";
import { tr } from "./i18n.js";

// ================= asking something =================
// The app's own windows instead of the browser's confirm() and prompt() ("practime.app says…"). A modal <dialog>: it
// lies on top of everything, keeps the focus inside, and Esc, Android's back button or a tap next to it means "no".

// box: what goes between the text and the buttons; onYes(): the answer for the main button (undefined = stay open)
function open(text, { box, yes, no, danger, focus, onYes }) {
  return new Promise(resolve => {
    // the question on top, what comes with it ("Dit kan je niet ongedaan maken.") smaller under it
    const said = tr(text), m = said.match(/^(.+\?)\s+([^?]+)$/s);
    const btn = (label, cls, go) => el("button", { type: "button", class: cls, "data-notr": "", onclick: go }, tr(label));
    let answer = null;
    const end = a => { answer = a; dlg.close(); };
    const noBtn = btn(no || "Annuleren", null, () => end(null));
    const yesBtn = btn(yes, "primary" + (danger ? " danger" : ""), () => { const a = onYes(); if (a !== undefined) end(a); });
    const dlg = el("dialog", { class: "ask", "aria-labelledby": "ask-q" },
      el("div", { class: "ask-in" },
        el("p", { class: "ask-q", id: "ask-q", "data-notr": "" }, m ? m[1] : said),
        m ? el("p", { class: "ask-more", "data-notr": "" }, m[2]) : null,
        box, el("div", { class: "ask-btns" }, noBtn, yesBtn)));
    const away = () => dlg.close();   // to another screen meanwhile (the browser's back button): no
    let downHere = false;
    dlg.addEventListener("pointerdown", e => { downHere = e.target === dlg; });
    dlg.addEventListener("click", e => { if (e.target === dlg && downHere) dlg.close(); });
    // keys stay here: Esc must not close the window behind it as well, nor the space bar start the metronome
    dlg.addEventListener("keydown", e => {
      e.stopPropagation();
      if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); yesBtn.click(); }
    });
    dlg.addEventListener("close", () => { removeEventListener("hashchange", away); dlg.remove(); resolve(answer); });
    addEventListener("hashchange", away);
    document.body.append(dlg);
    dlg.showModal();
    // something you can't get back: the safe button has the focus
    const f = focus || (danger ? noBtn : yesBtn);
    f.focus({ preventScroll: true });
    if (f.select) f.select();
  });
}

// ask("‘X’ verwijderen?", { yes: "Verwijderen", danger: true }) → a promise of true / false
const ask = (text, opts) => open(text, Object.assign({ yes: "Oké" }, opts, { onYes: () => true })).then(a => a === true);
// closing a form with something in it
const askDiscard = () => ask("Wijzigingen weggooien?", { yes: "Weggooien", no: "Blijven bewerken", danger: true });
const askUnsavedFiles = () => ask("Nieuwe bestanden zijn nog niet opgeslagen. Toch sluiten?", { yes: "Sluiten", no: "Blijven bewerken", danger: true });

// one line to fill in → a promise of the text, or null
function askText(text, attrs) {
  const input = el("input", Object.assign({ "aria-labelledby": "ask-q" }, attrs));
  return open(text, { yes: "Verder", box: el("div", { class: "field" }, input), focus: input, onYes: () => input.value.trim() || undefined });
}
// copying didn't work by itself: the text to copy, selected
function showCopy(text, value) {
  const area = el("textarea", { readonly: true, rows: 4, "aria-labelledby": "ask-q" }, value);
  return open(text, { yes: "Kopiëren", no: "Sluiten", box: el("div", { class: "field" }, area), focus: area, onYes: () => {
    area.focus(); area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) {}
    if (!ok) return undefined;   // still selected: copy it with a long press
    toast("Gekopieerd");
    return true;
  } });
}

export { ask, askDiscard, askText, askUnsavedFiles, showCopy };
