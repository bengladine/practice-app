import { ensureAudio, loadStrings, master } from "../guitar/sound.js";
import { loadDead, stroke } from "../guitar/technique.js";
import { notesAt } from "../modules/riff-data.js";
import { amp } from "./amp.js";
import { prefs } from "./dom.js";
import { audio } from "./metronome.js";
import { micOf, micStream } from "./mic-in.js";
import { PRE, RATE, cut, decode, encode, resample, stretch } from "./riff-dsp.js";
import { fileBytes, readB64 } from "./store.js";

// ================= riffs that sound: playing one beat of a riff, and recording one =================
// Everything plays beat by beat (core/backing.js, core/band.js), so a riff follows a tempo that goes up, quiet bars and a switch
// that changes while it plays. Written: notes on the recorded bass or guitar. Recorded: that beat's piece of the recording; the
// pieces overlap for FADE seconds, so you don't hear the seams.
const FADE = .02, NEAR = [.8, 1.25];       // a recording is stretched to a tempo at most this much slower / faster
const riffVolume = () => prefs.riffVol == null ? .8 : +prefs.riffVol;
const recs = {};                           // fid → { x (samples) } once loaded, buf: { bpm: AudioBuffer }
let out = null;
// the slider as loudness: squared, because everything together goes through a limiter that evens out small differences
// (.8, where it starts, stays .8)
const loud = () => riffVolume() ** 2 / .8;
function setRiffVolume(v) { prefs.riffVol = v; if (out) out.gain.setTargetAtTime(loud(), audio.currentTime, .02); }
function bus() {
  ensureAudio();
  if (!out) { out = audio.createGain(); out.gain.value = loud(); out.connect(master); }
  return out;
}
// what a written riff is played on: which recordings, and (electric) which amplifier. That hangs on the bus, so it stops with it
const kitsOf = r => r.ins === "guitar" && r.sound ? ["electric", "electric2"] : [r.ins];
function inputOf(r) {
  const b = bus();
  if (r.ins !== "guitar" || !r.sound) return b;
  b.amps = b.amps || {};
  return b.amps[r.sound] = b.amps[r.sound] || amp(r.sound, b);
}
// one note now, while you write: no wait at all, the sound card itself already adds some
function tryNote(r, note) { stroke(audio.currentTime, note, .6, .5, VOL(r), r.ins, kitsOf(r), inputOf(r)); }
const VOL = r => r.ins === "bass" ? .8 : .42;
function hushRiff() { if (!out) return; const o = out; out = null; o.gain.setTargetAtTime(0, audio.currentTime, .015); setTimeout(() => o.disconnect(), 300); }
// can it play at this tempo (beats of its own meter a minute)? (a written one always)
const riffAt = (r, bpm) => !r.fid || (bpm / r.bpm >= NEAR[0] - 1e-9 && bpm / r.bpm <= NEAR[1] + 1e-9);
// ready before the first beat: the notes of the instrument, or the recording (and at that tempo)
function loadRiff(r, bpm) {
  if (!r.fid) return Promise.all([...kitsOf(r).map(loadStrings), loadDead(r.ins)]);
  const c = recs[r.fid] = recs[r.fid] || {};
  if (!c.p) c.p = fileBytes(r.fid).then(f => { c.x = decode(f.bytes); }).catch(e => { c.p = null; throw e; });
  return c.p.then(() => { if (bpm) recAt(r, bpm); });
}
// a recording that was just made: no need to fetch it
const keepRec = (fid, x) => { recs[fid] = { x, p: Promise.resolve() }; };
function recAt(r, bpm) {
  const c = recs[r.fid];
  if (!c || !c.x || !riffAt(r, bpm)) return null;
  c.buf = c.buf || {};
  const k = Math.round(bpm * 10) / 10;
  if (!c.buf[k]) {
    if (Object.keys(c.buf).length > 12) c.buf = {};
    const y = stretch(c.x, r.bpm / bpm), b = new AudioBuffer({ length: y.length, numberOfChannels: 1, sampleRate: RATE });
    b.copyToChannel(y, 0); c.buf[k] = b;
  }
  return c.buf[k];
}
// beat n of the riff (it repeats) at t; the beat lasts `len` seconds
function riffBeat(r, t, len, n) {
  if (!r.fid) return notesAt(r, n).forEach(x => stroke(t + x.at * len, x, x.len * len * .95, len * r.unit / 4, VOL(r), r.ins, kitsOf(r), inputOf(r)));
  const bpm = 60 / len, buf = recAt(r, bpm);
  if (!buf) return;
  const b = n % (r.bars * r.count), at = PRE * r.bpm / bpm + b * len, src = audio.createBufferSource(), g = audio.createGain();
  const late = Math.max(0, audio.currentTime - (t - FADE));
  // the last beat rings on over the start of the next round (what was kept after it), so the loop has no hole in it
  const ring = b === r.bars * r.count - 1 ? Math.min(.045, PRE * r.bpm / bpm) : 0;
  src.buffer = buf;
  g.gain.setValueAtTime(0, t - FADE + late); g.gain.linearRampToValueAtTime(1, t + late);
  g.gain.setValueAtTime(1, t + len - (ring ? 0 : FADE)); g.gain.linearRampToValueAtTime(0, t + len + ring);
  src.connect(g).connect(bus());
  src.start(t - FADE + late, at - FADE + late, len + ring + FADE - late);
}

