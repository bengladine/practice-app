import { setBacking, setBackingVolume, volume } from "../core/backing.js";
import { el, prefs, savePrefs } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { libraryVisible } from "../core/library.js";
import { secState, setSec } from "../core/state.js";
import { beatOf, fits, groovesFor } from "../modules/beat-data.js";
import { pickBeat } from "../modules/jam.js";

// ================= the Groove switch on the practice screen: drums instead of the click =================
// One row in the tempo card. Switched on, its settings fold open: which groove, how loud. Coming back later they are
// folded (tap the groove's name to open them). Kept per exercise in secState .groove { on, beat, name }; how loud, and the
// groove you used last (the first choice elsewhere), per device in prefs. meter: which grooves fit (beat-data.js fits).
function grooveRow(item, key, meter) {
  const list = groovesFor(meter), box = el("div", { class: "groove-row" });
  if (!list.length) return box;
  const ok = b => typeof b === "string" && b && fits(b, meter), st = secState(item, key).groove || {}, last = prefs.grooveLast || {};
  const first = ok(st.beat) ? st : ok(last.beat) && !meter.triplets ? last : { beat: list[0].groove, name: "" };
  let on = !!st.on, beat = first.beat, name = first.name || "";
  const nameOf = () => (beatOf(beat) || { name: name || "Groove" }).name;
  const own = [];                       // from the library: not in the list
  const chips = el("div", { class: "jam-beats", role: "group", "aria-label": "Groove" });
  const vol = el("input", { type: "range", min: 0, max: 1, step: .05, value: volume(), class: "mtr-slider", "aria-label": "Volume",
    oninput: () => setBackingVolume(+vol.value), onchange: savePrefs });
  const more = el("div", { class: "groove-more", hidden: true }, chips, el("label", { class: "groove-vol" }, icon("volume", 18), vol));
  const cur = el("button", { type: "button", class: "groove-cur", "aria-expanded": "false", onclick: () => open(more.hidden) });
  const sw = el("input", { type: "checkbox", class: "mtr-sw", role: "switch", checked: on, "aria-label": "Groove", onchange: () => { on = sw.checked; open(on); apply(); } });
  const open = v => { more.hidden = !v; cur.setAttribute("aria-expanded", String(v)); };
  const show = () => {
    cur.hidden = !on; cur.textContent = ""; cur.append(el("span", { "data-notr": "" }, nameOf()), icon("down", 16));
    setBacking(box, on ? beat : null);
  };
  const apply = () => {
    show();
    if (on) { prefs.grooveLast = { beat, name }; savePrefs(); }
    setSec(item, key, { groove: { on, beat, name } }, true);
  };
  const choose = (b, n) => { beat = b; name = n; draw(); apply(); };
  function draw() {
    if (!beatOf(beat) && !own.some(o => o.groove === beat)) own.unshift({ name: nameOf(), groove: beat });
    const left = chips.scrollLeft;
    chips.textContent = "";
    own.concat(list).forEach(b => chips.append(el("button", { type: "button", "aria-pressed": String(b.groove === beat), "data-notr": "",
      onclick: () => choose(b.groove, own.includes(b) ? b.name : "") }, b.name)));
    if (libraryVisible()) chips.append(el("button", { type: "button", onclick: () => pickBeat((q, n) => { choose(q, n); chips.scrollLeft = 0; }, ok) }, icon("library", 16), "Uit de bibliotheek"));
    chips.scrollLeft = left;
  }
  draw(); show();
  box.append(el("div", { class: "groove-head" }, el("b", { class: "grow" }, "Groove"), cur, sw), more);
  return box;
}

export { grooveRow };
