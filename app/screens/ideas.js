import { ask } from "../core/ask.js";
import { DEMO, app, el, toast } from "../core/dom.js";
import { INSTRUMENTS, instrumentLabel } from "../core/instruments.js";
import { store } from "../core/store.js";
import { requestForm, requestsSection } from "./requests.js";

// ================= ideas board (#/ideeen) =================
// What should the app do next? Everyone sees the approved ideas, votes for the ones they want (one vote each) and
// follows the status. New ideas come in through "Mis je iets?": Claude first checks whether it's already possible
// (then you get it right away); if it must be built, the agent puts it here, waiting for the owner's approval.
// The owner approves, sets the status, replies, edits, deletes, and can post ideas directly.
// Data: suggestions/<id> { title, body, uid, instrument, status, approved, votes, reply, created } + votes/<uid>.
const STATUS = { open: ["💡", "Open"], planned: ["🗓", "Gepland"], progress: ["🔨", "Mee bezig"], done: ["✅", "Klaar"], declined: ["✖", "Niet gepland"] };
const CLOSED = ["done", "declined"];
let ideasCache = null, sort = "top";

async function loadIdeas() {
  try { ideasCache = await store.listSuggestions(); } catch (e) { console.warn("ideas:", e); ideasCache = ideasCache || []; }
  return ideasCache;
}

