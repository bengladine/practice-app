import { audio } from "./metronome.js";

// ================= an amplifier for the electric guitar (its recordings are plugged straight in: thin and dry) =================
// amp("clean" | "drive", out) → where the notes go in. One amplifier for all the strings together: that is what makes a power chord
// roar. preamp (tone, then the tube that distorts) → speaker (nothing below 80 Hz or above ~5 kHz comes out of a guitar speaker;
// without that, distortion is a wasp in a jar) → a bit of room.
const KINDS = {
  //       tone before the tube    how hard   tube       speaker                       loudness    room
  clean: { low: 90, mid: 0, high: 10, drive: 1.5, bias: .05, honk: 1.5, bite: 5, top: 6000, level: .6, room: .16 },
  drive: { low: 130, mid: 5, high: 8, drive: 24, bias: .12, honk: 3, bite: 4, top: 5200, level: .15, room: .12 }
};
const node = (type, frequency, more) => { const f = audio.createBiquadFilter(); f.type = type; f.frequency.value = frequency; Object.keys(more || {}).forEach(k => { f[k].value = more[k]; }); return f; };
// a tube: soft at first, then flat; a little lopsided, which gives the warm even overtones
function tube(bias) {
  const n = 2049, y = new Float32Array(n), zero = Math.tanh(bias);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 4; y[i] = (Math.tanh(x + bias) - zero) / (1 + zero); }
  return y;
}
// a small room: .25 s of noise that dies away and gets duller
let roomBuf = null;
function room() {
  if (roomBuf && roomBuf.sampleRate === audio.sampleRate) return roomBuf;
  const sr = audio.sampleRate, n = Math.round(sr * .25), b = audio.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const x = b.getChannelData(c); let v = 0;
    for (let i = Math.round(sr * .006); i < n; i++) { const p = i / n; v += (Math.random() * 2 - 1 - v) * (.5 - .35 * p); x[i] = v * Math.exp(-6 * p); }
  }
  return roomBuf = b;
}
function amp(kind, out) {
  const k = KINDS[kind], gain = v => { const g = audio.createGain(); g.gain.value = v; return g; };
  const shaper = audio.createWaveShaper(), echo = audio.createConvolver(), into = node("highpass", k.low, { Q: .7 });
  shaper.curve = tube(k.bias); shaper.oversample = "4x"; echo.buffer = room();
  // the curve runs from −4 to 4, so 1 going in is 4 on the tube
  const chain = [into, node("peaking", 800, { gain: k.mid, Q: .6 }), node("highshelf", 1500, { gain: k.high }), gain(k.drive / 4), shaper,
    node("highpass", 80, { Q: .7 }), node("peaking", 120, { gain: k.honk, Q: 1 }), node("peaking", 2600, { gain: k.bite, Q: .8 }),
    node("lowpass", k.top, { Q: .7 }), node("lowpass", k.top * 1.15, { Q: .6 }), gain(k.level)];
  chain.reduce((a, b) => (a.connect(b), b));
  const end = chain[chain.length - 1], wet = gain(k.room);
  end.connect(out); end.connect(echo).connect(wet).connect(out);
  return into;
}

export { amp };
