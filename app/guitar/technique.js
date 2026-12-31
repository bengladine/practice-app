import { sampler } from "../core/sampler.js";
import { TECH } from "../modules/riff-data.js";
import { audio } from "../core/metronome.js";
import { pluck } from "./sound.js";

// ================= how a string is played: palm muted, dead, bent, slid, hammered on … =================
// The recordings are plain notes; what the hands do with them happens here. Only the dead notes are recordings of their own.
const DEAD = {
  guitar: sampler({ url: m => new URL("samples/x" + m + ".mp3", import.meta.url), notes: [0, 1, 2, 3, 4, 5, 6, 7], below: 0, above: 0 }),
  bass: sampler({ url: m => new URL("samples/y" + m + ".mp3", import.meta.url), notes: [0, 1, 2, 3, 4, 5, 6, 7], below: 0, above: 0 })
};
const loadDead = ins => DEAD[ins].load();
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
// a harmonic rings at a whole multiple of the open string: at the 12th fret twice, the 7th three times, the 5th four times …;
// anywhere else (a pinch harmonic) an octave up
const RING = { 12: 12, 7: 19, 19: 19, 5: 24, 24: 24, 4: 28, 9: 28, 16: 28 };
// the pitch of a note while it sounds: (seconds since it started) → semitones; null: it stays where it is
function bendOf(fx, to, secs) {
  const up = fx & TECH.full ? 2 : fx & TECH.half ? 1 : 0, slide = to != null, vib = fx & TECH.vib;
  if (!up && !slide && !vib) return null;
  const rise = Math.min(.16, secs * .35), glide = Math.min(.16, secs * .45), wait = up ? rise + .05 : Math.min(.12, secs * .25);
  return s => {
    let p = up * ease(s / rise);
    if (fx & TECH.back) p -= up * ease((s - secs * .55) / Math.min(.16, secs * .3));
    if (slide) p += to * ease((s - (secs - glide)) / glide);
    // a guitarist's vibrato goes up from the note and back, about 5.5 times a second, wider once it is under way
    if (vib) p += .28 * ease((s - wait) / .15) * (1 - Math.cos(2 * Math.PI * 5.5 * Math.max(0, s - wait)));
    return p;
  };
}
// note: { midi, fx, to, soft, open } (notesAt in modules/riff-data.js); it sounds `secs`; beat: seconds in a quarter note
// ins: "guitar" | "bass"; kit: whose recordings (guitar/sound.js SAMPLED), sometimes two takes; out: where it goes
let turn = 0;
function stroke(t, note, secs, beat, vol, ins, kits, out) {
  const fx = note.fx || 0, kit = kits[turn++ % kits.length];
  if (fx & TECH.accent) vol *= 1.45;
  if (fx & TECH.dead) {
    // the low strings are the first recordings; two takes each
    const s = Math.max(0, Math.min(3, Math.floor((note.open - (ins === "bass" ? 28 : 40)) / (ins === "bass" ? 5 : 7)))), n = s * 2 + turn % 2;
    return void DEAD[ins].play(t, n, vol * 2, .1, .06, out);
  }
  let midi = note.midi, to = out;
  if (fx & TECH.harm) { midi = note.open + (RING[note.midi - note.open] || note.midi - note.open + 12); while (midi > 90) midi -= 12; vol *= .75; }
  if (note.to != null || fx & TECH.legato) secs /= .95;      // no gap before the note it goes on to
  if (fx & TECH.mute) {
    // the side of the hand on the strings: dull, and soon gone
    const f = audio.createBiquadFilter(), g = audio.createGain();
    f.type = "lowpass"; f.Q.value = 1; f.frequency.setValueAtTime(2600, t); f.frequency.setTargetAtTime(Math.max(420, 440 * Math.pow(2, (midi - 69) / 12) * 4), t, .018);
    g.gain.setValueAtTime(1.25, t); g.gain.setTargetAtTime(0, t + .02, ins === "bass" ? .11 : .075);
    f.connect(g).connect(out); to = f; secs = Math.min(secs, .4);
  }
  const how = { bend: bendOf(fx, note.to, secs), soft: note.soft };
  if (!(fx & TECH.trem)) return pluck(t, midi, note.soft ? vol * .8 : vol, secs, kit, to, how);
  // as fast as thirty-seconds, but no faster than a hand can
  let step = beat / 8; while (step < .055) step *= 2;
  for (let i = 0, n = Math.max(1, Math.round(secs / step)); i < n; i++) pluck(t + i * step, midi, vol * (i % 2 ? .7 : .85), step * .9, kits[i % kits.length], to, i ? {} : { soft: note.soft });
}

export { bendOf, loadDead, stroke };
