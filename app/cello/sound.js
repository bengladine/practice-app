import { audio } from "../core/metronome.js";
import { ensureAudio, master } from "../guitar/sound.js";

// ---- a bowed string (cello): a sawtooth through a soft low-pass, a slow bow attack, vibrato after a moment ----
// Not a real cello, but a sustained, warm tone you can tune to and play along with (a pluck would die away).
function bowed(t, midi, vol, dur) {
  ensureAudio();
  vol = vol || .3; dur = Math.max(.15, dur || 1);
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

export { bowed };
