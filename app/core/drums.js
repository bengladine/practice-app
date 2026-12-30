import { click, ensureAudio, master } from "../guitar/sound.js";
import { audio } from "./metronome.js";
import { sampler } from "./sampler.js";

// ---- a recorded drum kit to jam along with (core/drumkit/, made by tools/drum-samples.py; CC0, LICENSE-VirtuosityDrums.txt) ----
// A real jazz kit. The recordings all have the same peak; how loud each drum plays is set here.
const KIT = sampler({ url: n => new URL("drumkit/d" + n + ".mp3", import.meta.url), notes: Array.from({ length: 15 }, (_, i) => i + 1), below: 0, above: 0 });
const loadDrums = () => KIT.load();
// name: [recording, volume, seconds it may ring]
const DRUMS = {
  kick: [1, .8, .9], snare: [2, .6, .9], accent: [3, .8, 1], ghost: [4, .14, .5], rim: [5, .5, .5],
  hat: [6, .26, .5], hatAccent: [6, .4, .5], open: [8, .34, 2], foot: [9, .16, .5],
  ride: [10, .34, 2.5], bell: [11, .4, 2], crash: [12, .5, 3], tom1: [13, .6, 1.2], tom2: [14, .6, 1.5], floor: [14, .7, 1.5], cowbell: [15, .35, .6]
};
let take = 0;
// (out: where it goes, the limiter unless you say otherwise)
// play drum v at t; dur: stop it after that many seconds (an open hi-hat that closes)
function drum(t, v, dur, out) {
  ensureAudio();
  if (v === "click") return click(t, false);
  if (v === "kickFoot") { drum(t, "kick", 0, out); return drum(t, "foot", 0, out); }
  if (v === "flam") { drum(Math.max(0, t - .03), "ghost", 0, out); return drum(t, "snare", 0, out); }
  const d = DRUMS[v];
  if (!d) return;
  // two takes of the closed hi-hat in turn
  const n = d[0] === 6 && take++ % 2 ? 7 : d[0], ring = Math.min(d[2], dur || d[2]);
  if (!KIT.play(t, n, d[1], ring, dur ? .04 : .02, out || master)) synth(t, v, d[1], out || master);
}
// until the recordings have loaded (or without a connection): a thump for the low drums, a hiss for the rest
let noise = null;
function synth(t, v, vol, out) {
  const g = audio.createGain(), low = /kick|tom|floor/.test(v), len = low ? .2 : /snare|accent/.test(v) ? .14 : .05;
  g.gain.setValueAtTime(vol * .7, t); g.gain.exponentialRampToValueAtTime(.001, t + len); g.connect(out);
  if (low) {
    const o = audio.createOscillator();
    o.frequency.setValueAtTime(v === "kick" ? 130 : 180, t); o.frequency.exponentialRampToValueAtTime(v === "kick" ? 48 : 90, t + len * .7);
    o.connect(g); o.start(t); o.stop(t + len);
  } else {
    if (!noise) { noise = audio.createBuffer(1, audio.sampleRate / 4, audio.sampleRate); const y = noise.getChannelData(0); for (let i = 0; i < y.length; i++) y[i] = Math.random() * 2 - 1; }
    const s = audio.createBufferSource(), f = audio.createBiquadFilter();
    s.buffer = noise; f.type = "highpass"; f.frequency.value = /snare|accent|ghost/.test(v) ? 1500 : 7000;
    s.connect(f).connect(g); s.start(t); s.stop(t + len);
  }
}

export { drum, loadDrums };
