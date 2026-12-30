import { micStream } from "./mic-in.js";
import { ensureAudio } from "../guitar/sound.js";
import { prefs, savePrefs } from "./dom.js";
import { audio, setMetro, stopMetronome, vizStart } from "./metronome.js";

// ================= timing: hear when you hit, to the millisecond =================
// An AudioWorklet looks at every sample of the microphone and reports each attack (onset) with the audio clock's
// time of that sample, so a hit can be compared with the click the metronome scheduled. Instrument-neutral: it hears
// attacks (a drum, a pick, a piano key), not pitches. Per hit it also sends how much of the energy is low (< 150 Hz:
// bass drum) and high (> 4 kHz: hi-hat, snare wires), for later use.
// What a hit's time means: the microphone hears the hit a little late (input), and you hear the click a little
// late (output). Both together are the phone's delay, measured once per device (calibrate*, prefs.timing.lat).
// Without it the spread and the differences between drums are still right; only "how early or late" shifts.
const WORKLET = `
function biquad(type, f) {
  const w = 2 * Math.PI * f / sampleRate, c = Math.cos(w), al = Math.sin(w) / (2 * 0.707), a0 = 1 + al;
  const b = type === "lp" ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: -2 * c / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}
function run(q, x) { const y = q.b0 * x + q.b1 * q.x1 + q.b2 * q.x2 - q.a1 * q.y1 - q.a2 * q.y2; q.x2 = q.x1; q.x1 = x; q.y2 = q.y1; q.y1 = y; return y; }
class Onsets extends AudioWorkletProcessor {
  constructor() {
    super();
    this.floor = 0.02; this.slow = 0; this.since = 1e9; this.px = 0; this.py = 0; this.cap = null;
    this.refr = Math.round(sampleRate * 0.035); this.capLen = Math.round(sampleRate * 0.03); this.early = Math.round(sampleRate * 0.003);
    this.lp = biquad("lp", 150); this.hp = biquad("hp", 4000);
    this.port.onmessage = e => { if (e.data && e.data.floor) this.floor = e.data.floor; };
  }
  start(i, a) { this.cap = { t: (currentFrame + i) / sampleRate, n: 0, tot: 0, lo: 0, hi: 0, peak: a, first: a, hiFirst: 0 }; this.since = 0; }
  emit() { const c = this.cap; this.cap = null; this.port.postMessage({ t: c.t, peak: c.peak, lo: c.lo / (c.tot || 1), hi: c.hi / (c.tot || 1) }); }
  process(inputs) {
    const all = inputs[0] || [];
    let x = all[0];
    if (!x) return true;
    // an audio interface: the instrument can be on the second input only. Listen to the louder one
    if (all.length > 1) {
      this.e = this.e || [];
      all.forEach((c, k) => { let e = 0; for (let i = 0; i < c.length; i++) e += c[i] * c[i]; this.e[k] = (this.e[k] || 0) * .998 + e; if (this.e[k] > this.e[all.indexOf(x)] * 2) x = c; });
    }
    for (let i = 0; i < x.length; i++) {
      const v = x[i] - this.px + 0.997 * this.py; this.px = x[i]; this.py = v;     // no DC / rumble
      const a = Math.abs(v), lo = run(this.lp, v), hi = run(this.hp, v);
      this.since++;
      const c = this.cap;
      if (c) {
        c.n++; c.tot += v * v; c.lo += lo * lo; c.hi += hi * hi;
        if (a > c.peak) c.peak = a;
        const ah = Math.abs(hi);
        if (c.n <= this.early) { c.first = c.peak; if (ah > c.hiFirst) c.hiFirst = ah; }
        // a much louder attack right after a soft one, or a sudden burst of highs (a stick on the snare or hi-hat)
        // after something without them (the click from the speaker, a pure tone): that is the hit
        else if ((a > c.first * 2 && a > this.floor * 2) || (ah > c.hiFirst * 4 && ah > this.floor)) { this.emit(); this.start(i, a); }
        else if (c.n >= this.capLen) this.emit();
      } else if (a > this.floor && a > this.slow * 3 && this.since > this.refr) this.start(i, a);
      this.slow += (a - this.slow) * (a > this.slow ? 0.002 : 0.0004);
    }
    return true;
  }
}
registerProcessor("practime-onsets", Onsets);
`;
const SENS = { laag: 0.06, normaal: 0.025, hoog: 0.01 };
const timingPrefs = () => Object.assign({ sens: "normaal" }, prefs.timing || {});
function saveTimingPrefs(patch) { prefs.timing = Object.assign(timingPrefs(), patch); savePrefs(); }
// the phone's delay in seconds: measured, or a guess from what the browser says about its output
const latency = () => { const p = timingPrefs(); return p.lat != null ? p.lat : (audio && (audio.outputLatency || audio.baseLatency) || 0) + 0.01; };

