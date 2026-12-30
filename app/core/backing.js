import { ensureAudio, master } from "../guitar/sound.js";
import { readBeat } from "../modules/beat-data.js";
import { prefs } from "./dom.js";
import { drum, loadDrums } from "./drums.js";
import { audio, metroOpts, setBeatHook } from "./metronome.js";
import { hushRiff, riffBeat } from "./riff-audio.js";

// ---- what plays along in any exercise: the click, drums, a riff, and the exercise's own notes, each on or off ("Wat speelt mee" on
// the practice screen: screens/play-along.js) ----
// Everything that clicks tells this on every beat (startMetronome, and click() inside startSeq): beat(). With drums on, the
// drums of that one beat are planned; with the click off, the click is left out. Beat by beat, so it follows what the click
// does: a tempo that goes up, quiet bars, a count-in (stays a click), a piece that starts over.
// A drum exercise plays its own groove whole, with core/band.js; it only uses drumsOut() here.
let now = null;               // { node, click, own, bar, riff, drums: { hits, starts, total } | null }: only while its screen (node) is there
let n = 0, played = 0, out = null;   // played: beats since the start, for the riff
// for the screen of `node`. click / own: on or off; drums: a groove (Drumsheet query) or null; riff: a riff (modules/riff-data.js) or null; bar: beats per bar. Works while it plays.
function setBacking(node, { click = true, own = true, drums = null, riff = null, bar = 4 }) {
  const bars = drums ? readBeat(drums) : [];
  if (bars.length) loadDrums();
  // in beats of its own meter (6/8: eighths, like the metronome counts)
  let total = 0;
  const starts = bars.map(b => { const s = total; total += b.count; return s; });
  const hits = bars.flatMap((b, i) => b.hits.map(h => ({ at: starts[i] + h.at * b.unit / 4, v: h.v, dur: h.dur && h.dur * b.unit / 4 })));
  now = { node, click, own, bar, riff, drums: bars.length ? { hits, starts, total } : null };
}
// is there such a choice on this screen?
const backingOn = () => !!now && now.node.isConnected && !hearing;
// "▶ Beluister" in a form over that screen plays the exercise whole, whatever is switched off behind it
let hearing = false;
const setHearing = on => { hearing = on; };
// does the app play the exercise's own notes (the scale, the bass line), or do you?
const ownOn = () => !backingOn() || now.own;
const volume = () => prefs.grooveVol == null ? .8 : +prefs.grooveVol;
function setBackingVolume(v) { prefs.grooveVol = v; if (out) out.gain.setTargetAtTime(v, audio.currentTime, .02); }
// where the drums go: with their own volume, and silent at once when it stops
function drumsOut() {
  ensureAudio();
  if (!out) { out = audio.createGain(); out.gain.value = volume(); out.connect(master); }
  return out;
}
// drums switched off while it plays: also what was planned already
function hush() { if (out) { out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(0, audio.currentTime, .015); const o = out; out = null; setTimeout(() => o.disconnect(), 300); } }
setBeatHook({
  start() { n = played = 0; hush(); hushRiff(); },
  stop() { hush(); hushRiff(); },
  skip() { n++; played++; },   // a quiet bar
  // the metronome's options (count-in, faster, quiet bars) also work in what startSeq plays, on a screen with this choice
  opts: () => backingOn() ? Object.assign({ bar: now.bar }, metroOpts()) : null,
  // a beat at t that lasts `len` s; bar: a bar of the piece starts here (after a pickup, or when it starts over)
  // → true: no click needed
  beat(t, len, bar) {
    if (!backingOn()) return false;
    const d = now.drums;
    if (d) {
      if (bar && !d.starts.includes(n % d.total)) n = 0;
      const p = n % d.total;
      d.hits.forEach(h => { if (h.at >= p - 1e-6 && h.at < p + 1 - 1e-6) drum(t + (h.at - p) * len, h.v, h.dur && h.dur * len, drumsOut()); });
    }
    // a piece that starts over: the riff too, unless a bar of it starts here anyway
    if (now.riff) {
      if (bar && played % now.riff.count) played = 0;
      riffBeat(now.riff, t, len, played);
    }
    n++; played++;
    return !now.click;
  }
});

export { backingOn, drumsOut, hush, ownOn, setBacking, setBackingVolume, setHearing, volume };
