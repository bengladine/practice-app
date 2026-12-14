#!/usr/bin/env python3
"""Builds the recorded notes of the piano, organ, bass and ukulele (app/piano/samples, app/guitar/samples).
The guitar has its own script (tools/guitar-samples.py, it rings out recordings that stop early), the cello too
(tools/cello-samples.py, it cuts notes out of scale recordings).

  python3 tools/samples.py piano   "<VCSL>/Chordophones/Zithers/Grand Piano, Steinway B/NoSus"   app/piano/samples
  python3 tools/samples.py organ   "<VCSL>/Aerophones/Edge-blown Aerophones/Pipe Organ/Loud"      app/piano/samples
  python3 tools/samples.py bass    "<Black And Blue Basses>/Samples/darkblack/reg"               app/guitar/samples
  python3 tools/samples.py ukulele "<FreePats ukulele1>/samples"                                 app/guitar/samples
  python3 tools/samples.py glock   "<VCSL>/Idiophones/Struck Idiophones/Glockenspiel"           app/core/samples
  python3 tools/samples.py drums   "<Virtuosity Drums>/Samples/mid"                              app/core/samples

Sources (all CC0, free for any use, also commercial; the LICENSE-*.txt next to the notes):
  VCSL, the Versilian Community Sample Library: https://github.com/sgossner/VCSL
  Black And Blue Basses by Karoryfer Samples: https://github.com/sfzinstruments/karoryfer.black-and-blue-basses
  Ukulele by FreePats (recorded by Mateusz Dabrowski): https://github.com/freepats/ukulele1
  Virtuosity Drums by Versilian Studios and Karoryfer Samples: https://github.com/sfzinstruments/virtuosity_drums

For each note: tuned to exact pitch (A = 440) by resampling, cut to at most MAX seconds with a fade, the loudness of
its first part evened out across the notes, written as a 64 kbit/s mono MP3 (<prefix><midi>.mp3). The organ holds a
note as long as the key is down: its notes get a seamless loop (a stretch that ends the way it begins, crossfaded),
written to organ-loops.js with when the pipe has spoken, as tools/cello-samples.py does for the cello.
The drums (the chime when you practise drums) are single hits: not tuned, all scaled by the same factor so the kit
keeps its balance.
Needs ffmpeg (with libmp3lame) and numpy.
"""
import glob, os, re, subprocess, sys
import numpy as np

SR = 44100
NAMES = {"c": 0, "c#": 1, "db": 1, "d": 2, "d#": 3, "eb": 3, "e": 4, "f": 5, "f#": 6, "gb": 6, "g": 7, "g#": 8,
         "ab": 8, "a": 9, "a#": 10, "bb": 10, "b": 11}


def midi_of(name, octave_shift=0):
    m = re.match(r"([a-g](?:#|b)?)(-?\d)$", name.lower())
    return 12 * (int(m.group(2)) + 1 + octave_shift) + NAMES[m.group(1)]


# per instrument: which files, how their names give the note, which notes to keep, how long, how to measure
CONF = {
    # Steinway B, no sustain pedal, close mics, medium velocity (vl3). A whole tone apart: every note from A#1 to C7.
    "piano": dict(glob="JHPiano_NoSus_Close_*_vl3_rr1.wav", name=r"Close_([A-G]#?-?\d)_", shift=0,
                  keep=lambda m: 34 <= m <= 96, prefix="p", max=4.0, fade=0.4, tune=(0.1, 0.6), level=(0.0, 0.3)),
    # pipe organ, manual 3 (an open flue stop), A1 to C6, a minor third apart; it holds, so it loops
    "organ": dict(glob="Rode_Man3Open_*.wav", name=r"Man3Open_([A-G]#?-?\d)\.wav", shift=0,
                  keep=lambda m: True, prefix="o", max=3.0, fade=0.15, tune=(0.5, 2.0), level=(0.5, 2.0), loop=True),
    # Black And Blue Basses, "dark black" (fingered electric bass), mf, every semitone; named an octave up
    # (darkblack_a2 is A1, MIDI 33). Every third note from B0 (a 5-string's low B).
    "bass": dict(glob="darkblack_*_mf_rr1.wav", name=r"darkblack_([a-g]b?\d)_", shift=-1,
                 keep=lambda m: (m - 23) % 3 == 0 and m <= 62, prefix="b", max=3.0, fade=0.3, tune=(0.15, 1.0), level=(0.0, 0.3)),
    # FreePats tenor ukulele, 13 notes C4 to C6
    "ukulele": dict(glob="*.flac", name=r"^([A-G]#?\d)\.flac", shift=0,
                    keep=lambda m: True, prefix="u", max=3.0, fade=0.2, tune=(0.1, 0.8), level=(0.0, 0.3)),
    # glockenspiel (the chime when the instrument isn't known), medium; it sounds an octave above its file names
    "glock": dict(glob="glock_medium_*_01.wav", name=r"glock_medium_([A-G]#?\d)_", shift=1,
                  keep=lambda m: True, prefix="k", max=3.0, fade=0.5, tune=(0.05, 0.4), level=(0.0, 0.3), peak=True),
}
# the drums, from the "mid" mic (the whole kit from a few metres): file, name here, seconds kept
DRUMS = [("kick/mid_kick_snoff_vl4_rr1.flac", "kick", 1.5), ("snare/mid_snare_center_vl26.flac", "snare", 1.5),
         ("htom/mid_htom_center_vl14.flac", "htom", 2.0), ("ltom/mid_ltom_center_vl14.flac", "ltom", 2.5),
         ("crash/mid_crash_crash_vl3_rr1.flac", "crash", 4.0)]
