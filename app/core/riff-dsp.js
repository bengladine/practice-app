// ================= the sound of a recorded riff: small, exact, and at another tempo =================
// Only arithmetic on samples (no browser needed: agent/test/riff.test.mjs). Mono, RATE samples a second, 4 bits each (IMA ADPCM):
// 12 KB per second. Not MP3 or Opus: those add a bit of silence that differs per browser, and a riff that repeats must be exact.
const RATE = 24000, PRE = .05;     // PRE: seconds kept before the first beat and after the last (a note played a hair early)
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const MOVE = [-1, -1, -1, -1, 2, 4, 6, 8];
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
// one step of the decoder (the coder runs it too, so both stay together)
const next = (s, c) => {
  const st = STEP[s.i];
  let d = st >> 3; if (c & 4) d += st; if (c & 2) d += st >> 1; if (c & 1) d += st >> 2;
  s.p = clamp(s.p + (c & 8 ? -d : d), -32768, 32767); s.i = clamp(s.i + MOVE[c & 7], 0, 88);
  return s.p;
};
// 4 bytes in front: the number of samples
function encode(x) {
  const out = new Uint8Array(4 + Math.ceil(x.length / 2)), s = { p: 0, i: 0 };
  new DataView(out.buffer).setUint32(0, x.length, true);
  for (let k = 0; k < x.length; k++) {
    let d = Math.round(clamp(x[k], -1, 1) * 32767) - s.p, c = 0, st = STEP[s.i];
    if (d < 0) { c = 8; d = -d; }
    if (d >= st) { c |= 4; d -= st; } st >>= 1;
    if (d >= st) { c |= 2; d -= st; } st >>= 1;
    if (d >= st) c |= 1;
    next(s, c);
    out[4 + (k >> 1)] |= k & 1 ? c << 4 : c;
  }
  return out;
}
function decode(u) {
  const n = Math.min(new DataView(u.buffer, u.byteOffset, 4).getUint32(0, true), (u.length - 4) * 2), x = new Float32Array(n), s = { p: 0, i: 0 };
  for (let k = 0; k < n; k++) { const b = u[4 + (k >> 1)]; x[k] = next(s, k & 1 ? b >> 4 : b & 15) / 32768; }
  return x;
}
// from the microphone's rate to RATE (windowed sinc: nothing above the new limit folds back)
function resample(x, from, to = RATE) {
  if (from === to) return Float32Array.from(x);
  const r = from / to, cut = Math.min(1, 1 / r) * .92, half = Math.ceil(12 * Math.max(1, r)), out = new Float32Array(Math.floor(x.length / r));
  for (let i = 0; i < out.length; i++) {
    const c = i * r, a = Math.max(0, Math.ceil(c - half)), b = Math.min(x.length - 1, Math.floor(c + half));
    let y = 0;
    for (let k = a; k <= b; k++) { const d = k - c, w = .5 + .5 * Math.cos(Math.PI * d / half), z = Math.PI * d * cut; y += x[k] * w * (Math.abs(z) < 1e-6 ? cut : cut * Math.sin(z) / z); }
    out[i] = y;
  }
  return out;
}
// longer or shorter at the same pitch (WSOLA): `ratio` = new length / old length. Pieces of 85 ms overlap; each is taken from
// where it continues the one before best. Long enough for the two lowest notes of a bass.
function stretch(x, ratio) {
  if (Math.abs(ratio - 1) < 1e-4) return x;
  const N = 2048, H = N / 2, SEEK = 640, n = Math.round(x.length * ratio), out = new Float32Array(n + N);
  const win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), at = i => i >= 0 && i < x.length ? x[i] : 0;
  let prev = 0;
  for (let o = -H; o < n; o += H) {
    let from = Math.round(o / ratio);
    if (o > -H) {
      const want = prev + H;
      const score = (lag, step) => { let s = 0, e = 1e-9; for (let i = 0; i < H; i += step) { const v = at(from + lag + i); s += v * at(want + i); e += v * v; } return s / Math.sqrt(e); };
      let best = 0, top = -Infinity;
      for (let l = -SEEK; l <= SEEK; l += 8) { const s = score(l, 4); if (s > top) { top = s; best = l; } }
      for (let l = best - 7, b0 = best; l <= b0 + 7; l++) { const s = score(l, 2); if (s > top) { top = s; best = l; } }
      from += best;
    }
    for (let i = Math.max(0, -o); i < N; i++) out[o + i] += at(from + i) * win[i];
    prev = from;
  }
  return out.subarray(0, n);
}
// where notes start (seconds)
function onsets(x, rate = RATE) {
  const h = Math.round(rate * .004), env = [];
  for (let i = 0; i + h <= x.length; i += h) { let e = 0; for (let k = 0; k < h; k++) e += x[i + k] * x[i + k]; env.push(Math.sqrt(e / h)); }
  const top = Math.max(0, ...env), out = [];
  let last = -99;
  for (let i = 1; i < env.length; i++) {
    let low = Infinity; for (let k = Math.max(0, i - 6); k < i; k++) low = Math.min(low, env[k]);
    if (env[i] > top * .15 && env[i] > low * 2 && i - last > 20) { out.push(i * h / rate); last = i; }
  }
  return out;
}
// how much late (+) or early (−) it was played as a whole, in seconds. A microphone or audio interface is easily 60–100 ms late,
// about a whole sixteenth at 150 bpm, so the nearest sixteenth isn't enough: every shift that is possible is tried, and
// the best has the notes where notes usually are (on a beat, then on eighths, then sixteenths and triplets) with the first note
// on the first beat. at: where the first beat is in x; step: seconds, per of them in a beat.
const EARLY = -.06, LATE = .16;
function lateBy(x, at, step, per = 4, rate = RATE) {
  const beat = step * per, on = onsets(x, rate).map(t => t - at);
  if (on.length < 2) return 0;
  const near = (t, d) => Math.abs(t - Math.round(t / d) * d), fit = d => Math.exp(-((d / .014) ** 2));
  const grid = [[beat, 1], [beat / 2, .8], [beat / 4, .6], [beat / 3, .6]];
  let best = 0, top = -Infinity;
  for (let s = EARLY; s <= LATE + 1e-9; s += .002) {
    let v = 0;
    for (const t of on) v += Math.max(...grid.map(([d, w]) => w * fit(near(t - s, d))));
    // (late by a little is what we expect, early isn't)
    v = v / on.length + .3 * fit(on[0] - s) - (s < 0 ? -s * 4 : s * .5);
    if (v > top) { top = v; best = s; }
  }
  // exactly: the middle of what is left
  const left = on.map(t => grid.map(([d]) => { const u = t - best; return u - Math.round(u / d) * d; }).sort((a, b) => Math.abs(a) - Math.abs(b))[0]).filter(v => Math.abs(v) < .025).sort((a, b) => a - b);
  return left.length ? best + left[Math.floor(left.length / 2)] : best;
}
// cut `secs` from `from` (seconds), with PRE on both sides, and as loud as other sounds
function cut(x, from, secs, rate = RATE) {
  const n = Math.round((secs + 2 * PRE) * rate), a = Math.round((from - PRE) * rate), out = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) { const v = x[a + i] || 0; out[i] = v; peak = Math.max(peak, Math.abs(v)); }
  const g = peak > .0008 ? Math.min(80, .9 / peak) : 1;   // a PC's microphone can be very soft
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

export { PRE, RATE, cut, decode, encode, lateBy, onsets, resample, stretch };
