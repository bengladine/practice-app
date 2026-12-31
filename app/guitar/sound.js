import { audio, barPlan, beatHook, beatMissing, countInFrom, metro, setAudio, setMetro, stopMetronome, vizStart } from "../core/metronome.js";
import { sampler } from "../core/sampler.js";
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
// ---- a real guitar: recorded notes of a steel-string acoustic (guitar/samples/), for ins = "guitar" ----
// A Martin HD-28 sampled by Jeff Learman (CC0: free for any use, also commercial; samples/LICENSE-Martin-HD28.txt),
// tuned to exact pitch and rung out to silence by tools/guitar-samples.py. One note every 3 semitones from E2 to B5;
// every other note plays the nearest one a little faster or slower. The chimes keep the Karplus-Strong string
// above, and so do the guitar, bass and ukulele until their notes have loaded.
const GUITAR = [40, 43, 46, 49, 52, 55, 58, 61, 64, 68, 71, 74, 77, 80, 83];
const GUITAR_GAIN = 1.3;   // the recordings are evened out to the same loudness; this matches them to the string above
// ---- the bass and the ukulele: recorded too (core/sampler.js), CC0 (samples/LICENSE-*.txt) ----
// A fingered electric bass from Black And Blue Basses by Karoryfer Samples, one note every 3 semitones from B0 to D4;
// a tenor ukulele from FreePats (recorded by Mateusz Dąbrowski), every whole tone from C4 to C6. Made by tools/samples.py.
const at = name => m => new URL("samples/" + name + m + ".mp3", import.meta.url);
const NOTES = (a, b, step) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);
const ELECTRIC = [37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84, 86];
const SAMPLED = {
  guitar: [sampler({ url: at("g"), notes: GUITAR, below: 6, above: 5 }), GUITAR_GAIN, .25],
  bass: [sampler({ url: at("b"), notes: NOTES(23, 62, 3), below: 6, above: 6 }), 1.3, .15],
  ukulele: [sampler({ url: at("u"), notes: [60, 62, 64, 66, 67, 69, 71, 73, 75, 77, 79, 81, 84], below: 6, above: 4 }), 1.1, .25],
  // the electric guitar of the riffs: Emilyguitar by Karoryfer Samples, plugged straight in (it needs core/amp.js); two takes
  // of every note, played in turn
  electric: [sampler({ url: at("e"), notes: ELECTRIC, below: 6, above: 5 }), 1, .12],
  electric2: [sampler({ url: at("f"), notes: ELECTRIC, below: 6, above: 5 }), 1, .12]
};
// fetch the recorded notes of a string instrument ahead of the first note (an exercise or the tuner calls this when it opens)
function loadStrings(ins) {
  return SAMPLED[ins] && SAMPLED[ins][0].load();
}
// the instrument a chord shape is strummed on, from its open strings: 4 high ones a ukulele (a baritone one sounds
// like the top of a guitar), all low a bass, else a guitar
const strumIns = open => !open ? "guitar" : open.length === 4 && Math.min(...open) >= 55 ? "ukulele" : Math.max(...open) < 50 ? "bass" : "guitar";
// how: SAMPLED's way of playing it (core/sampler.js). ins: the instrument it is for; those in SAMPLED play their recordings (once loaded)
// to: where it goes (a riff has its own volume, core/riff-audio.js); default straight to the limiter
function pluck(t, midi, vol, dur, ins, to, how) {
  ensureAudio();
  to = to || master;
  dur = dur || 2;
  const r = SAMPLED[ins];
  if (r && r[0].play(t, midi, (vol || .4) * r[1], Math.max(.05, dur), r[2], to, how)) return;
  const src = audio.createBufferSource(), g = audio.createGain(), fl = audio.createBiquadFilter();
  src.buffer = ksBuffer(midi);
  src.playbackRate.value = src.buffer.rate || 1;
  fl.type = "lowpass"; fl.frequency.value = 5000;
  g.gain.setValueAtTime(vol || .4, t);
  g.gain.setValueAtTime(vol || .4, t + Math.max(.05, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(.05, dur) + .25);   // damp the string
  src.connect(fl).connect(g).connect(to);
  src.start(t); src.stop(t + Math.min(2.5, dur + .3));
}
// strum a chord shape (low to high, like a downstroke)
// open: the open strings (another tuning or instrument, e.g. a ukulele); default a guitar in standard tuning
function strum(frets, t, vol, dur, open) {
  ensureAudio();
  t = t || audio.currentTime + .03;
  let k = 0;
  const ins = strumIns(open);
  frets.forEach((f, s) => { if (f !== "x") pluck(t + (k++) * .028, (open || OPEN)[s] + f, vol || .3, dur || 2.2, ins); });
}
// kind: "count" = counting in (always a click), "bar" = a bar of the piece starts here (after a pickup, or starting over).
// In startSeq a drum groove can take its place (core/backing.js).
let seqBeat = 0, seqQuiet = false;   // while startSeq asks for its steps: how long a beat lasts, and is this a quiet bar
// which beat of the bar it is, counted along. An accent is the first one, except halfway a bar of 4 (chords of 2 beats each)
let seqAt = -1, seqBar = 4;
function click(t, accent, kind) {
  if (seqBeat && kind !== "count") {
    seqAt = (seqAt + 1) % seqBar;
    if (kind === "bar" || (accent && !(seqBar === 4 && seqAt === 2))) seqAt = 0;
    if (beatHook && seqQuiet) return beatHook.skip();
    if (beatHook && beatHook.beat(t, seqBeat, kind === "bar")) return;
    if (beatMissing(seqAt, seqBar)) return;
  }
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = accent ? 1500 : 1000;
  g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + .05);
  o.connect(g).connect(master || audio.destination); o.start(t); o.stop(t + .06);
}
// Runs onStep(i, time) for every step (stepsPerBeat per beat) until stopped; shares the metronome's on/off.
// counted: how many bars it counts in by itself (playSheet: 1). On a screen with "Wat speelt mee" the metronome's options work
// here too: a count-in, faster, quiet bars (core/backing.js opts).
function startSeq(bpm, stepsPerBeat, onStep, onStop, counted = 0) {
  stopMetronome();
  ensureAudio();
  beatHook && beatHook.start();
  let next = audio.currentTime + 0.12, i = 0, cur = bpm;
  const opts = () => beatHook && beatHook.opts(), o0 = opts(), bar = o0 ? o0.bar : 4;
  const counting = !!o0 && o0.countIn && !counted;
  if (counting) next = countInFrom(next, bar, bpm);
  seqQuiet = false; seqAt = -1; seqBar = bar;
  const t0 = next;
  const timers = [];
  const later = (t, fn) => timers.push(setTimeout(fn, Math.max(0, (t - audio.currentTime) * 1000)));
  const tick = () => { while (next < audio.currentTime + 0.2) {
    const o = i % (bar * stepsPerBeat) === 0 && opts(), n = i / stepsPerBeat / bar - counted;
    if (o && n > 0) {
      const p = barPlan(o, n, bpm, cur), at = next;
      if (p.bpm !== cur || p.silent !== seqQuiet) later(at, () => { if (metro && metro.timer === timer) Object.assign(metro.visual, { t0: at, bpm: p.bpm, gap: p.silent, countUntil: 0 }); });
      cur = p.bpm; seqQuiet = p.silent;
    }
    seqBeat = 60 / cur; try { onStep(i, next, later); } finally { seqBeat = 0; } next += 60 / cur / stepsPerBeat; i++;
  } };
  const timer = setInterval(tick, 40);
  tick();
  setMetro({ bpm, timer, onStop: () => { timers.forEach(clearTimeout); onStop && onStop(); }, visual: { t0, bpm, bar: seqBar, countUntil: counting ? t0 : 0 } });
  vizStart();
}

export { click, ensureAudio, ksBuffer, ksCache, loadStrings, master, pluck, startSeq, strum, strumIns };