function ideasScreen() {
  const admin = store.isAdmin && store.isAdmin();
  const list = el("div");
  const sortBar = el("div", { class: "seg", style: "margin:0" });
  const draw = () => {
    list.textContent = "";
    const all = (ideasCache || []).slice();
    const by = sort === "top" ? (a, b) => (b.votes || 0) - (a.votes || 0) || (b.created || 0) - (a.created || 0) : (a, b) => (b.created || 0) - (a.created || 0);
    const waiting = all.filter(x => !x.approved).sort(by), open = all.filter(x => x.approved && !CLOSED.includes(x.status)).sort(by), closed = all.filter(x => x.approved && CLOSED.includes(x.status)).sort(by);
    if (waiting.length) {
      list.append(el("p", { class: "label" }, admin ? "Wacht op jouw goedkeuring · " + waiting.length : "Jouw idee, wacht op goedkeuring"));
      waiting.forEach(x => list.append(card(x)));
    }
    list.append(el("p", { class: "label" }, "Ideeën · " + open.length));
    if (!open.length) list.append(el("p", { class: "empty" }, "Nog geen ideeën. Wat mis jij?"));
    open.forEach(x => list.append(card(x)));
    if (closed.length) {
      const more = el("details", { class: "resting" }, el("summary", null, "Klaar of niet gepland · " + closed.length));
      closed.forEach(x => more.append(card(x)));
      list.append(more);
    }
  };
  const drawSort = () => {
    sortBar.textContent = "";
    [["top", "Meeste stemmen"], ["new", "Nieuwste"]].forEach(([k, t]) => sortBar.append(el("button", { type: "button", class: sort === k ? "on" : "", onclick: () => { sort = k; drawSort(); draw(); } }, t)));
  };
  const card = x => {
    const [icon, label] = x.approved ? STATUS[x.status] || STATUS.open : ["⏳", "Wacht op goedkeuring"];
    const ins = INSTRUMENTS[x.instrument];
    const voteBtn = el("button", { class: "idea-vote" + (x.voted ? " on" : ""), disabled: !x.approved, title: x.voted ? "Stem intrekken" : "Stem",
      onclick: async () => {
        const on = !x.voted;
        x.voted = on; x.votes = (x.votes || 0) + (on ? 1 : -1); draw();          // right away; undone if it fails
        try { await store.vote(x.id, on); } catch (e) { x.voted = !on; x.votes += on ? -1 : 1; draw(); toast("Stemmen mislukt: " + (e.code || e.message)); }
      } }, el("span", null, "▲"), el("b", null, String(x.votes || 0)));
    return el("div", { class: "idea" + (CLOSED.includes(x.status) ? " closed" : "") }, voteBtn,
      el("div", { class: "idea-body" },
        el("div", { class: "req-head" }, el("span", { class: "chip" + (x.status === "done" ? " ok" : "") }, icon + " " + label),
          ins ? el("span", { class: "hint ins-label", style: "margin:0" }, instrumentLabel(x.instrument)) : null),
        el("p", { class: "idea-title", "data-notr": "" }, x.title),
        x.body ? el("p", { class: "hint", style: "margin:2px 0 0", "data-notr": "" }, x.body) : null,
        x.reply ? el("p", { class: "note" }, el("b", null, "Antwoord: "), el("span", { "data-notr": "" }, x.reply)) : null,
        admin ? adminTools(x) : null));
  };
  // the owner's tools on every idea: approve, status, reply, edit, delete
  const adminTools = x => {
    const status = el("select");
    Object.entries(STATUS).forEach(([k, [i, t]]) => status.append(el("option", { value: k, selected: k === (x.status || "open") }, i + " " + t)));
    const reply = el("input", { value: x.reply || "", maxlength: 500, placeholder: "Antwoord (optioneel)" });
    const title = el("input", { value: x.title || "", maxlength: 120 }), body = el("textarea", { rows: 2, maxlength: 1000 }, x.body || "");
    const save = async patch => {
      try { await store.saveSuggestion(x.id, patch); Object.assign(x, patch); draw(); toast("Bewaard"); }
      catch (e) { toast("Bewaren mislukt: " + (e.code || e.message)); }
    };
    return el("details", { class: "idea-admin" }, el("summary", { class: "hint" }, "⚙︎ Beheren"),
      el("div", { class: "grid2" }, el("label", { class: "field" }, "Status", status), el("label", { class: "field" }, "Antwoord", reply)),
      el("label", { class: "field" }, "Titel", title), el("label", { class: "field" }, "Uitleg", body),
      el("div", { class: "row" },
        el("button", { class: "small primary", onclick: () => save({ status: status.value, reply: reply.value.trim(), title: title.value.trim().slice(0, 120) || x.title, body: body.value.trim(), approved: true }) },
          x.approved ? "Bewaren" : "✓ Goedkeuren en bewaren"),
        x.approved ? el("button", { class: "small", onclick: () => save({ approved: false }) }, "Verbergen") : null,
        el("button", { class: "small", onclick: async () => {
          if (!(await ask("Dit idee verwijderen?", { yes: "Verwijderen", danger: true }))) return;
          try { await store.deleteSuggestion(x.id); ideasCache = ideasCache.filter(y => y.id !== x.id); draw(); } catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); }
        } }, "🗑 Verwijderen")));
  };
  // the owner can post an idea directly (approved right away), or put Claude's list of ideas on the board at once
  const adminAdd = () => {
    const title = el("input", { maxlength: 120, placeholder: "bv. Ritmedictee voor drums" }), body = el("textarea", { rows: 2, maxlength: 1000 });
    const ins = el("select"); ins.append(el("option", { value: "" }, "Alle instrumenten"));
    Object.entries(INSTRUMENTS).forEach(([k, v]) => ins.append(el("option", { value: k }, v.name)));
    const add = async x => { const id = await store.addSuggestion(x); ideasCache.push(Object.assign({ id, votes: 0, reply: "", created: Date.now(), voted: false }, x)); };
    return el("details", { class: "card", style: "padding:10px 14px" }, el("summary", { class: "hint", style: "cursor:pointer" }, "⚙︎ Zelf een idee toevoegen"),
      el("label", { class: "field" }, "Titel", title), el("label", { class: "field" }, "Uitleg", body), el("label", { class: "field" }, "Instrument", ins),
      el("div", { class: "row" },
        el("button", { class: "small primary", onclick: async () => {
          if (title.value.trim().length < 3) return toast("Een titel van minstens 3 letters");
          try { await add({ title: title.value.trim(), body: body.value.trim(), instrument: ins.value || null, status: "open", approved: true }); title.value = body.value = ""; draw(); }
          catch (e) { toast("Toevoegen mislukt: " + (e.code || e.message)); }
        } }, "Toevoegen"),
        el("button", { class: "small", onclick: async () => {
          const have = new Set((ideasCache || []).map(x => x.title));
          const todo = SEED.filter(([t]) => !have.has(t));
          if (!todo.length) return toast("Die staan er al op");
          if (!(await ask(todo.length + " ideeën uit de lijst van Claude op het bord zetten?", { yes: "Toevoegen" }))) return;
          try { for (const [t, b, i] of todo) await add({ title: t, body: b, instrument: i, status: "open", approved: true }); draw(); toast(todo.length + " ideeën toegevoegd"); }
          catch (e) { toast("Toevoegen mislukt: " + (e.code || e.message)); }
        } }, "📥 Ideeën van Claude")));
  };
  drawSort();
  app.append(el("div", { class: "row", style: "justify-content:space-between;margin:4px 0 12px" },
    el("a", { class: "btn small", href: "#/" }, "← Terug"), el("h1", { style: "margin:0;font-size:1.3rem" }, "💡 Ideeënbord"), el("span")));
  app.append(el("p", { class: "hint", style: "margin-top:0" }, "Wat moet de app nog kunnen? Stem op de ideeën die jij wil: de populairste komen eerst aan de beurt. " +
    "Een nieuw idee? Vraag het via ‘Mis je iets?’: kan het al, dan krijg je het meteen. Anders komt het hier op het bord."));
  app.append(el("div", { class: "row", style: "justify-content:space-between;margin:0 0 10px" }, sortBar, el("button", { class: "small primary", onclick: () => requestForm() }, "✨ Nieuw idee")));
  if (DEMO) app.append(el("p", { class: "hint" }, "Demo: deze ideeën zijn voorbeelden, en je stemmen blijven in deze browser."));
  if (admin) app.append(adminAdd());
  app.append(requestsSection(true));
  app.append(list);
  draw();
  loadIdeas().then(() => { if (list.isConnected) draw(); });
}

