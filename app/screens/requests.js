import { DEMO, el, put, rid, slug, toast } from "../core/dom.js";
import { lang } from "../core/i18n.js";
import { INSTRUMENTS, currentTab, instrumentOf, instrumentsChosen, myInstruments, newItemInstrument, setTab } from "../core/instruments.js";
import { meta, reload, songs } from "../core/state.js";
import { OWNER, store, user } from "../core/store.js";
import { partsOf } from "../guitar/tab.js";
import { moduleOf } from "../modules/index.js";
import { route } from "../router.js";
import { field, overlay } from "./forms.js";
import { IDEA_STATUS, ideasCache, loadIdeas } from "./ideas.js";

// ================= requests ("Mis je iets?") =================
// You describe what you're missing. The agent (agent/triage.mjs, a GitHub Action, roughly every hour) reads it:
// - if existing modules can do it, it answers with a ready-made item or routine: "➕ Toevoegen" adds it;
// - if not, it writes a short spec as a GitHub issue; the owner decides and builds it (with Claude Code); when the
//   issue closes the request says it's ready (or "not built" when closed as not planned).
// A request: gitaar/<uid>/requests/<id> { text, instrument, lang, status, created, updated,
//   reply?, item? (a module item's fields), routine? ({ title, steps }), issue?, error? }
// status: new → answered | waiting (for approval) → building → ready | declined; added = you added the answer.
const REQ_STATUS = {
  new: ["⏳", "Verstuurd · nog geen antwoord"], answered: ["💬", "Antwoord"], waiting: ["🛠", "Moet gebouwd worden · wacht op goedkeuring"],
  building: ["🔨", "Wordt gebouwd"], ready: ["✅", "Klaar · staat in de app"], declined: ["✖", "Niet gebouwd"], added: ["✓", "Toegevoegd"],
  limit: ["⏸", "Even wachten"], error: ["⚠", "Er ging iets mis"]
};
const OPEN_STATUSES = ["new", "waiting", "building"];
let requestsCache = null;   // last list from the store (null = not loaded yet)
async function loadRequests() {
  try { requestsCache = (await store.listRequests()).sort((a, b) => (b.created || 0) - (a.created || 0)); }
  catch (e) { requestsCache = requestsCache || []; }
  return requestsCache;
}

// a request that wants your attention: an answer to add, or news (ready, not built, a problem) from the last 7 days.
// Only those show on the start screen; open ones just wait, and the whole list lives on the ideas board.
function needsLook(r) {
  if ((r.status === "answered" && (r.item || r.routine)) || (r.status === "waiting" && r.item && !r.itemAdded)) return true;
  return ["ready", "declined", "error", "limit"].includes(r.status) && (r.updated || r.created || 0) > Date.now() - 7 * 864e5;
}

// full = every request (ideas board); otherwise only the ones in needsLook, small, at the bottom of the start screen
function requestsSection(full) {
  const wrap = el("div");
  const draw = all => {
    wrap.textContent = "";
    const list = full ? all : all.filter(needsLook);
    if (!list.length) return;   // nothing to see: "Mis je iets?" is behind + (screens/list.js)
    if (full) {
      const box = el("details", { class: "resting" }, el("summary", null, "Jouw vragen · " + list.length));
      list.forEach(r => box.append(requestCard(r)));
      return wrap.append(box);
    }
    put(wrap, el("div", { class: "row", style: "margin:24px 0 8px;justify-content:space-between" },
      el("span", { class: "hint", style: "margin:0" }, "Antwoord op je vraag"),
      el("a", { class: "hint", style: "margin:0", href: "#/ideeen" }, "Alle vragen")));
    list.slice(0, 3).forEach(r => wrap.append(requestCard(r)));
  };
  draw(requestsCache || []);
  // refresh in the background: answers arrive while the app is open
  // a request that went to the ideas board shows the board's status: load the board once if one did
  loadRequests().then(async list => {
    if (list.some(r => r.suggestion) && !ideasCache) await loadIdeas();
    if (wrap.isConnected) draw(list);
  });
  return wrap;
}

