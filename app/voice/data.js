// Voice data, without the browser (the request agent and the tests use it too): voice types with their comfortable
// range (MIDI), warm-up patterns (scale degrees as semitones from the start note), note names with octave.
const VOICE_TYPES = [
  ["bas", "Bas", 40, 64], ["bariton", "Bariton", 43, 67], ["tenor", "Tenor", 48, 72],
  ["alt", "Alt", 53, 77], ["mezzo", "Mezzosopraan", 57, 81], ["sopraan", "Sopraan", 60, 84]
];
const voiceType = id => VOICE_TYPES.find(v => v[0] === id) || VOICE_TYPES[2];
// [id, label, semitones from the start note, sung on]
const PATTERNS = [
  ["five", "Vijftoonsladder 1-2-3-4-5-4-3-2-1", [0, 2, 4, 5, 7, 5, 4, 2, 0], "‘ma-me-mi-mo-mu’ of op een lip trill"],
  ["triad", "Drieklank 1-3-5-3-1", [0, 4, 7, 4, 0], "‘nee-nee-nee’ of ‘zing’"],
  ["octave", "Octaafsprong 1-8-5-3-1", [0, 12, 7, 4, 0], "‘wow’ of op een sirene"],
  ["nine", "Ladder 1 tot 9 en terug", [0, 2, 4, 5, 7, 9, 11, 12, 14, 12, 11, 9, 7, 5, 4, 2, 0], "‘a’ op één adem"],
  ["hum", "Neuriën 1-2-3-2-1", [0, 2, 4, 2, 0], "neuriënd (‘mmm’), lippen los"]
];
const pattern = id => PATTERNS.find(p => p[0] === id) || PATTERNS[0];
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteLabel = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

// the start notes of a warm-up: from the bottom of the range up by a half step while the pattern's top note stays
// 2 half steps under the top of the range; "op-neer" comes back down too
function warmupStarts(d) {
  const [, , lo, hi] = voiceType(d.voice), iv = pattern(d.pattern)[2], top = Math.max(...iv);
  const first = lo + 2, last = hi - 2 - top;
  const up = []; for (let s = first; s <= last; s++) up.push(s);
  if (!up.length) up.push(first);
  return d.dir === "op" ? up : up.concat(up.slice(0, -1).reverse());
}

// pitch: cents from the nearest note, and how far from a target (octave-free: singing an octave lower counts)
const midiOf = f => 69 + 12 * Math.log2(f / 440);
function offTarget(freq, target, anyOctave) {
  const m = midiOf(freq);
  let diff = (m - target) * 100;
  if (anyOctave) diff = ((diff % 1200) + 1800) % 1200 - 600;     // -600 … +600 around the nearest octave of the target
  return { cents: Math.round(diff), octave: Math.round((m - target - diff / 100) / 12), sung: Math.round(m) };
}

export { NAMES, PATTERNS, VOICE_TYPES, midiOf, noteLabel, offTarget, pattern, voiceType, warmupStarts };
