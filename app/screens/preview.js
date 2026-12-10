import { app, el, toast } from "../core/dom.js";
import { exerciseItem, setVerdict } from "../core/homework.js";
import { libraryVisible, loadOpen } from "../core/library.js";
import { moduleOf } from "../modules/index.js";
import { addExerciseToMine, shareExercise } from "./library.js";
import { messageCard } from "./messages.js";
import { practiceScreen } from "./practice.js";

// ================= one homework exercise, as the student sees it =================
// #/leraar/<sid>/bekijk/<hid>/<i>: tap an exercise on a student's page (screens/teacher.js) and it opens like the
// student's practice screen: the goal and notes, the notation (playable), the tempo steps they ticked, their best
// tempo ("Lukt al op"), the teacher's "In de les" verdict, and the conversation, where the teacher can answer.
// Read only: ticking stays the student's (core/state.js setSec).

const routineRow = rl => el("div", { class: "rrow" }, el("span", { class: "grow" },
  el("div", { class: "kicker" }, "Routine · " + rl.n + (rl.n === 1 ? " stap" : " stappen") + " · " + rl.min + " min"),
  el("div", { class: "p", "data-notr": "", style: "white-space:normal" }, rl.text)));

// one exercise, as the student sees it, read only (screens/practice.js opts.view), with the conversation under it
function previewExercise(e, hid, i) {
  const hw = e.homework.find(h => h.id === hid), back = () => { location.hash = "#/leraar/" + encodeURIComponent(e.id); };
  if (!hw || !hw.exercises[i]) { app.append(el("p", { class: "error" }, "Deze oefening bestaat niet meer. ", el("a", { href: "#/leraar/" + encodeURIComponent(e.id) }, "Terug"))); return; }
  const item = Object.assign(exerciseItem(e, hw, i), { viewOnly: true });
  practiceScreen(item, { key: "main", title: item.title, text: "" }, { hw: true, view: true, back });
  app.insertBefore(el("p", { class: "hw-always", style: "margin:0 0 12px" }, "👀",
    el("span", null, "Leraar-weergave: je ziet wat je leerling aanvinkt. Aanvinken kan hier niet, antwoorden op vragen wel.")), app.children[1] || null);
  const redraw = () => { const y = window.scrollY; app.textContent = ""; previewExercise(e, hid, i); window.scrollTo(0, y); };
  // in the lesson: does it sit? "Nog niet" ones are offered again under + Huiswerk (you choose which to take along)
  const v = hw.exercises[i].verdict || null;
  const judge = val => async () => {
    try { await setVerdict(e, hw, i, val); redraw(); }
    catch (err) { toast("Opslaan mislukt: " + (err.code || err.message)); }
  };
  app.insertBefore(el("section", { class: "card" },
    el("p", { class: "label", style: "margin-top:0" }, "In de les"),
    el("div", { class: "row", style: "margin:0" },
      el("button", { class: v === "ok" ? "primary" : "", "aria-pressed": String(v === "ok"), onclick: judge("ok") }, "✓ Kan het"),
      el("button", { class: v === "again" ? "primary" : "", "aria-pressed": String(v === "again"), onclick: judge("again") }, "↻ Nog niet")),
    el("p", { class: "hint", style: "margin:8px 0 0" }, v === "again" ? "Bij + Huiswerk kan je deze oefening opnieuw meegeven." : v === "ok" ? "Afgerond: ze verdwijnt uit wat je leerling blijft oefenen." : "Alleen jij ziet dit.")),
    app.children[2] || null);
  // for yourself: into your own list, or (what the app makes) into the library
  const ex = hw.exercises[i], share = el("span", { style: "display:contents" });
  const showShare = () => { share.textContent = ""; if (moduleOf(ex.kind) && libraryVisible()) share.append(el("button", { onclick: () => shareExercise(ex) }, "📤 Delen in de bibliotheek")); };
  showShare();
  loadOpen().then(showShare).catch(() => {});
  app.append(el("section", { class: "card" },
    el("p", { class: "label", style: "margin-top:0" }, "Voor jezelf"),
    el("div", { class: "row", style: "margin:0" }, el("button", { onclick: () => addExerciseToMine(ex) }, "➕ In mijn oefenlijst"), share)));
  app.append(messageCard(e, hw, i, "teacher", redraw, { student: e.name }));
}
export { previewExercise, routineRow };
