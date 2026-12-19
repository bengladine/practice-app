import { audio } from "../core/metronome.js";
import { ensureAudio } from "./sound.js";
import { mod12 } from "./theory.js";

// YIN pitch detection (de Cheveigné & Kawahara), trimmed for a guitar and voices: 70–1100 Hz (lo: lower, e.g. the
// tuner goes down to a bass's low B)
// The gate is low on purpose: with autoGainControl off, many PC/laptop microphones and audio interfaces give a
// signal of only 0.002–0.005 RMS for a plucked string (phones are much louder). YIN itself doesn't care about the
// level, and noise is still rejected by the clarity check.
const GATE = 0.0015;
function detectPitch(x, sr, lo = 70) {
  const n = x.length;
  let rms = 0; for (let i = 0; i < n; i++) rms += x[i] * x[i];
  rms = Math.sqrt(rms / n);
  if (rms < GATE) return null;
  const maxLag = Math.min(Math.floor(sr / lo), Math.floor(n / 2)), minLag = Math.floor(sr / 1100);
  const W = n - maxLag;
  const d = new Float32Array(maxLag + 1);
  for (let tau = 1; tau <= maxLag; tau++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const v = x[i] - x[i + tau]; s += v * v; }
    d[tau] = s;
  }
  // cumulative mean normalised difference
  let run = 0; const c = new Float32Array(maxLag + 1); c[0] = 1;
  for (let tau = 1; tau <= maxLag; tau++) { run += d[tau]; c[tau] = run ? d[tau] * tau / run : 1; }
  let tau = -1;
  for (let t = minLag; t <= maxLag; t++) {
    if (c[t] < 0.15) { while (t + 1 <= maxLag && c[t + 1] < c[t]) t++; tau = t; break; }
  }
  if (tau < 0) return null;
  // parabolic interpolation
  const a = c[tau - 1] || c[tau], b = c[tau], cc = c[tau + 1] || c[tau];
  const shift = (a - cc) / (2 * (a - 2 * b + cc)) || 0;
  return { freq: sr / (tau + (isFinite(shift) ? shift : 0)), clarity: 1 - b, rms };
}

// ---- microphone: hears which note you play (YIN pitch detection) ----
// onNote(pitch class, freq): only near a note (within 40 cents); onRaw(freq): every clear pitch, also out of tune
// (singing: how far off you are)
let mic = null;
async function startMic(onNote, onLevel, onRaw, opts = {}) {
  stopMic();
  try {
    ensureAudio();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    // the permission prompt can leave the context suspended (desktop Chrome/Edge): nothing would reach the analyser
    if (audio.state !== "running") await audio.resume().catch(() => {});
    const srcN = audio.createMediaStreamSource(stream), an = audio.createAnalyser();
    an.fftSize = 4096; srcN.connect(an);
    const buf = new Float32Array(3072);
    const timer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      const r = detectPitch(buf, audio.sampleRate, opts.lo || 70);
      if (onLevel) { let q = 0; for (let i = 0; i < buf.length; i++) q += buf[i] * buf[i]; onLevel(Math.sqrt(q / buf.length)); }
      if (!r || r.clarity < .8) return;
      onRaw && onRaw(r.freq);
      const midi = 69 + 12 * Math.log2(r.freq / 440), near = Math.round(midi);
      if (onNote && Math.abs(midi - near) < .4) onNote(mod12(near), r.freq);
    }, 45);
    mic = { stream, timer, srcN };
    return true;
  } catch (e) { console.warn("mic:", e); return false; }
}
function stopMic() {
  if (!mic) return;
  clearInterval(mic.timer);
  try { mic.srcN.disconnect(); } catch (e) {}
  mic.stream.getTracks().forEach(t => t.stop());
  mic = null;
}

export { detectPitch, mic, startMic, stopMic };
