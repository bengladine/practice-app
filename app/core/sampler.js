import { audio } from "./metronome.js";

// ---- recorded notes of an instrument: fetched once, decoded, played a little faster or slower for the notes between ----
// Used by the piano, the organ, the bass and the ukulele (the guitar and the cello have their own, older code).
// Decoded in an OfflineAudioContext: no need to wait for the audio to be unlocked by a tap.
//   url(midi): where the note is; notes: the MIDI notes there are; below/above: how far (semitones) a note may be
//   played lower/higher than the nearest one; loops: { midi: [loop start, loop end, ready] } for a held instrument.
function sampler({ url, notes, below, above, loops }) {
  const bufs = {};   // midi → { buf, on (s: where its sound starts) }
  let loading = null;
  function load() {
    if (loading || typeof fetch !== "function") return loading;
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Off) return (loading = Promise.resolve());
    const ctx = new Off(1, 1, 44100);
    const decode = b => new Promise((ok, fail) => { const p = ctx.decodeAudioData(b, ok, fail); if (p && p.catch) p.catch(fail); });
    loading = Promise.all(notes.map(m => fetch(url(m))
      .then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))
      .then(decode)
      .then(buf => { bufs[m] = { buf, on: onset(buf) }; })
      .catch(() => {})));   // a note that didn't load: its neighbours (or the synth) play instead
    return loading;
  }
  // the loaded note to play midi with (null: none close enough)
  function nearest(midi) {
    let m = null;
    for (const k of notes) if (bufs[k] && (m === null || Math.abs(k - midi) < Math.abs(m - midi))) m = k;
    return m === null || midi - m > above || m - midi > below ? null : m;
  }
  // play it from t, at gain vol, for dur seconds, then fade out over release seconds (false: not loaded yet)
  function play(t, midi, vol, dur, release, out) {
    load();
    const m = nearest(midi);
    if (m === null) return false;
    const s = bufs[m], rate = Math.pow(2, (midi - m) / 12), src = audio.createBufferSource(), g = audio.createGain();
    src.buffer = s.buf; src.playbackRate.value = rate;
    let from = Math.max(0, s.on - .002);
    if (loops) {
      // a held note: start just before the pipe has spoken (so it's on the beat), repeat the steady part if it's held longer
      const [a, b, ready] = loops[m];
      from = s.on + Math.max(0, ready - .06);
      if ((s.on + b - from) / rate < dur + .05) { src.loop = true; src.loopStart = s.on + a; src.loopEnd = s.on + b; }
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + .02);
    } else g.gain.setValueAtTime(vol, t);
    g.gain.setValueAtTime(vol, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);   // let go
    src.connect(g).connect(out);
    src.start(t, from); src.stop(t + dur + release + .05);
    return true;
  }
  return { load, play, has: midi => nearest(midi) !== null };   // has: loaded, so play() will play it
}
// where the sound starts: MP3 adds a little silence in front, different per browser; starting there keeps it on the beat
function onset(buf) {
  const x = buf.getChannelData(0);
  let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > peak * .05) return i / buf.sampleRate;
  return 0;
}

export { onset, sampler };