// "on the ideas board: planned · 4 votes" (or waiting for approval), with a link to the board
function boardLine(sid) {
  const x = (ideasCache || []).find(y => y.id === sid);
  const [icon, label] = !x ? ["💡", "Op het ideeënbord"] : x.approved ? IDEA_STATUS[x.status] || IDEA_STATUS.open : ["⏳", "Wacht op goedkeuring"];
  return el("p", { class: "hint", style: "margin:6px 0 0" }, el("a", { href: "#/ideeen" }, "💡 Ideeënbord"), " · " + icon + " " + label +
    (x && x.approved ? " · " + (x.votes || 0) + (x.votes === 1 ? " stem" : " stemmen") : ""));
}

function requestCard(r) {
  const [icon, label] = REQ_STATUS[r.status] || REQ_STATUS.new;
  // an answer to add: the item/routine, or a stopgap item while a module waits for approval
  const answer = (r.status === "answered" && (r.item || r.routine)) || (r.status === "waiting" && r.item && !r.itemAdded);
  return el("div", { class: "req" + (answer ? " has-answer" : "") },
    el("div", { class: "req-head" }, el("span", { class: "chip" + (answer || r.status === "ready" ? " ok" : "") }, icon + " " + label),
      el("span", { class: "hint", style: "margin:0" }, r.created ? new Date(r.created).toLocaleDateString() : "")),
    el("p", { class: "req-text", "data-notr": "" }, r.text),
    r.reply ? el("p", { class: "note", "data-notr": "" }, r.reply) : null,
    r.suggestion ? boardLine(r.suggestion) : null,
    answer ? el("div", { class: "row", style: "margin:8px 0 0" },
      el("button", { class: "small primary", onclick: () => addFromRequest(r) }, r.routine ? "➕ Routine toevoegen" : "➕ Toevoegen aan ‘Nu oefenen’")) : null,
    r.status === "ready" ? el("p", { class: "hint" }, "Herlaad de app als je het nog niet ziet.") : null);
}

function requestForm() {
  const open = (requestsCache || []).filter(r => OPEN_STATUSES.includes(r.status)).length;
  if (open >= 3) return toast("Je hebt al 3 vragen open. Wacht even op een antwoord.", 4000);
  // 3 per 30 days, like the agent (agent/triage.mjs LIMITS.perUserPer30Days)
  const recent = (requestsCache || []).filter(r => (r.created || 0) > Date.now() - 30 * 864e5).map(r => r.created).sort();
  const owner = !DEMO && user && (user.email || "").toLowerCase() === OWNER;   // the owner tests freely (the monthly total still counts)
  if (recent.length >= 3 && !owner) return toast("Je kan 3 vragen per maand stellen. Je volgende kan vanaf " + new Date(recent[recent.length - 3] + 30 * 864e5).toLocaleDateString() + ".", 5000);
  const text = el("textarea", { maxlength: 1000, rows: 5, placeholder: "bv. Een oefening waarbij de tempo-trap elke 2 minuten 5 bpm sneller gaat. Of: shuffle-grooves voor drums." });
  const instr = el("select");
  myInstruments().forEach(k => instr.append(el("option", { value: k, selected: k === newItemInstrument() }, INSTRUMENTS[k].icon + " " + INSTRUMENTS[k].name)));
  const send = async () => {
    const t = text.value.trim();
    if (t.length < 10) return toast("Beschrijf het in een paar woorden meer");
    const id = Date.now().toString(36) + "-" + rid();
    const r = { text: t.slice(0, 1000), instrument: instr.value, lang: lang(), status: "new", created: Date.now(), updated: Date.now() };
    try {
      await store.saveRequest(id, r);
      requestsCache = [Object.assign({ id }, r)].concat(requestsCache || []);
      ov.remove(); route();
      toast(DEMO ? "Bewaard. In de demo antwoordt niemand: log in om echt te vragen." : "Verstuurd! Het antwoord komt hier, meestal binnen het uur (soms later).", 4000);
    } catch (e) { toast("Versturen mislukt: " + (e.code || e.message)); }
  };
  const ov = overlay("Mis je iets?",
    el("p", { class: "hint", style: "margin-top:0" }, "Beschrijf wat je zou willen oefenen of wat de app zou moeten kunnen. Claude leest je vraag. Kan het al met wat er is, dan krijg je meteen iets om toe te voegen. Zo niet, dan wordt het gebouwd als de eigenaar het goedkeurt. Je kan 3 vragen per maand stellen."),
    el("label", { class: "field" }, "Je vraag", text),
    myInstruments().length > 1 ? field("Voor", instr) : null,
    el("p", { class: "hint" }, "Alleen je vraag en je instrument gaan naar Claude, plus de namen van je oefeningen (zodat een routine ernaar kan verwijzen). Niet je naam of e-mail. Moet er iets gebouwd worden, dan komt een korte beschrijving (zonder jou) publiek op GitHub."),
    el("div", { class: "row" },
      el("button", { class: "primary", onclick: send }, "Versturen"),
      el("button", { onclick: () => ov.remove() }, "Annuleren")));
  text.focus();
}

