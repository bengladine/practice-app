import { audio } from "./metronome.js";
import { sampler } from "./sampler.js";
import { currentTab } from "./instruments.js";
import { bowed, loadCello } from "../cello/sound.js";
import { ensureAudio, loadStrings, master, pluck } from "../guitar/sound.js";
import { keysSound, loadKeys } from "../piano/sound.js";

// ---- the chimes: "time's up" in a routine, and the celebration when the day counts ----
// Played on the instrument you're practising (the last exercise or song you opened, else the instrument tab you're
// on): a guitar plucks, a piano strikes, a cello bows, drums play a little fill. With no instrument to go by, a
// glockenspiel. The glockenspiel and the drums are recordings too (core/samples/, made by tools/samples.py; CC0):
// the glockenspiel from the Versilian Community Sample Library (LICENSE-VCSL.txt), the drums from Virtuosity
// Drums by Versilian Studios and Karoryfer Samples (LICENSE-VirtuosityDrums.txt). Until a sound has loaded, the
// plucked string plays the chime as before.
const at = name => m => new URL("samples/" + name(m) + ".mp3", import.meta.url);
const GLOCK = sampler({ url: at(m => "k" + m), notes: [79, 84, 91, 96, 103, 108], below: 4, above: 4 });
const DRUM = { 36: "kick", 38: "snare", 45: "ltom", 48: "htom", 49: "crash" };   // General MIDI numbers
const DRUMS = sampler({ url: at(m => "d-" + DRUM[m]), notes: Object.keys(DRUM).map(Number), below: 0, above: 0 });

let last = null;
// the practice screen tells which instrument you're practising (and its sounds start loading)
function practising(ins) { last = ins; loadChime(); }
const chimeIns = () => last || (currentTab() !== "all" ? currentTab() : null);
// fetch the sound of the chime ahead of the moment it rings
function loadChime() {
  const ins = chimeIns();
  if (ins === "drums") return DRUMS.load();
  if (["guitar", "bass", "ukulele"].includes(ins)) return loadStrings(ins);
  if (["piano", "organ"].includes(ins)) return loadKeys(ins);
  if (ins === "voice") return loadKeys("piano");
  if (ins === "cello") return loadCello();
  return GLOCK.load();
}

// per instrument: the lowest note of each chime (a root; "time" adds its fifth and octave, "done" a major arpeggio)
const ROOT = { guitar: [64, 60], bass: [40, 36], ukulele: [72, 72], piano: [76, 72], organ: [76, 72], voice: [76, 72], cello: [57, 48], glock: [88, 84] };
const SHAPE = { time: [[0, 0], [7, .16], [12, .32]], done: [[0, 0], [4, .085], [7, .17], [12, .255]] };
// kind: "time" (a routine step's time is up: clear, a little louder) or "done" (the celebration: quick and soft)
function chime(kind) {
  try {
    ensureAudio();
    const t = audio.currentTime + .03, done = kind === "done", ins = chimeIns();
    if (ins === "drums" && drums(t, done)) return;
    const k = ROOT[ins] ? ins : "glock", root = ROOT[k][done ? 1 : 0], notes = SHAPE[done ? "done" : "time"];
    const vol = done ? .15 : .38, dur = done ? 1.6 : 1.4;
    notes.forEach(([n, dt], i) => {
      const m = root + n, at = t + dt, end = i === notes.length - 1;
      if (["guitar", "bass", "ukulele"].includes(k)) pluck(at, m, k === "bass" ? vol * 1.1 : vol, dur, k);
      else if (k === "cello") bowed(at, m, vol * .8, end ? dur : .4);
      else if (k === "organ") keysSound("organ").note(at, m, vol * .7, end ? dur * .6 : .3);
      else if (k === "glock") { if (!GLOCK.play(at, m, vol * 1.2, dur, .3, master)) pluck(at, m - 12, vol, dur); }
      else keysSound("piano").note(at, m, vol * .75, dur);
    });
  } catch (e) {}
}
// a fill: snare, snare, crash with the kick ("time"); high tom, high tom, low tom, crash with the kick ("done")
function drums(t, done) {
  const v = done ? .35 : .8;
  const hits = done ? [[48, 0], [48, .085], [45, .17], [49, .255], [36, .255]] : [[38, 0], [38, .16], [49, .32], [36, .32]];
  if (!hits.every(([m]) => DRUMS.has(m))) { DRUMS.load(); return false; }
  hits.forEach(([m, dt]) => DRUMS.play(t + dt, m, v * (m === 49 ? 1.2 : 1), m === 49 ? 2.5 : 1, .4, master));
  return true;
}

export { chime, loadChime, practising };
