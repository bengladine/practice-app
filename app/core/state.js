import { ask } from "./ask.js";
import { partsOf } from "../guitar/tab.js";
import { jamOn, moduleOf } from "../modules/index.js";
import { route } from "../router.js";
import { toast, todayKey } from "./dom.js";
import { store } from "./store.js";

// ================= state =================
let meta = { days: [] }, songs = [];
const openSongs = new Set();
const OLD_PREFIX = { onafhankelijkheid: "Onafhankelijkheid · ", lezen: "Lezen · ", polyritme: "Polyritme ", improviseren: "Improviseren · " };
async function reload() {
  const r = await store.load();
  meta = Object.assign({ days: [] }, r.meta);
  songs = r.songs.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  // titles made before the category moved to the kicker only: shown without it (not saved; editing makes a new title)
  for (const s of songs) { const p = OLD_PREFIX[s.kind]; if (p && (s.kind !== "improviseren" || jamOn()) && typeof s.title === "string" && s.title.startsWith(p)) s.title = s.title.slice(p.length); }
  route();
}
// Coming back to the app: add the practice days saved meanwhile on another device (or another tab), so yesterday
// doesn't show as a rest day here when you practised it elsewhere. Only adds days; redraws the main screen.
let daysCheck = 0;
async function refreshDays() {
  if (!store || !store.loadDays || Date.now() - daysCheck < 30000) return;
  daysCheck = Date.now();
  try {
    const have = new Set(meta.days || []), add = (await store.loadDays()).filter(d => !have.has(d));
    if (!add.length) return;
    meta.days = [...have, ...add].sort();
    if (!location.hash || location.hash === "#/") route();
  } catch (e) { console.warn("dagen:", e); }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshDays(); });