// "➕ Toevoegen": the agent's item or routine becomes yours. Checked again here: only known modules, only your items.
async function addFromRequest(r) {
  let shownAfter = null;
  try {
    if (r.item) {
      const m = moduleOf(r.item.kind);
      if (!m) return toast("Dit soort oefening kent de app (nog) niet");
      const data = Object.assign({}, r.item, { updated: Date.now(), created: Date.now(), sections: { main: { pin: true } } });
      data.title = m.title(data);
      await store.saveSong(slug(data.title).slice(0, 40) + "-" + rid().slice(0, 4), data);
      // a drum exercise for someone who only had guitar on: switch drums on, or it would be added but hidden
      const k = instrumentOf(data);
      if (instrumentsChosen() && !meta.instruments.includes(k)) {
        meta.instruments = meta.instruments.concat(k);
        await store.saveMeta({ instruments: meta.instruments });
      }
      shownAfter = k;
    } else if (r.routine) {
      const steps = (r.routine.steps || []).map(st => {
        if (!st.song) return { label: String(st.label || "").slice(0, 80), min: Math.max(1, Math.min(120, +st.min || 5)) };
        const it = songs.find(x => x.id === st.song);
        const sec = it && (partsOf(it).find(p => p.key === st.part) || partsOf(it)[0]);
        return it && sec ? { song: it.id, part: sec.key, min: Math.max(1, Math.min(120, +st.min || 5)) } : null;
      }).filter(Boolean);
      if (!steps.length) return toast("De oefeningen uit dit antwoord bestaan niet meer");
      const list = (meta.routines || []).concat([{ id: rid(), title: String(r.routine.title || "Routine").slice(0, 60), steps }]);
      meta.routines = list;
      await store.saveMeta({ routines: list });
    }
    // a stopgap added while the module waits: the request keeps waiting (so it still becomes "ready" when built)
    const done = r.status === "waiting" ? { itemAdded: Date.now() } : { status: "added" };
    await store.saveRequest(r.id, Object.assign({ updated: Date.now() }, done));
    requestsCache = (requestsCache || []).map(x => x.id === r.id ? Object.assign({}, x, done) : x);
    await reload();
    // on another instrument's tab? go to the one it's on, so you see it
    if (shownAfter && currentTab() !== "all" && currentTab() !== shownAfter) setTab(shownAfter);
    toast(r.routine ? "Routine toegevoegd" : "Toegevoegd aan ‘Nu oefenen’");
  } catch (e) { toast("Toevoegen mislukt: " + (e.code || e.message)); }
}

export { OPEN_STATUSES, REQ_STATUS, addFromRequest, loadRequests, requestCard, requestForm, requestsCache, requestsSection };
