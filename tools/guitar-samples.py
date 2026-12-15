#!/usr/bin/env python3
"""Builds app/guitar/samples/g<midi>.mp3 from a steel-string acoustic guitar: a Martin HD-28 sampled by Jeff Learman
for the Discord SFZ GM Bank (CC0: free for any use, also commercial; see app/guitar/samples/LICENSE-Martin-HD28.txt).
15 notes, E2 to B5, one every 3 semitones; the app plays every other note from the nearest one (guitar/sound.js).

For each note this script:
  - measures how far it is from the exact pitch (the recordings are 5-15 cents flat) and resamples it so it is
    exactly in tune (A = 440): the tuner plays these as reference notes;
  - lets it ring out: the recordings stop while the string is still sounding (30-40 dB down, some after 0.7 s), so
    the last stretch is repeated (crossfaded, a whole number of periods) and fades on at the rate the string was
    dying away, down to silence;
  - evens out the loudness of the pluck (the first 0.3 s) across the notes.

  1. git clone https://github.com/sfzinstruments/Discord-SFZ-GM-Bank
     (the notes are in "Discord GM/Melodic/026-Acoustic Guitar (steel)/MartinGM2_<midi>_<name>_1.wav")
  2. python3 tools/guitar-samples.py "<that folder>" app/guitar/samples
Needs ffmpeg (with libmp3lame) and numpy.
"""
import glob, os, re, subprocess, sys
import numpy as np

SR = 44100
TARGET_RMS = 0.2   # loudness of the first 0.3 s of every note
FLOOR_DB = -60     # ring out until this far below the start
MAX_LEN = 3.0      # seconds at most (the app plays a guitar note for 2.8 s at most)


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", *args], input=data, capture_output=True, check=True).stdout


def load(path):
    return np.frombuffer(ffmpeg(["-i", path, "-f", "f64le", "-ac", "1", "-ar", str(SR), "-"]), dtype="<f8").copy()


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


def cents_off(x, midi):
    """Median deviation in cents from 0.15 s to 1.2 s (after the pluck, while it rings clearly), 100 ms frames."""
    win = int(SR * 0.1)
    vals = [1200 * np.log2(f0_at(x[s:s + win], hz(midi)) / hz(midi))
            for s in range(int(SR * 0.15), min(len(x) - win, int(SR * 1.2)), int(SR * 0.05))]
    return float(np.nanmedian(vals))


def onset(y):
    """Where the sound starts: the first sample above 5 % of the peak (guitar/sound.js finds it the same way)."""
    return int(np.argmax(np.abs(y) > np.abs(y).max() * 0.05))


def ring_out(x, midi):
    """Continue a note that stops while still ringing: repeat its last stretch, fading at the string's own rate."""
    n = len(x)
    period = SR / hz(midi)
    # how fast it was dying away: a straight line through the loudness (dB) of the last second (or last half)
    win = int(SR * 0.05)
    start = max(int(SR * 0.2), n - int(SR * 1.0)) if n > SR * 0.6 else n // 2
    ts = np.arange(start, n - win, win)
    db = np.array([10 * np.log10(np.mean(x[s:s + win] ** 2) + 1e-12) for s in ts])
    slope = np.polyfit(ts / SR, db, 1)[0]                 # dB per second (negative)
    rate = max(-slope, 6.0) * np.log(10) / 20             # natural-log amplitude decay per second, at least 6 dB/s
    # the stretch to repeat: the last ~0.15 s, a whole number of periods, ending 5 ms before the end
    b = n - int(SR * 0.005)
    length = int(round(max(3, round(SR * 0.15 / period)) * period))
    a = b - length
    cf = min(int(SR * 0.03), length // 3)
    t = np.arange(n) / SR
    flat = x * np.exp(rate * (t - t[b]))                  # level held at that of sample b, so repeats don't step
    w = np.linspace(0, 1, cf)
    tile = flat[a:b].copy()
    tile[-cf:] = flat[b - cf:b] * (1 - w) + flat[a - cf:a] * w          # tile end flows into tile start
    head = x[:b].copy()
    head[-cf:] = x[b - cf:b] * (1 - w) + flat[a - cf:a] * w             # the recording flows into the first tile
    level0 = np.sqrt(np.mean(x[:int(SR * 0.3)] ** 2))
    level_b = np.sqrt(np.mean(x[b - win:b] ** 2))
    more = np.log(level_b / level0 / 10 ** (FLOOR_DB / 20)) / rate     # seconds until FLOOR_DB below the start
    total = int(min(MAX_LEN * SR, b + max(0.0, more) * SR + SR * 0.1))
    if total <= b:
        return x
    ext = np.resize(tile, total - b) * np.exp(-rate * np.arange(total - b) / SR)
    y = np.concatenate([head, ext])
    fade = int(SR * 0.1)
    y[-fade:] *= np.linspace(1, 0, fade)
    return y


def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    files = sorted(glob.glob(os.path.join(src, "MartinGM2_*_1.wav")))
    if len(files) != 15:
        sys.exit(f"expected 15 MartinGM2_*_1.wav files in {src}, found {len(files)}")
    for path in files:
        midi = int(re.search(r"MartinGM2_(\d{3})_", os.path.basename(path)).group(1))
        x = load(path)
        cents = cents_off(x, midi)
        # play it 2^(-cents/1200) as fast: read as if recorded at that rate, then back to 44.1 kHz
        x = np.frombuffer(ffmpeg(["-f", "f64le", "-ar", str(round(SR * 2 ** (-cents / 1200))), "-ac", "1", "-i", "-",
                                  "-af", f"aresample={SR}:resampler=soxr", "-f", "f64le", "-"], x.astype("<f8").tobytes()),
                          dtype="<f8").copy()
        was = len(x) / SR
        x = ring_out(x, midi)
        on = onset(x)
        x *= TARGET_RMS / np.sqrt(np.mean(x[on:on + int(SR * 0.3)] ** 2))
        x = np.clip(x, -0.99, 0.99)
        out = os.path.join(dst, f"g{midi}.mp3")
        ffmpeg(["-y", "-f", "f64le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "64k", out],
               x.astype("<f8").tobytes())
        check = cents_off(load(out), midi)
        print(f"g{midi}.mp3  was {cents:+5.1f} cents, now {check:+5.1f}  {was:.1f} s -> {len(x) / SR:.1f} s  "
              f"{os.path.getsize(out) // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