TARGET_RMS = 0.2


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", *args], input=data, capture_output=True, check=True).stdout


def load(path):
    return np.frombuffer(ffmpeg(["-i", path, "-f", "f64le", "-ac", "1", "-ar", str(SR), "-"]), dtype="<f8").copy()


def f0_at(frame, f0):
    """Pitch of one frame by autocorrelation, within a few semitones of the expected pitch (nan: unclear)."""
    frame = frame - frame.mean()
    n = len(frame)
    spec = np.fft.rfft(frame, 2 * n)
    ac = np.fft.irfft(spec * np.conj(spec))[:n]
    p = SR / f0
    lo, hi = int(p * 0.85), int(p * 1.18) + 2
    i = lo + int(np.argmax(ac[lo:hi]))
    if not lo < i < hi - 1:
        return float("nan")
    a, b, c = ac[i - 1], ac[i], ac[i + 1]
    d = 0.5 * (a - c) / (a - 2 * b + c) if a - 2 * b + c < 0 else 0.0
    return SR / (i + d)


def peak_at(frame, f0):
    """Pitch of one frame as the strongest spectral peak near f0 (a glockenspiel: almost a pure tone, but its overtones
    are not harmonic, which fools the autocorrelation)."""
    n = 1 << 19
    spec = np.abs(np.fft.rfft(frame * np.hanning(len(frame)), n))
    f = np.arange(len(spec)) * SR / n
    band = (f > f0 * 0.9) & (f < f0 * 1.1)
    return float(f[band][np.argmax(spec[band])])


def onset(y):
    """Where the sound starts: the first sample above 5 % of the peak (core/sampler.js finds it the same way)."""
    return int(np.argmax(np.abs(y) > np.abs(y).max() * 0.05))


def cents_off(x, midi, span, peak=False):
    """Median deviation in cents over span (seconds after the onset), 100 ms frames (vibrato, beats average out)."""
    on, win = onset(x), max(int(SR * 0.1), int(4 * SR / hz(midi)))
    vals = [1200 * np.log2((peak_at if peak else f0_at)(x[s:s + win], hz(midi)) / hz(midi))
            for s in range(on + int(SR * span[0]), min(len(x) - win, on + int(SR * span[1])), int(SR * 0.05))]
    return float(np.nanmedian(vals))


