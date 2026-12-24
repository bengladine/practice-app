import { audio } from "./metronome.js";
import { sampler } from "./sampler.js";
import { ensureAudio, master, pluck } from "../guitar/sound.js";

// The celebration's sound during the Christmas theme (core/xmas.js): "jingle all the way", the end of the refrain of
// Jingle Bells (J. L. Pierpont, 1857, public domain), on recorded glockenspiel notes (core/samples/LICENSE-VCSL.txt, CC0).
const GLOCK = sampler({ url: m => new URL("samples/k" + m + ".mp3", import.meta.url), notes: [84, 91], below: 4, above: 4 });
const loadJingle = () => GLOCK.load();
const BEAT = .27, NOTES = [[88, 0], [91, 1], [84, 2], [86, 3.5], [88, 4]];   // [MIDI note, beat]
function jingle() {
  ensureAudio();
  const t = audio.currentTime + .03;
  NOTES.forEach(([m, b]) => { const at = t + b * BEAT; if (!GLOCK.play(at, m, .2, 1.2, .6, master)) pluck(at, m - 12, .22, 1.4); });
}

export { jingle, loadJingle };
