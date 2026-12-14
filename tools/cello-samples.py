#!/usr/bin/env python3
"""Builds app/cello/samples/ (c<midi>.mp3 + loops.js) from the University of Iowa cello recordings (MIS, Cello 2012,
arco, mf, mono 16/44.1).

The Iowa files are chromatic scales: one bowed note (about 3 seconds of bow, then the room ringing out) after another.
For each note we keep (PICK), this script:
  - measures how far it is from the exact pitch (the player is often 10-50 cents sharp) and resamples it so it is
    exactly in tune (A = 440);
  - finds where the bow stops (the sound drops or the pitch moves) and keeps up to there, plus a short release;
  - evens out the loudness of the held part (the bow gets a little quieter as it goes) and of all notes;
  - makes the held part loopable for long notes: a stretch that ends the way it begins, crossfaded, so the app
    can repeat it without a click (cello/sound.js). Loop points go to loops.js, in seconds from where the sound starts.

  1. Download Cello.arco.mono.1644.1.zip from https://theremin.music.uiowa.edu/MIScello2012.html and unzip it.
  2. python3 tools/cello-samples.py <folder with the .aif files> app/cello/samples
Needs ffmpeg (with libmp3lame) and numpy.
"""
import glob, os, re, subprocess, sys
import numpy as np

SR = 44100
NAMES = {"C": 0, "Db": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "Gb": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}
# The notes we keep (MIDI) and the string each is taken from: the string a cellist in first position would use,
# open strings as recorded (no shift). Every other note is played from the nearest one, at most a semitone away
# (cello/sound.js). C2 is the open C string; C5 is above what the app plays (ear training goes up to about B4).
PICK = {36: "C", 39: "C", 41: "C", 43: "G", 46: "G", 48: "G", 50: "D", 53: "D", 55: "D",
        57: "A", 60: "A", 63: "A", 66: "A", 69: "A", 72: "A"}
TARGET_RMS = 0.2   # loudness of the held part of every note
RELEASE = 0.35     # seconds kept after the bow stops
WIN, HOP = int(SR * 0.1), int(SR * 0.05)


def midi_of(name):
    m = re.match(r"([A-G]b?)(\d)", name)
    return 12 * (int(m.group(2)) + 1) + NAMES[m.group(1)]


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", *args], input=data, capture_output=True, check=True).stdout


def load(path):
    return np.frombuffer(ffmpeg(["-i", path, "-f", "f64le", "-ac", "1", "-ar", str(SR), "-"]), dtype="<f8").copy()


def notes_in(x):
    """(start, end) in samples of each note: louder than -45 dB for at least 1.5 s, gaps under 0.25 s joined."""
    hop = 441
    env = np.sqrt(np.convolve(x ** 2, np.ones(hop) / hop, "same"))[::hop]
    on = env > 10 ** (-45 / 20)
    segs, st = [], None
    for i, v in enumerate(on):
        if v and st is None:
            st = i
        if not v and st is not None:
            segs.append([st, i]); st = None
    if st is not None:
        segs.append([st, len(on)])
    joined = []
    for s in segs:
        if joined and s[0] - joined[-1][1] < 25:
            joined[-1][1] = s[1]
        else:
            joined.append(s)
    return [(a * hop, b * hop) for a, b in joined if b - a > 150]


def f0_at(frame, f0):
    """Pitch of one frame by autocorrelation, looking within a few semitones of the expected pitch (nan: unclear)."""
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


def track(x, midi):
    """Per 50 ms from 0.3 s: (time in s, cents from the exact pitch, loudness)."""
    out = []
    for s in range(int(SR * 0.3), len(x) - WIN, HOP):
        fr = x[s:s + WIN]
        out.append((s / SR, 1200 * np.log2(f0_at(fr, hz(midi)) / hz(midi)), float(np.sqrt(np.mean(fr ** 2)))))
    return out