const secState = (song, key) => (song.sections || {})[key] || {};
// Check-ups ("Even checken"): something you can do comes back after a week, then 2 weeks, a month, 2 and 4 months, as
// long as it's still good (coming back after a gap makes it stick: docs/practice-research.md). checkNext = when.
const DAY = 864e5, CHECK_DAYS = [7, 14, 30, 60, 120];
const isHw = song => String(song.id).startsWith("hw~");
// the days a part was practised, with or without today (the last 60)
const pracDays = (st, on) => (st.prac || []).filter(d => d !== todayKey).concat(on ? todayKey : []).slice(-60);
// a part played for a minute (core/playtime.js), or ticked by hand on the streak card: today counts for it, quietly
async function markPractised(song, key, on = true) {
  const st = secState(song, key);
  if (song.viewOnly || isHw(song) || !songs.some(s => s.id === song.id) || (st.prac || []).includes(todayKey) === on) return;
  const sec = Object.assign({}, st, { prac: pracDays(st, on) });
  song.sections = Object.assign({}, song.sections, { [key]: sec });
  try { await store.patchSection(song.id, key, sec); }
  catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
}
async function setSec(song, key, patch, quiet) {
  const prev = secState(song, key);
  if (patch.done === true && !prev.done && !String(song.id).startsWith("hw~")) Object.assign(patch, { checkNext: Date.now() + CHECK_DAYS[0] * DAY, checkStep: 0 });
  if (patch.done === false && prev.done) Object.assign(patch, { checkNext: null, checkStep: null });
  const sec = Object.assign({}, prev, patch);
  // the teacher looking at a student's exercise (screens/preview.js): only on screen, nothing saved, not practising
  if (song.viewOnly) { song.sections = Object.assign({}, song.sections, { [key]: sec }); if (!quiet) route(); return; }
  // real practice marks today (and queues "Goed geoefend!"): a tempo ticked, a clean run, "Kan ik", 1-minute changes,
  // a check-up answered (not pinning, settings or notes)
  const more = (a, b) => (a || []).length > (b || []).length;
  if (more(patch.ticks, prev.ticks) || (patch.done === true && !prev.done) || more(patch.runs, prev.runs) || more(patch.beatsOk, prev.beatsOk) || patch.checked || patch.reached ||
      (patch.clean && Object.keys(patch.clean).some(k => (patch.clean[k] || 0) > ((prev.clean || {})[k] || 0)))) {
    import("../screens/celebrate.js").then(m => m.practised());
    // when each part was practised (core/due.js); homework is kept with the teacher's entry, not here
    if (!isHw(song)) sec.prac = pracDays(prev, true);
    // a part planned for today in a goal: ticked there too (screens/goals.js)
    import("../screens/goals.js").then(m => m.practisedPart(song.id, key));
  }
  song.sections = Object.assign({}, song.sections, { [key]: sec });
  song.updated = Date.now();
  if (!quiet) route();
  try { await store.patchSection(song.id, key, sec); }
  catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
}
function defaultTempos(song) {
  const m = moduleOf(song.kind);
  if (m && m.defaultTempos) return m.defaultTempos(song);
  // the ladder from start to target tempo that the drums form made (screens/drum-form.js)
  if (Array.isArray(song.tempos) && song.tempos.length) return song.tempos;
  const b = +song.bpm;
  if (!b) return [60, 80, 100];
  return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])];
}
const temposOf = (song, key) => { const st = secState(song, key); return st.tempos && st.tempos.length ? st.tempos : defaultTempos(song); };
const kicker = s => moduleOf(s.kind) ? moduleOf(s.kind).kicker(s) : s.kind === "oefening" ? ["Oefening", s.artist].filter(Boolean).join(" · ") : (s.artist ? s.artist + " – " : "") + s.title;
const practiceHref = (s, sec) => "#/oefen/" + encodeURIComponent(s.id) + "/" + encodeURIComponent(sec.key);
// due check-ups: the parts you can do whose check-up date has passed, the longest overdue first
const dueChecks = () => songs.flatMap(s => partsOf(s).map(sec => [s, sec, secState(s, sec.key)]))
  .filter(([, , st]) => st.done && st.checkNext && st.checkNext <= Date.now()).sort((a, b) => a[2].checkNext - b[2].checkNext).map(([s, sec]) => [s, sec]);
// the answer: still good → the next check-up further away; not anymore → back to practising (pinned)
function checkAnswer(song, key, good) {
  const st = secState(song, key), step = Math.min((st.checkStep || 0) + 1, CHECK_DAYS.length - 1);
  return good ? setSec(song, key, { checkNext: Date.now() + CHECK_DAYS[step] * DAY, checkStep: step, checked: Date.now() })
    : setSec(song, key, { done: false, pin: true });
}
function pinnedParts() {
  const out = [];
  songs.forEach(s => partsOf(s).forEach(sec => { if (secState(s, sec.key).pin) out.push([s, sec]); }));
  return out;
}


export function setSongs(v) { return (songs = v); }
export function setMeta(v) { return (meta = v); }

// Delete a song or exercise (with its files) after asking; back to the list if you were practising it. true = deleted.
async function deleteItem(s) {
  if (!(await ask("‘" + s.title + "’ verwijderen? Ook je vinkjes en bestanden hierbij zijn dan weg.", { yes: "Verwijderen", danger: true }))) return false;
  try {
    for (const x of s.files || []) await store.deleteFile(x.id).catch(e => console.warn(e));
    await import("../screens/riffs.js").then(m => m.dropRiffFiles(Object.values(s.sections || {}).flatMap(x => (x && x.riffs) || []), s.id));
    await store.deleteSong(s.id);
    if (location.hash.startsWith("#/oefen/")) location.hash = "#/";
    await reload(); toast("Verwijderd");
    return true;
  } catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); return false; }
}

export { checkAnswer, deleteItem, dueChecks, defaultTempos, kicker, markPractised, meta, openSongs, pinnedParts, practiceHref, reload, secState, setSec, songs, temposOf };
