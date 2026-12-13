import { addDays, today, todayKey, ymd } from "./dom.js";
import { lang } from "./i18n.js";
import { meta } from "./state.js";
import { store } from "./store.js";

// ================= minutes played, per day =================
// meta.played = {"YYYY-MM-DD": {ex, free, tags, note}}
//   ex    minutes on exercise screens (core/playtime.js counts them; this device's count, the highest one wins)
//   free  minutes of "Gewoon spelen" (screens/freeplay.js) and "Vrij spelen" routine steps
//   tags  what you played freely (e.g. "Jammen"), note: a line of your own
// Only the last DAYS days are kept. The day itself still counts through meta.days (the streak), as before.
// A teacher gets a copy of the minutes only (core/homework.js copyPlayed): no tags, no note.
const DAYS = 120;
const playedOn = (k = todayKey) => (meta.played || {})[k] || {};
function savePlayed(k, patch) {
  const all = Object.assign({}, meta.played || {}), cut = ymd(addDays(today, -DAYS));
  all[k] = Object.assign({}, all[k], patch);
  for (const d in all) if (d < cut) delete all[d];
  meta.played = all;
  return store.saveMeta({ played: all }).catch(err => console.warn("gespeeld:", err));
}
// add minutes of free playing to today (and what it was, if you said)
function addFree(min, tags, note) {
  const d = playedOn(), patch = { free: (d.free || 0) + Math.max(0, Math.round(min)) };
  if (tags) patch.tags = tags;
  if (note != null) patch.note = note;
  return savePlayed(todayKey, patch);
}
// what you played today: the tags and note only (the minutes are added already)
const tagFree = (tags, note) => savePlayed(todayKey, { tags, note });
// minutes on exercise screens today: never lower than what is saved (another device may have counted more)
function syncExercise(min) {
  if (min > (playedOn().ex || 0)) savePlayed(todayKey, { ex: min });
}
// the minutes per kind from Monday of this week: {ex, free}
function weekMinutes(played = meta.played) {
  const mon = ymd(addDays(today, -((today.getDay() + 6) % 7))), sum = { ex: 0, free: 0 };
  for (const [d, v] of Object.entries(played || {})) if (d >= mon) { sum.ex += +v.ex || 0; sum.free += +v.free || 0; }
  return sum;
}
// 100 → "1 u 40" ("1 h 40" in other languages), 55 → "55 min"; shown as is (data-notr)
const hm = m => m >= 60 ? Math.floor(m / 60) + (lang() === "nl" ? " u" : " h") + (m % 60 ? " " + (m % 60) : "") : m + " min";

export { addFree, hm, playedOn, savePlayed, syncExercise, tagFree, weekMinutes };
