import { partsOf } from "../guitar/tab.js";
import { moduleOf } from "../modules/index.js";
import { route } from "../router.js";
import { toast } from "./dom.js";
import { store } from "./store.js";

// ================= state =================
let meta = { days: [] }, songs = [];
const openSongs = new Set();
async function reload() {
  const r = await store.load();
  meta = Object.assign({ days: [] }, r.meta);
  songs = r.songs.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  route();
}
const secState = (song, key) => (song.sections || {})[key] || {};
async function setSec(song, key, patch, quiet) {
  const sec = Object.assign({}, secState(song, key), patch);
  song.sections = Object.assign({}, song.sections, { [key]: sec });
  song.updated = Date.now();
  if (!quiet) route();
  try { await store.patchSection(song.id, key, sec); }
  catch (e) { toast("Opslaan mislukt: " + (e.code || e.message)); }
}
function defaultTempos(song) {
  const m = moduleOf(song.kind);
  if (m && m.defaultTempos) return m.defaultTempos(song);
  const b = +song.bpm;
  if (!b) return [60, 80, 100];
  return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])];
}
const temposOf = (song, key) => { const st = secState(song, key); return st.tempos && st.tempos.length ? st.tempos : defaultTempos(song); };
const kicker = s => moduleOf(s.kind) ? moduleOf(s.kind).kicker(s) : s.kind === "oefening" ? ["Oefening", s.artist].filter(Boolean).join(" · ") : (s.artist ? s.artist + " – " : "") + s.title;
const practiceHref = (s, sec) => "#/oefen/" + encodeURIComponent(s.id) + "/" + encodeURIComponent(sec.key);
function pinnedParts() {
  const out = [];
  songs.forEach(s => partsOf(s).forEach(sec => { if (secState(s, sec.key).pin) out.push([s, sec]); }));
  return out;
}


export function setSongs(v) { return (songs = v); }
export function setMeta(v) { return (meta = v); }

// Delete a song or exercise (with its files) after asking; back to the list if you were practising it. true = deleted.
async function deleteItem(s) {
  if (!confirm("‘" + s.title + "’ verwijderen? Ook je vinkjes en bestanden hierbij zijn dan weg.")) return false;
  try {
    for (const x of s.files || []) await store.deleteFile(x.id).catch(e => console.warn(e));
    await store.deleteSong(s.id);
    if (location.hash.startsWith("#/oefen/")) location.hash = "#/";
    await reload(); toast("Verwijderd");
    return true;
  } catch (e) { toast("Verwijderen mislukt: " + (e.code || e.message)); return false; }
}

export { deleteItem, defaultTempos, kicker, meta, openSongs, pinnedParts, practiceHref, reload, secState, setSec, songs, temposOf };