def smooth(v, n):
    return np.convolve(np.pad(v, (n // 2, n - 1 - n // 2), mode="edge"), np.ones(n) / n, "valid")


def flatten(x, on):
    """Evens out the level of the held part (organ): the recording swells and dips (pipes beating, the room), which a
    loop would repeat as a pulse every 1-2 s. The attack is left as it is; from 0.25 s on this eases in."""
    env = np.sqrt(smooth(x ** 2, int(SR * 0.15)))
    g = np.clip(TARGET_RMS / np.maximum(env, 1e-6), 0.5, 2.0)
    a, b = on + int(SR * 0.25), on + int(SR * 0.45)
    w = np.zeros(len(x))
    w[a:b] = np.linspace(0, 1, b - a)
    w[b:] = 1
    return x * (1 + w * (g - 1))


def add_loop(x, midi, on):
    """A seamless loop in the held part (organ): ends 0.3 s before the end, starts ~1.5 s earlier at the spot that
    looks most like it, the end crossfaded into what precedes the start, and the 30 ms after the end made the same
    as after the start (a browser that places the loop a few samples off still jumps between matching sounds)."""
    period = SR / hz(midi)
    w = int(2 * period)
    best = (-2.0, 0, 0)
    for le in range(len(x) - int(SR * 0.3), len(x) - int(SR * 0.6), -int(round(period))):
        ref = x[le - w:le + w]
        for ls in range(le - int(SR * 1.8), le - int(SR * 1.2)):
            s = x[ls - w:ls + w]
            c = float(np.dot(s, ref) / np.sqrt(np.dot(s, s) * np.dot(ref, ref) + 1e-12))
            if c > best[0]:
                best = (c, ls, le)
        if best[0] > 0.995:
            break
    score, ls, le = best
    cf = int(SR * 0.1)
    v = np.linspace(0, 1, cf)
    x[le - cf:le] = x[le - cf:le] * (1 - v) + x[ls - cf:ls] * v
    k = int(SR * 0.03)
    x[le:le + k] = x[ls:ls + k]
    return x, ls, le, score


def main(kind, src, dst):
    c = CONF[kind]
    os.makedirs(dst, exist_ok=True)
    files = {}
    for path in glob.glob(os.path.join(src, c["glob"])):
        m = re.search(c["name"], os.path.basename(path))
        if m:
            midi = midi_of(m.group(1), c["shift"])
            if c["keep"](midi):
                files[midi] = path
    if not files:
        sys.exit(f"no {c['glob']} in {src}")
    loops = {}
    for midi in sorted(files):
        x = load(files[midi])
        cents = cents_off(x, midi, c["tune"], c.get("peak", False))
        # play it 2^(-cents/1200) as fast: read as if recorded at that rate, then back to 44.1 kHz
        x = np.frombuffer(ffmpeg(["-f", "f64le", "-ar", str(round(SR * 2 ** (-cents / 1200))), "-ac", "1", "-i", "-",
                                  "-af", f"aresample={SR}:resampler=soxr", "-f", "f64le", "-"], x.astype("<f8").tobytes()),
                          dtype="<f8").copy()
        on = onset(x)
        start = max(0, on - int(SR * 0.005))
        x = x[start:start + int(SR * c["max"])].copy()
        on -= start
        a, b = on + int(SR * c["level"][0]), on + int(SR * c["level"][1])
        x *= TARGET_RMS / np.sqrt(np.mean(x[a:b] ** 2))
        if c.get("loop"):
            x = flatten(x, on)
            x, ls, le, score = add_loop(x, midi, on)
            env = np.sqrt(smooth(x ** 2, int(SR * 0.02)))
            ready = int(np.argmax(env >= 0.7 * TARGET_RMS))
        fade = int(SR * c["fade"])
        x[-fade:] *= np.linspace(1, 0, fade)
        x = np.clip(x, -0.99, 0.99)
        out = os.path.join(dst, f"{c['prefix']}{midi}.mp3")
        ffmpeg(["-y", "-f", "f64le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "64k", out],
               x.astype("<f8").tobytes())
        dec = load(out)   # ffmpeg drops the MP3's leading silence: positions match x
        check = cents_off(dec, midi, c["tune"], c.get("peak", False))
        extra = ""
        if c.get("loop"):
            o = onset(dec)
            loops[midi] = (round((ls - o) / SR, 6), round((le - o) / SR, 6), round(max(0, ready - o) / SR, 3))
            extra = f"  loop {loops[midi][0]:.2f}-{loops[midi][1]:.2f} s (match {score:.3f}) ready {loops[midi][2]:.2f} s"
        print(f"{os.path.basename(out)}  was {cents:+6.1f} cents, now {check:+5.1f}  {len(x) / SR:.1f} s"
              f"{extra}  {os.path.getsize(out) // 1024} KB")
    if loops:
        with open(os.path.join(dst, f"{kind}-loops.js"), "w") as f:
            f.write(f"// Made by tools/samples.py {kind}. Per note (MIDI): [loop start, loop end, ready], in seconds from where\n"
                    "// its sound starts: the stretch that repeats seamlessly, and when the pipe has reached 70 % of its level.\n"
                    f"// Every note here has a samples/{c['prefix']}<midi>.mp3.\n"
                    "export const LOOPS = {\n" + ",\n".join(f"  {m}: [{a}, {b}, {r}]" for m, (a, b, r) in loops.items()) + "\n};\n")


def drums(src, dst):
    hits = []
    for f, name, secs in DRUMS:
        x = load(os.path.join(src, f))
        on = max(0, onset(x) - int(SR * 0.002))
        x = x[on:on + int(SR * secs)].copy()
        fade = int(SR * min(0.5, secs / 3))
        x[-fade:] *= np.linspace(1, 0, fade) ** 2
        hits.append((name, x))
    k = 0.9 / max(np.abs(x).max() for _, x in hits)
    for name, x in hits:
        out = os.path.join(dst, f"d-{name}.mp3")
        ffmpeg(["-y", "-f", "f64le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "64k", out],
               (x * k).astype("<f8").tobytes())
        print(f"{os.path.basename(out)}  peak {np.abs(x * k).max():.2f}  {len(x) / SR:.1f} s  {os.path.getsize(out) // 1024} KB")


if __name__ == "__main__":
    drums(*sys.argv[2:4]) if sys.argv[1] == "drums" else main(*sys.argv[1:4])