let det = null, loadedFor = null;
// listen: onHit({ t, peak, lo, hi }) for every attack; t on the audio clock (audio.currentTime), not corrected
async function startListening(onHit, floor) {
  ensureAudio();
  if (!audio.audioWorklet || !window.AudioWorkletNode) throw new Error("no-worklet");
  if (loadedFor !== audio) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await audio.audioWorklet.addModule(url); loadedFor = audio;
  }
  if (!det) {
    const stream = await micStream();
    const src = audio.createMediaStreamSource(stream), node = new AudioWorkletNode(audio, "practime-onsets"), mute = audio.createGain();
    mute.gain.value = 0;
    src.connect(node).connect(mute).connect(audio.destination);   // pulled by the graph, but silent
    det = { stream, src, node, mute, onHit: null };
    node.port.onmessage = e => det && det.onHit && det.onHit(e.data);
  }
  det.node.port.postMessage({ floor: floor || SENS[timingPrefs().sens] || SENS.normaal });
  det.onHit = onHit;
}
function stopListening() {
  if (!det) return;
  try { det.src.disconnect(); det.node.disconnect(); det.mute.disconnect(); } catch (e) {}
  det.stream.getTracks().forEach(t => t.stop());
  det = null;
}

function beep(t, freq, vol, out, len = 0.05) {
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(out || audio.destination); o.start(t); o.stop(t + len + 0.01);
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const wait = ms => new Promise(r => setTimeout(r, ms));

// Calibrate by ear: the phone plays clicks through its own speaker and hears them back (no headphones). The time
// from scheduling to hearing is exactly the delay. → { ok, lat, spread, n } (and saved when ok)
async function calibrateAuto() {
  const hits = [];
  await startListening(h => hits.push(h), 0.008);
  const n = 10, gap = 0.4, t0 = audio.currentTime + 0.4, clicks = [];
  for (let i = 0; i < n; i++) { const t = t0 + i * gap; clicks.push(t); beep(t, 2000, 0.9, null, 0.03); }
  await wait((n * gap + 0.9) * 1000);
  stopListening();
  const d = [], peaks = [];
  clicks.forEach(c => { const h = hits.find(x => x.t > c + 0.002 && x.t < c + 0.35); if (h) { d.push(h.t - c); peaks.push(h.peak); } });
  if (d.length < 6) return { ok: false, n: d.length };
  const lat = median(d), spread = median(d.map(x => Math.abs(x - lat)));
  if (spread > 0.004) return { ok: false, n: d.length, spread };
  saveTimingPrefs({ lat, how: "auto", clickPeak: median(peaks), at: Date.now() });
  return { ok: true, lat, n: d.length, spread };
}
// Calibrate by tapping: 16 clicks; you tap along on the table next to the phone (or a pad), from the 5th on.
// Good for headphones (then the phone can't hear its own clicks). Your own feel counts in: let the teacher do it.
async function calibrateTap(onBeat) {
  const hits = [];
  await startListening(h => hits.push(h));
  const n = 16, gap = 60 / 90, t0 = audio.currentTime + 0.4, clicks = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + i * gap; clicks.push(t); beep(t, i % 4 ? 1000 : 1500, 0.5);
    if (onBeat) setTimeout(() => onBeat(i, n), Math.max(0, (t - audio.currentTime) * 1000));
  }
  await wait((n * gap + 0.6) * 1000);
  stopListening();
  const d = [];
  clicks.slice(4).forEach(c => {
    const near = hits.filter(x => x.t > c - 0.15 && x.t < c + 0.4).sort((a, b) => Math.abs(a.t - c) - Math.abs(b.t - c));
    if (near.length) d.push(near[0].t - c);
  });
  if (d.length < 8) return { ok: false, n: d.length };
  const lat = median(d), spread = median(d.map(x => Math.abs(x - lat)));
  if (spread > 0.03) return { ok: false, n: d.length, spread };
  saveTimingPrefs({ lat, how: "tik", clickPeak: null, at: Date.now() });
  return { ok: true, lat, n: d.length, spread };
}

