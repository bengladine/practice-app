import { audio, setAudio, setMetro, stopMetronome, vizStart } from "../core/metronome.js";
import { OPEN } from "./theory.js";

// ---- sound: plucked strings (Karplus-Strong) + click, scheduled on the audio clock ----
// Karplus-Strong: a short burst of noise fed through a delay line one period long, averaged each round.
// That is how a real string loses its high tones, so it sounds like a plucked guitar string, not a synth.
// Everything goes through a limiter so six strings at once don't distort.
let master = null;
// iPhone/iPad: Web Audio follows the ring/silent switch unless the page says it plays media: the Audio Session API
// (iOS 17+), and for older versions a silent <audio> loop that puts the page in the "playback" category.
let unmuted = false;
function unmute() {
  if (unmuted) return;
  unmuted = true;
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
  if (!/iPad|iPhone|iPod/.test(navigator.userAgent) && !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return;
  try {
    const a = document.createElement("audio");
    a.setAttribute("x-webkit-airplay", "deny"); a.preload = "auto"; a.loop = true; a.volume = 0.01;
    a.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAA==";
    a.play().catch(() => { unmuted = false; });
  } catch (e) {}
}
function ensureAudio() {
  unmute();
  setAudio(audio || new (window.AudioContext || window.webkitAudioContext)());
  audio.resume();
  if (!master) {
    master = audio.createDynamicsCompressor();
    master.threshold.value = -14; master.knee.value = 10; master.ratio.value = 6;
    master.attack.value = .003; master.release.value = .2;
    master.connect(audio.destination);
  }
  return audio;
}
const ksCache = {};
function ksBuffer(midi) {
  if (ksCache[midi]) return ksCache[midi];
  const sr = audio.sampleRate, freq = 440 * Math.pow(2, (midi - 69) / 12);
  const len = Math.floor(sr * 2.5), N = Math.max(2, Math.round(sr / freq));
  const buf = audio.createBuffer(1, len, sr), y = buf.getChannelData(0);
  // pick position: soften the noise burst a bit (a finger/pick, not a hammer)
  let prev = 0;
  for (let i = 0; i < N; i++) { const r = Math.random() * 2 - 1; prev = prev * .45 + r * .55; y[i] = prev; }
  const decay = midi > 64 ? .9955 : .9975;
  for (let i = N; i < len; i++) y[i] = decay * .5 * (y[i - N] + y[i - N + 1]);
  let peak = 0; for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(y[i]));
  if (peak) for (let i = 0; i < len; i++) y[i] /= peak;
  // the loop length is a whole number of samples (and the averaging adds half a sample), so the pitch is
  // slightly off; playing the buffer a touch faster/slower puts it exactly on the note
  buf.rate = freq / (sr / (N - .5));
  return ksCache[midi] = buf;
}
function pluck(t, midi, vol, dur) {
  ensureAudio();
  dur = dur || 2;
  const src = audio.createBufferSource(), g = audio.createGain(), fl = audio.createBiquadFilter();
  src.buffer = ksBuffer(midi);
  src.playbackRate.value = src.buffer.rate || 1;
  fl.type = "lowpass"; fl.frequency.value = 5000;
  g.gain.setValueAtTime(vol || .4, t);
  g.gain.setValueAtTime(vol || .4, t + Math.max(.05, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(.05, dur) + .25);   // damp the string
  src.connect(fl).connect(g).connect(master);
  src.start(t); src.stop(t + Math.min(2.5, dur + .3));
}
// strum a chord shape (low to high, like a downstroke)
// open: the open strings (another tuning or instrument, e.g. a ukulele); default a guitar in standard tuning
function strum(frets, t, vol, dur, open) {
  ensureAudio();
  t = t || audio.currentTime + .03;
  let k = 0;
  frets.forEach((f, s) => { if (f !== "x") pluck(t + (k++) * .028, (open || OPEN)[s] + f, vol || .3, dur || 2.2); });
}
function click(t, accent) {
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = accent ? 1500 : 1000;
  g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + .05);
  o.connect(g).connect(master || audio.destination); o.start(t); o.stop(t + .06);
}
// Runs onStep(i, time) for every step (stepsPerBeat per beat) until stopped; shares the metronome's on/off.
function startSeq(bpm, stepsPerBeat, onStep, onStop) {
  stopMetronome();
  ensureAudio();
  let next = audio.currentTime + 0.12, i = 0;
  const t0 = next;
  const timers = [];
  const later = (t, fn) => timers.push(setTimeout(fn, Math.max(0, (t - audio.currentTime) * 1000)));
  const tick = () => { while (next < audio.currentTime + 0.2) { onStep(i, next, later); next += 60 / bpm / stepsPerBeat; i++; } };
  tick();
  setMetro({ bpm, timer: setInterval(tick, 40), onStop: () => { timers.forEach(clearTimeout); onStop && onStop(); }, visual: { t0, bpm, bar: 4 } });
  vizStart();
}

export { click, ensureAudio, ksBuffer, ksCache, master, pluck, startSeq, strum };
