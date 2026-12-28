import { el, rid, slug } from "../core/dom.js";
import { reload, songs } from "../core/state.js";
import { store } from "../core/store.js";
import { partsOf } from "../guitar/tab.js";
import { instrumentsOf, moduleOf } from "./index.js";
import { OSTINATOS } from "./independence-data.js";
import { PRESETS } from "./polyrhythm-data.js";
import { LEVELS } from "./reading-data.js";
import { RUDIMENTS } from "./rudiment-data.js";

// ================= built-in exercises =================
// The exercises a module can make by itself, ready to pick (the library's categories, a routine's step picker),
// before they are yours. Picking one saves it as your own item (addPreset).

// a new item from a module's form with its defaults (+ the fields in over), as the form would save it; null if it can't
function makeItem(kind, over, ins, target) {
  const m = moduleOf(kind);
  if (!m || !instrumentsOf(m).includes(ins)) return null;
  try {
    const s = Object.assign({}, over, target ? { bpm: target } : {});
    const d = m.form(s, el("div"), ins).read();
    if (!d) return null;
    const data = Object.assign({ kind: m.kind }, d, over, target && d.bpm != null ? { bpm: target } : {});
    if (m.instruments) data.instrument = ins;
    data.title = m.title(data);
    return data;
  } catch (e) { console.warn("preset:", kind, e); return null; }
}

// per instrument: [kind, category name, the fields of each preset]
const CATEGORIES = {
  drums: [
    ["rudiment", "Rudimenten", () => RUDIMENTS.filter(r => r.id !== "eigen").map(r => ({ rud: r.id }))],
    ["polyritme", "Polyritmes", () => PRESETS.map(([a, b]) => ({ a, b }))],
    ["onafhankelijkheid", "Onafhankelijkheid", () => OSTINATOS.map(o => ({ ost: o[0], voice: o[3].S ? "kick" : "snare" }))],   // an ostinato with snare: variations on the bass drum
    ["lezen", "Lezen", () => LEVELS.map(l => ({ level: l[0] }))]
  ]
};
const cache = {};
// [{ kind, name, items: [data…] }] for an instrument (empty when it has none)
function presetGroups(ins) {
  if (!cache[ins]) cache[ins] = (CATEGORIES[ins] || []).map(([kind, name, list]) =>
    ({ kind, name, items: list().map(o => makeItem(kind, o, ins)).filter(Boolean) })).filter(g => g.items.length);
  return cache[ins];
}
// the item of yours that is this preset (same kind and title), if you have it
const ownPreset = data => songs.find(s => s.kind === data.kind && s.title === data.title && (!data.beat || s.beat === data.beat) && (!data.instrument || !s.instrument || s.instrument === data.instrument));
// make it yours (or use the one you have): { item, part }
async function addPreset(data, pin) {
  const have = ownPreset(data);
  if (have) return { item: have, part: partsOf(have)[0].key };
  const id = slug(data.title).slice(0, 40) + "-" + rid().slice(0, 4);
  const item = Object.assign({}, data, { created: Date.now(), updated: Date.now(), sections: pin ? { main: { pin: true } } : {} });
  await store.saveSong(id, item);
  await reload();
  const saved = songs.find(s => s.id === id) || Object.assign({ id }, item);
  return { item: saved, part: partsOf(saved)[0].key };
}

export { addPreset, makeItem, ownPreset, presetGroups };