def bow_end(tr):
    """When the bow stops: the first moment after 1 s the sound is under 40 % of the held level or the pitch is more
    than 40 cents from the note's own pitch."""
    held = [t for t in tr if 0.5 <= t[0] <= 2.0]
    ref_rms = np.median([t[2] for t in held])
    ref_c = np.nanmedian([t[1] for t in held])
    for t, c, r in tr:
        if t > 1.0 and (r < 0.4 * ref_rms or not np.isfinite(c) or abs(c - ref_c) > 40):
            return t
    return tr[-1][0]


def smooth(v, n):
    k = np.ones(n) / n
    return np.convolve(np.pad(v, (n // 2, n - 1 - n // 2), mode="edge"), k, "valid")


def best_match(x, around, ref, period, lo):
    """Sample near `around` (within 0.3 s, not before lo) whose surroundings look most like those of `ref`."""
    w = 2 * period
    b = x[ref - w:ref + w]
    best, score = around, -2.0
    for a in range(max(lo, around - int(SR * 0.3)), min(ref - int(SR * 1.0), around + int(SR * 0.3))):
        s = x[a - w:a + w]
        c = float(np.dot(s, b) / np.sqrt(np.dot(s, s) * np.dot(b, b) + 1e-12))
        if c > score:
            best, score = a, c
    return best, score


def make(x, midi):
    """x: one note, already in tune. Returns (sound, loop start, loop end, ready, match, bow end): loop and ready
    (when the note has reached 70 % of its held level) as sample positions."""
    end = bow_end(track(x, midi))
    if end < 2.0:
        sys.exit(f"c{midi}: the bow only holds {end:.1f} s; pick another recording")
    x = x[:int((end + RELEASE) * SR)].copy()
    # even out the held part: from where the bow has reached its level (90 %) to where it stops, divide by the smoothed
    # loudness; the attack before it stays as recorded (the correction ramps in over 0.1 s), and the release keeps the
    # last correction so it fades as recorded
    e = int(end * SR)
    fast = np.sqrt(smooth(x ** 2, int(SR * 0.05)))
    level = np.median(fast[int(SR * 0.6):e])
    a1 = int(np.argmax(fast >= 0.9 * level))
    a0 = max(0, a1 - int(SR * 0.1))
    env = np.sqrt(smooth(x ** 2, int(SR * 0.25)))
    g = np.ones(len(x))
    g[a1:e] = np.clip(np.median(env[a1:e]) / np.maximum(env[a1:e], 1e-6), 0.6, 1.8)
    g[a0:a1] = np.linspace(1, g[a1], a1 - a0)
    g[e:] = g[e - 1]
    x *= smooth(g, int(SR * 0.05))
    x *= TARGET_RMS / np.sqrt(np.mean(x[a1:e] ** 2))
    # the loop: ends 0.15 s before the bow stops, starts about 2 s earlier (0.6 s in at the earliest, at least 1 s long)
    # at the spot most like it
    period = int(round(SR / hz(midi)))
    # (the end may move up to 0.3 s earlier, a period at a time, if that gives a better match)
    ls, le, score = 0, 0, -2.0
    for end_at in range(e - int(SR * 0.15), e - int(SR * 0.45), -period):
        a, sc = best_match(x, max(int(SR * 0.6), end_at - int(SR * 2.0)), end_at, period, int(SR * 0.6))
        if sc > score + 0.005:
            ls, le, score = a, end_at, sc
    cf = min(int(SR * 0.2), (le - ls) // 3)
    w = np.linspace(0, 1, cf)
    # crossfade the end of the loop into what comes just before its start: the jump from le back to ls is seamless
    x[le - cf:le] = x[le - cf:le] * (1 - w) + x[ls - cf:ls] * w
    # and just past the loop end, the same sound as just past its start (then back to the recording): a browser that
    # places the loop a few samples off (where its decoded MP3 starts) still jumps between matching sounds.
    # Past the loop end is only ever played by a looping note, which turns back before it gets there.
    k, k2 = int(SR * 0.03), int(SR * 0.01)
    x[le:le + k] = x[ls:ls + k]
    w2 = np.linspace(0, 1, k2)
    x[le + k:le + k + k2] = x[ls + k:ls + k + k2] * (1 - w2) + x[le + k:le + k + k2] * w2
    fade = int(SR * 0.08)
    x[-fade:] *= np.linspace(1, 0, fade)
    x = np.clip(x, -0.99, 0.99)
    fast = np.sqrt(smooth(x ** 2, int(SR * 0.02)))
    ready = int(np.argmax(fast >= 0.7 * TARGET_RMS))
    return x, ls, le, ready, score, end


def onset(y):
    """Where the sound starts: the first sample above 5 % of the peak. cello/sound.js finds it the same way in what the
    browser decoded, so the loop points (counted from here) land right whatever silence its MP3 decoder puts in front."""
    return int(np.argmax(np.abs(y) > np.abs(y).max() * 0.05))


def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    found = {}
    for path in sorted(glob.glob(os.path.join(src, "Cello.arco.mf.*.aif"))):
        m = re.search(r"sul([A-G])\.([A-G]b?\d)([A-G]b?\d)", os.path.basename(path))
        string, lo, hi = m.group(1), midi_of(m.group(2)), midi_of(m.group(3))
        x = load(path)
        segs = notes_in(x)
        if len(segs) != hi - lo + 1:
            sys.exit(f"{os.path.basename(path)}: {len(segs)} notes found, {hi - lo + 1} expected")
        for k, (a, b) in enumerate(segs):
            if PICK.get(lo + k) == string and lo + k not in found:
                found[lo + k] = x[max(0, a - int(SR * 0.01)):b]
    missing = sorted(set(PICK) - set(found))
    if missing:
        sys.exit(f"not found: {missing}")
    loops = {}
    for midi in sorted(PICK):
        x = found[midi]
        held = [c for t, c, r in track(x, midi) if 0.5 <= t <= 2.0]
        cents = float(np.nanmedian(held))
        # play it 2^(-cents/1200) as fast: read as if recorded at that rate, then back to 44.1 kHz
        x = np.frombuffer(ffmpeg(["-f", "f64le", "-ar", str(round(SR * 2 ** (-cents / 1200))), "-ac", "1", "-i", "-",
                                  "-af", f"aresample={SR}:resampler=soxr", "-f", "f64le", "-"], x.astype("<f8").tobytes()),
                          dtype="<f8").copy()
        x, ls, le, ready, score, end = make(x, midi)
        out = os.path.join(dst, f"c{midi}.mp3")
        ffmpeg(["-y", "-f", "f64le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "64k", out],
               x.astype("<f8").tobytes())
        dec = load(out)   # ffmpeg drops the MP3's leading silence: positions match x
        check = float(np.nanmedian([c for t, c, r in track(dec, midi) if 0.5 <= t <= 2.0]))
        on = onset(dec)
        if abs(on - onset(x)) > SR * 0.002:
            sys.exit(f"c{midi}: onset moved {abs(on - onset(x))} samples in the MP3")
        ls, le, ready = (ls - on) / SR, (le - on) / SR, max(0, ready - on) / SR
        loops[midi] = (round(ls, 6), round(le, 6), round(ready, 3))
        print(f"c{midi}.mp3  was {cents:+5.1f} cents, now {check:+5.1f}  bow {end:.1f} s  ready {ready:.2f} s  loop {ls:.2f}-{le:.2f} s "
              f"(match {score:.3f})  {os.path.getsize(out) // 1024} KB")
    with open(os.path.join(dst, "loops.js"), "w") as f:
        f.write("// Made by tools/cello-samples.py. Per note (MIDI): [loop start, loop end, ready], in seconds from where its\n"
                "// sound starts: the stretch that repeats seamlessly, and when the bow has reached 70 % of its held level.\n"
                "// Every note here has a samples/c<midi>.mp3.\n"
                "export const LOOPS = {\n" + ",\n".join(f"  {m}: [{a}, {b}, {c}]" for m, (a, b, c) in loops.items()) + "\n};\n")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
