import { click, ensureAudio, master } from "../guitar/sound.js";
import { audio } from "./metronome.js";
import { sampler } from "./sampler.js";

// ---- the drums that play along: Drumsheet's own sounds, so a groove sounds the same here as in its notation ----
// Read from drumsheet.app (soundfont/gunshot-mp3.js: a list of small MP3s by note name, 280 KB; the text is only read, never
// run). Not reachable (offline): the recorded kit in core/drumkit/ (tools/drum-samples.py; CC0, LICENSE-VirtuosityDrums.txt).
const SOUNDS = "https://drumsheet.app/soundfont/gunshot-mp3.js";
// name: [Drumsheet's note (its js/constants.js), recording in core/drumkit, its volume, seconds it may ring]
const DRUMS = {
  kick: [35, 1, .8, .9], snare: [38, 2, .6, .9], accent: [22, 3, .8, 1], ghost: [21, 4, .14, .5], rim: [37, 5, .5, .5],
  rimshot: [106, 3, .7, .6], buzz: [104, 2, .4, .5], flam: [107, 2, .6, .9], drag: [103, 2, .6, .9],
  hat: [42, 6, .26, .5], hatAccent: [108, 6, .4, .5], open: [46, 8, .34, 2], foot: [44, 9, .16, .5],
  ride: [51, 10, .34, 2.5], bell: [53, 11, .4, 2], crash: [49, 12, .5, 3], crash2: [57, 12, .45, 3], stack: [52, 12, .4, .3],
  tom1: [48, 13, .6, 1.2], tom2: [47, 13, .6, 1.2], tom3: [45, 14, .6, 1.5], floor: [43, 14, .7, 1.5], cowbell: [105, 15, .35, .6]
};
// Drumsheet plays every sound equally loud (how loud a drum is, is in the recording), only a ghost note softer
const LOUD = 1.2, GHOST = .6;
const noteName = m => ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"][m % 12] + (Math.floor(m / 12) - 1);
const KIT = sampler({ url: n => new URL("drumkit/d" + n + ".mp3", import.meta.url), notes: Array.from({ length: 15 }, (_, i) => i + 1), below: 0, above: 0 });
let same = null, loading = null, fails = 0;      // same: Drumsheet's sounds, once they're here
const loadDrums = () => loading = loading || (async () => {
  try {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
    const text = await fetch(SOUNDS, { signal: stop.signal }).then(r => r.ok ? r.text() : Promise.reject(new Error(r.status))).finally(() => clearTimeout(timer));
    const files = {};
    for (const [n] of Object.values(DRUMS)) {
      const m = text.match(new RegExp("\"" + noteName(n) + "\"\\s*:\\s*\"(data:audio/[^\"]+)\""));
      if (!m) throw new Error("no " + noteName(n));
      files[n] = m[1];
    }
    const s = sampler({ url: n => files[n], notes: Object.keys(files).map(Number), below: 0, above: 0 });
    await s.load();
    same = s;
  } catch (e) {
    console.warn("drums:", e);
    await KIT.load();
    if (++fails < 4) loading = null;             // the next time you switch them on: try again
  }
})();
let take = 0;
// (out: where it goes, the limiter unless you say otherwise)
// play drum v at t; dur: stop it after that many seconds (an open hi-hat that closes)
function drum(t, v, dur, out) {
  ensureAudio();
  if (v === "click") return click(t, false, "count");
  if (v === "kickFoot") { drum(t, "kick", 0, out); return drum(t, "foot", 0, out); }
  const d = DRUMS[v];
  if (!d) return;
  loadDrums();
  const fade = dur ? .04 : .02;
  if (same && same.play(t, d[0], v === "ghost" ? LOUD * GHOST : LOUD, dur || 3, fade, out || master)) return;
  if (v === "flam" || v === "drag") { drum(Math.max(0, t - .03), "ghost", 0, out); if (v === "drag") drum(Math.max(0, t - .06), "ghost", 0, out); v = "snare"; }
  // two takes of the closed hi-hat in turn
  const n = d[1] === 6 && take++ % 2 ? 7 : d[1];
  if (!fails || !KIT.play(t, n, d[2], Math.min(d[3], dur || d[3]), fade, out || master)) synth(t, v, d[2], out || master);
}
// until the recordings have loaded (or without a connection): a thump for the low drums, a hiss for the rest
let noise = null;
function synth(t, v, vol, out) {
  const g = audio.createGain(), low = /kick|tom|floor/.test(v), len = low ? .2 : /snare|accent|rimshot|buzz/.test(v) ? .14 : .05;
  g.gain.setValueAtTime(vol * .7, t); g.gain.exponentialRampToValueAtTime(.001, t + len); g.connect(out);
  if (low) {
    const o = audio.createOscillator();
    o.frequency.setValueAtTime(v === "kick" ? 130 : 180, t); o.frequency.exponentialRampToValueAtTime(v === "kick" ? 48 : 90, t + len * .7);
    o.connect(g); o.start(t); o.stop(t + len);
  } else {
    if (!noise) { noise = audio.createBuffer(1, audio.sampleRate / 4, audio.sampleRate); const y = noise.getChannelData(0); for (let i = 0; i < y.length; i++) y[i] = Math.random() * 2 - 1; }
    const s = audio.createBufferSource(), f = audio.createBiquadFilter();
    s.buffer = noise; f.type = "highpass"; f.frequency.value = /snare|accent|ghost|rimshot|buzz/.test(v) ? 1500 : 7000;
    s.connect(f).connect(g); s.start(t); s.stop(t + len);
  }
}

export { drum, loadDrums };