// ---- recording: the microphone's samples with the audio clock's time, so they can be laid on the beat ----
const WORKLET = `registerProcessor("practime-capture", class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const all = inputs[0] || [];
    if (!all.length) return true;
    if (!this.n) this.t = currentTime;
    // every channel: on an audio interface the bass can be on the second input only
    const len = all[0].length;
    for (let i = 0; i < len; i++) { let v = 0; for (let c = 0; c < all.length; c++) v += all[c][i]; this.b[this.n + i] = v; }
    this.n += len;
    if (this.n >= 2048) { this.port.postMessage({ t: this.t, x: this.b.slice() }); this.n = 0; }
    return true;
  }
});`;
let loadedFor = null;
// → { id, level(), start(), stop(), take(from, to) → samples at RATE between two times of the audio clock }
async function openMic() {
  ensureAudio();
  if (!audio.audioWorklet || !navigator.mediaDevices) throw new Error("no-worklet");
  if (loadedFor !== audio) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await audio.audioWorklet.addModule(url); loadedFor = audio;
  }
  const stream = await micStream(true);
  let src;
  try { src = audio.createMediaStreamSource(stream); } catch (e) { stream.getTracks().forEach(t => t.stop()); throw e; }
  const node = new AudioWorkletNode(audio, "practime-capture"), mute = audio.createGain(), parts = [];
  mute.gain.value = 0;
  let keep = false, peak = 0;
  node.port.onmessage = e => { if (keep) parts.push(e.data); for (const v of e.data.x) if (v > peak || -v > peak) peak = Math.abs(v); };
  src.connect(node).connect(mute).connect(audio.destination);
  return {
    id: micOf(stream),
    level() { const p = peak; peak = 0; return p; },      // the loudest since the last time you asked, 0–1
    start() { parts.length = 0; keep = true; },
    stop() { try { src.disconnect(); node.disconnect(); mute.disconnect(); } catch (e) {} stream.getTracks().forEach(t => t.stop()); },
    take(from, to) {
      const sr = audio.sampleRate, x = new Float32Array(Math.round((to - from) * sr));
      parts.forEach(p => { const a = Math.round((p.t - from) * sr); for (let i = Math.max(0, -a); i < p.x.length && a + i < x.length; i++) x[a + i] = p.x[i]; });
      return resample(x, sr);
    }
  };
}
// what goes to the account (store.putFile): base64
const recB64 = x => readB64(new Blob([encode(x)]));

export { cut, hushRiff, keepRec, loadRiff, openMic, recB64, riffAt, riffBeat, riffVolume, setRiffVolume, tryNote };