// Claude's open ideas (docs/suggestions.md), for the owner to put on the board at once: [title, explanation, instrument]
const SEED = [
  ["Ritmedictee voor drums", "Een maat horen en dan het ritme kiezen of meetikken.", "drums"],
  ["Vingerzetting bij piano-toonladders", "Vingernummers voor beide handen bij elke toonladder, nagekeken door een pianoleraar.", "piano"],
  ["Bladmuziek lezen (piano)", "Een noot op de notenbalk zien en de juiste toets vinden, zoals ‘Noten op de hals’ voor gitaar.", "piano"],
  ["Het bereik van je stem meten", "Zo laag en zo hoog mogelijk zingen; dan kiest de app je stemsoort. Met sirenes en intervallen zingen.", "voice"],
  ["Beschrijf het, Claude maakt de oefening", "In gewone woorden zeggen wat je wil oefenen, en meteen een oefening of routine krijgen.", null],
  ["Een groove per stuk van een liedje", "Bij een drumliedje een andere Drumsheet-groove voor couplet en refrein.", "drums"],
  ["Je eigen ostinato bij onafhankelijkheid", "Een eigen patroon (een Drumsheet-link) als ostinato, of een polyritme.", "drums"],
  ["Ritmes lezen voor gitaar", "Willekeurige strumpatronen lezen en spelen, zoals de leestrainer voor drums.", "guitar"],
  ["Timing via de microfoon", "De app hoort of je sleept of jaagt, bv. ‘tel 3 is te laat’.", null],
  ["Snelheidstraining in de Drumsheet-oefeningen", "Het tempo vanzelf laten oplopen, ook bij grooves, rudimenten en polyritmes.", "drums"],
  ["Kwintolen en septolen", "5 en 7 noten per tel in Drumsheet, voor 5:4 en 7:4 in gewone 4/4.", "drums"]
];

export { STATUS as IDEA_STATUS, ideasCache, ideasScreen, loadIdeas };
