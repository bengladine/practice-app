import { ensureAudio, master } from "../guitar/sound.js";
import { readBeat } from "../modules/beat-data.js";
import { prefs } from "./dom.js";
import { drum, loadDrums } from "./drums.js";
import { audio, setBeatHook } from "./metronome.js";

// ---- a drum groove instead of the click, in any exercise (the Groove switch: screens/groove-row.js) ----
// Everything that clicks tells this on every beat (startMetronome, and click() inside startSeq): beat(). With a groove on,
// the drums of that one beat are planned and the click is left out. Beat by beat, so it follows what the click does: a
// tempo that goes up, quiet bars, a count-in (stays a click), a piece that starts over.
let now = null;               // { node, bars, starts, total }: only while the screen it belongs to (node) is there
let n = 0, out = null;
// a groove (Drumsheet query) for the screen of `node`; null = the click again. Works while it plays.
function setBacking(node, groove) {
  const bars = groove ? readBeat(groove) : [];
  if (!bars.length) { now = null; return; }
  loadDrums();
  // in beats of its own meter (6/8: eighths, like the metronome counts)
  let total = 0;
  const starts = bars.map(b => { const s = total; total += b.count; return s; });
  const hits = bars.flatMap((b, i) => b.hits.map(h => ({ at: starts[i] + h.at * b.unit / 4, v: h.v, dur: h.dur && h.dur * b.unit / 4 })));
  now = { node, hits, starts, total };
}
const backingOn = () => !!now && now.node.isConnected;
const volume = () => prefs.grooveVol == null ? .8 : +prefs.grooveVol;
function setBackingVolume(v) { prefs.grooveVol = v; if (out) out.gain.setTargetAtTime(v, audio.currentTime, .02); }
setBeatHook({
  start() { n = 0; this.stop(); },
  // stopping is at once, also for what was planned already
  stop() { if (out) { out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(0, audio.currentTime, .015); const o = out; out = null; setTimeout(() => o.disconnect(), 300); } },
  skip() { n++; },   // a quiet bar
  // a beat at t that lasts `len` s; bar: a bar of the piece starts here (after a pickup, or when it starts over)
  beat(t, len, bar) {
    if (!backingOn()) return false;
    ensureAudio();
    if (!out) { out = audio.createGain(); out.gain.value = volume(); out.connect(master); }
    if (bar && !now.starts.includes(n % now.total)) n = 0;
    const p = n++ % now.total;
    now.hits.forEach(h => { if (h.at >= p - 1e-6 && h.at < p + 1 - 1e-6) drum(t + (h.at - p) * len, h.v, h.dur && h.dur * len, out); });
    return true;
  }
});

export { backingOn, setBacking, setBackingVolume, volume };