// One take: a bar of count-in, then `bars` bars of click (silent bars per `silent(b)`), while listening.
// Runs as "the metronome" (the bar at the bottom, ■ Stop, a tempo button), so everything that stops a metronome
// stops it. onHit(seconds from the first beat, corrected, raw hit) live; onBar(bar) when a bar starts;
// onEnd({ hits: [seconds], played: seconds played, done: all bars played }). alive(): false = don't start after all.
async function runTake({ bpm, bars, silent, onHit, onBar, onEnd, alive }) {
  const lat = latency(), clickPeak = timingPrefs().clickPeak;
  const beat = 60 / bpm, hits = [];
  let t0 = 0;
  stopMetronome();
  await startListening(h => {
    if (!t0) return;
    const t = h.t - lat - t0;
    // the click itself, heard through the speaker: right on a click, a pure tone (almost nothing below 150 Hz or
    // above 4 kHz, where drums have their energy) and not much louder than in the calibration → not a hit
    if (clickPeak && h.peak < clickPeak * 2 && h.lo < 0.05 && h.hi < 0.05) {
      const k = Math.round(t / beat), b = Math.floor(k / 4);
      if (Math.abs(t - k * beat) < 0.012 && (k < 0 || (b < bars && !silent(b)))) return;
    }
    if (t < -beat || t > bars * 4 * beat + beat) return;
    hits.push(t);
    onHit && onHit(t, h);
  });
  // left the screen while the browser asked for the microphone: don't start
  if (alive && !alive()) { stopListening(); return false; }
  t0 = audio.currentTime + 0.25 + 4 * beat;
  const bus = audio.createGain();
  bus.connect(audio.destination);
  for (let i = 0; i < 4; i++) beep(t0 - (4 - i) * beat, i === 0 ? 2200 : 1800, 0.45, bus, 0.04);
  for (let b = 0; b < bars; b++) if (!silent(b)) for (let i = 0; i < 4; i++) beep(t0 + (b * 4 + i) * beat, i === 0 ? 1500 : 1000, 0.5, bus);
  const tEnd = t0 + bars * 4 * beat;
  let lastBar = -2, finished = false;
  const timer = setInterval(() => {
    const now = audio.currentTime - lat, b = Math.floor((now - t0) / (4 * beat));
    if (b !== lastBar && b >= -1 && b < bars) {
      lastBar = b; onBar && onBar(b);
      if (m.visual) m.visual.gap = b >= 0 && silent(b);
    }
    if (audio.currentTime > tEnd + 0.35 && !finished) stopMetronome();
  }, 40);
  const finish = () => {
    if (finished) return; finished = true;
    try { bus.disconnect(); } catch (e) {}
    stopListening();
    const played = Math.max(0, Math.min(bars * 4 * beat, audio.currentTime - lat - t0));
    onEnd && onEnd({ hits, played, done: played >= bars * 4 * beat - 0.01 });
  };
  const m = { bpm, timer, onStop: finish, visual: { t0, bpm, bar: 4, groups: [], maat: "4/4", gap: false, click: true, countUntil: t0 } };
  setMetro(m);
  vizStart();
  return true;
}

export { SENS, calibrateAuto, calibrateTap, latency, runTake, saveTimingPrefs, startListening, stopListening, timingPrefs };
