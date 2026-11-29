import { toast } from "./dom.js";
import { store } from "./store.js";
import { partsOf } from "../guitar/tab.js";
import { route } from "../router.js";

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
  if (song.kind === "noten") return song.mode === "flits" ? [5, 3, 2] : [60, 40, 25];
  const b = +song.bpm;
  if (!b) return [60, 80, 100];
  return [...new Set([Math.round(b * .6 / 5) * 5, Math.round(b * .8 / 5) * 5, b])];
}
const temposOf = (song, key) => { const st = secState(song, key); return st.tempos && st.tempos.length ? st.tempos : defaultTempos(song); };
const kicker = s => s.kind === "toonladder" ? "Toonladder" : s.kind === "akkoorden" ? ({ posities: "Akkoorden · posities", schema: "Akkoordenschema" }[s.mode] || "Akkoorden · wisselen") : s.kind === "noten" ? "Noten op de hals" : s.kind === "oefening" ? ["Oefening", s.artist].filter(Boolean).join(" · ") : (s.artist ? s.artist + " – " : "") + s.title;
const practiceHref = (s, sec) => "#/oefen/" + encodeURIComponent(s.id) + "/" + encodeURIComponent(sec.key);
function pinnedParts() {
  const out = [];
  songs.forEach(s => partsOf(s).forEach(sec => { if (secState(s, sec.key).pin) out.push([s, sec]); }));
  return out;
}


export function setSongs(v) { return (songs = v); }
export function setMeta(v) { return (meta = v); }

export { defaultTempos, kicker, meta, openSongs, pinnedParts, practiceHref, reload, secState, setSec, songs, temposOf };
