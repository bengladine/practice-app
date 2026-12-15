import { audio } from "../core/metronome.js";
import { ensureAudio, master } from "../guitar/sound.js";
import { LOOPS } from "./samples/loops.js";

// ---- a bowed cello: real recorded notes (cello/samples/), the synth below until they have loaded ----
// The recordings are the University of Iowa Musical Instrument Samples (free for any use, also commercial:
// samples/LICENSE-Iowa-MIS.txt), cut and tuned to exact pitch (A = 440) by tools/cello-samples.py: arco, mf, one
// note every 2-3 semitones, each on the string a cellist in first position would use, the held part evened out.
// Every other note plays the nearest recording a semitone faster or slower. A recording holds the bow for 2.5-3.5 s;
// a longer note repeats a stretch of the held part (samples/loops.js, made seamless by the same script).
const SAMPLES = Object.keys(LOOPS).map(Number);
const GAIN = 2;   // the recordings are evened out to the same loudness; this matches them to the synth's level
const bufs = {};    // midi → { buf, on (s: where its sound starts) }
let loading = null;

// fetch and decode every note once (an exercise calls this when it opens, so the first ▶ already has them).
// Decoded in an OfflineAudioContext: no need to wait for the audio to be unlocked by a tap.
function loadCello() {
  if (loading || typeof fetch !== "function") return loading;
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Off) return (loading = Promise.resolve());
  const ctx = new Off(1, 1, 44100);
  const decode = b => new Promise((ok, fail) => { const p = ctx.decodeAudioData(b, ok, fail); if (p && p.catch) p.catch(fail); });
  loading = Promise.all(SAMPLES.map(m => fetch(new URL("samples/c" + m + ".mp3", import.meta.url))
    .then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))
    .then(decode)
    .then(buf => { bufs[m] = { buf, on: onset(buf) }; })
    .catch(() => {})));   // a note that didn't load: its neighbours (or the synth) play instead
  return loading;
}

// where the sound starts (the same rule as tools/cello-samples.py, which gives the loop points from here): MP3 adds
// a little silence in front, different per browser; starting there keeps the bow on the beat
function onset(buf) {
  const x = buf.getChannelData(0);
  let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > peak * .05) return i / buf.sampleRate;
  return 0;
}

function nearest(midi) {
  let best = null;
  for (const m of SAMPLES) if (bufs[m] && (best === null || Math.abs(m - midi) < Math.abs(best - midi))) best = m;
  return best;
}

function bowed(t, midi, vol, dur) {
  ensureAudio();
  loadCello();
  vol = vol || .3; dur = Math.max(.15, dur || 1);
  const m = nearest(midi);
  if (m === null || Math.abs(m - midi) > 4) return synth(t, midi, vol, dur);
  const s = bufs[m], rate = Math.pow(2, (midi - m) / 12);
  const src = audio.createBufferSource(), g = audio.createGain();
  src.buffer = s.buf; src.playbackRate.value = rate;
  const [loopA, loopB, ready] = LOOPS[m];
  // the recorded bow takes 0.2-0.5 s to reach its level (a slow, long stroke): start 80 ms before that, faded in,
  // so the note speaks on the beat and a short one isn't over before it sounds
  const from = Math.max(0, ready - .08), a = Math.min(.03, dur / 6), r = Math.min(.18, dur / 3);
  if ((loopB - from) / rate < dur + .05) {   // longer than the bow holds in the recording: repeat the held part
    src.loop = true; src.loopStart = s.on + loopA; src.loopEnd = s.on + loopB;
  }
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * GAIN, t + a);
  g.gain.setValueAtTime(vol * GAIN, t + dur - r); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  src.connect(g).connect(master || audio.destination);
  src.start(t, s.on + from); src.stop(t + dur + .05);
}

// the synth: a sawtooth through a soft low-pass, a slow bow attack, vibrato after a moment (until the notes have loaded)
function synth(t, midi, vol, dur) {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const o = audio.createOscillator(), o2 = audio.createOscillator(), lp = audio.createBiquadFilter(), body = audio.createBiquadFilter(), g = audio.createGain();
  o.type = "sawtooth"; o2.type = "sawtooth"; o.frequency.value = f0; o2.frequency.value = f0; o2.detune.value = 6;
  lp.type = "lowpass"; lp.frequency.value = Math.min(4000, f0 * 9); lp.Q.value = .7;
  body.type = "peaking"; body.frequency.value = 220; body.Q.value = 1.2; body.gain.value = 5;   // a hint of a wooden body
  const vib = audio.createOscillator(), vg = audio.createGain();
  vib.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f0 * .004, t + Math.min(.5, dur * .6));
  vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
  const a = Math.min(.09, dur / 3), r = Math.min(.18, dur / 3);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * .5, t + a);
  g.gain.setValueAtTime(vol * .5, t + dur - r); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(lp); o2.connect(lp); lp.connect(body).connect(g).connect(master || audio.destination);
  [o, o2, vib].forEach(x => { x.start(t); x.stop(t + dur + .05); });
}

export { bowed, loadCello };
