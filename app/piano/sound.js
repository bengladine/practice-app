import { audio } from "../core/metronome.js";
import { sampler } from "../core/sampler.js";
import { ensureAudio, master } from "../guitar/sound.js";
import { LOOPS } from "./samples/organ-loops.js";

// ---- recorded piano and organ (piano/samples/, made by tools/samples.py; CC0, samples/LICENSE-VCSL.txt) ----
// The piano: a Steinway B from the Versilian Community Sample Library, every whole tone from A#1 to C7.
// The organ: a pipe organ from the same library (sampled by Simon Dalzell), every minor third from C1 to C6, with a
// seamless loop so a note sounds as long as it's held. Shares the audio clock and the limiter with the guitar,
// so the metronome and the tempo ladder work the same. Until the notes have loaded, the synths below play.
const at = name => m => new URL("samples/" + name + m + ".mp3", import.meta.url);
const PIANO = sampler({ url: at("p"), notes: Array.from({ length: 32 }, (_, i) => 34 + 2 * i), below: 6, above: 6 });
const ORGAN = sampler({ url: at("o"), notes: Object.keys(LOOPS).map(Number), below: 6, above: 8, loops: LOOPS });
const PIANO_GAIN = 1.9, ORGAN_GAIN = 2.4;   // the recordings are evened out to the same loudness; this matches them to the synths
// fetch the notes ahead of the first one (an exercise calls this when it opens)
const loadKeys = ins => (ins === "organ" ? ORGAN : PIANO).load();

// ---- the piano synth: a few harmonics with a hammer attack and a decay that is longer for low notes ----
const PARTIALS = [[1, 1], [2, .45], [3, .25], [4, .12], [5, .06], [6, .035]];
function piano(t, midi, vol, dur) {
  ensureAudio();
  vol = vol || .35;
  if (PIANO.play(t, midi, vol * PIANO_GAIN, Math.min(dur || 3.5, 3.5), .3, master)) return;   // key released: damper
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const decay = Math.max(.5, 2.6 - (midi - 36) * .035);         // seconds to fade: ~2.6 s at C2, ~1 s at C6
  const hold = Math.min(dur || decay, decay);
  const out = audio.createGain(), fl = audio.createBiquadFilter();
  fl.type = "lowpass";
  fl.frequency.setValueAtTime(Math.min(9000, f0 * 9), t);
  fl.frequency.exponentialRampToValueAtTime(Math.max(600, f0 * 2.5), t + hold);   // brighter at the strike
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(vol, t + .004);
  out.gain.exponentialRampToValueAtTime(vol * .35, t + .25);
  out.gain.exponentialRampToValueAtTime(.0001, t + hold + .3);   // key released: damper
  fl.connect(out).connect(master);
  for (const [n, a] of PARTIALS) {
    const fn = f0 * n * (1 + .0004 * n * n);                       // a touch of string stiffness: partials slightly sharp
    if (fn > 16000) break;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = "sine"; o.frequency.value = fn;
    g.gain.value = a / (1 + (midi - 60) * .01 * n);               // high notes: fewer overtones
    o.connect(g).connect(fl); o.start(t); o.stop(t + hold + .35);
  }
  // the hammer: a very short noise tick
  const len = Math.floor(audio.sampleRate * .02), buf = audio.createBuffer(1, len, audio.sampleRate), y = buf.getChannelData(0);
  for (let i = 0; i < len; i++) y[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const nz = audio.createBufferSource(), ng = audio.createGain(), nf = audio.createBiquadFilter();
  nz.buffer = buf; nf.type = "bandpass"; nf.frequency.value = Math.min(4000, f0 * 4); ng.gain.value = vol * .25;
  nz.connect(nf).connect(ng).connect(master); nz.start(t);
}
// a chord: all at once (spread 8 ms, like a real hand)
function pianoChord(t, midis, vol, dur) { midis.forEach((m, i) => piano(t + i * .008, m, (vol || .3) / Math.sqrt(midis.length) * 1.4, dur)); }

// ---- the organ synth: drawbar-style registers (16', 8', 4', 2 2/3', 2'), no decay: the note sounds as long as it's held ----
// A soft attack and release (a pipe speaking), a slow tremulant-free sound. Low notes (the pedal, below C3) get
// more of the 16'; high ones less, so the bass is round and the treble doesn't shriek.
const STOPS = [[.5, .55], [1, 1], [2, .5], [3, .22], [4, .18]];
function organ(t, midi, vol, dur) {
  ensureAudio();
  dur = Math.max(.08, dur || .9);
  if (ORGAN.play(t, midi, (vol || .3) * ORGAN_GAIN, dur, .08, master)) return;
  vol = (vol || .3) * .55;
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const out = audio.createGain(), fl = audio.createBiquadFilter();
  fl.type = "lowpass"; fl.frequency.value = Math.min(9000, 2400 + f0 * 3);
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(vol, t + .025);
  out.gain.setValueAtTime(vol, t + dur);
  out.gain.linearRampToValueAtTime(0, t + dur + .07);
  fl.connect(out).connect(master);
  for (const [n, a] of STOPS) {
    const f = f0 * n;
    if (f > 12000 || f < 25) continue;
    const g = audio.createGain(), o = audio.createOscillator();
    g.gain.value = a * (n === .5 ? (midi < 48 ? 1 : .35) : 1) * (midi > 72 && n > 2 ? .5 : 1);
    o.type = "sine"; o.frequency.value = f; o.connect(g).connect(fl); o.start(t); o.stop(t + dur + .1);
  }
}
function organChord(t, midis, vol, dur) { midis.forEach(m => organ(t, m, (vol || .3) / Math.sqrt(midis.length) * 1.3, dur)); }

// the sound for a keyboard instrument: { note(t, midi, vol, dur), chord(t, midis, vol, dur) }
const keysSound = ins => ins === "organ" ? { note: organ, chord: organChord } : { note: piano, chord: pianoChord };

export { keysSound, loadKeys, organ, organChord, piano, pianoChord };
