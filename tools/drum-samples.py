#!/usr/bin/env python3
"""Builds the recorded drum kit the app jams along with (app/core/drumkit, played by app/core/drums.js).

  python3 tools/drum-samples.py "<virtuosity_drums>/Samples" app/core/drumkit

Source (CC0, free for any use, also commercial): Virtuosity Drums by Versilian Studios and Karoryfer Samples, a jazz kit
played by Austin McMahon: https://github.com/sfzinstruments/virtuosity_drums
For each drum: the microphones mixed (they were recorded together, so they stay in time), the silence in front cut off,
shortened with a fade, brought to the same peak, written as a mono MP3 (d<number>.mp3). How loud each drum plays is in
app/core/drums.js. Needs ffmpeg (with libmp3lame) and numpy.
"""
import os, subprocess, sys
import numpy as np

SR = 44100
# number: (file, {microphone: how much of it}, length in seconds)
KIT = {
    1: ("kick/{}_kick_snon_vl3_rr1.flac", {"kickmic": 1, "mid": 1, "oh": .7}, .9),
    2: ("snare/{}_snare_center_vl24.flac", {"mid": 1, "oh": 1}, .9),        # normal
    3: ("snare/{}_snare_center_vl32.flac", {"mid": 1, "oh": 1}, 1.0),       # accent
    4: ("snare/{}_snare_center_vl9.flac", {"mid": 1, "oh": 1}, .5),         # ghost note
    5: ("snare/{}_snare_crossstick_vl12.flac", {"mid": 1, "oh": 1}, .5),
    6: ("hh/{}_hh_closed_vl3_rr1.flac", {"mid": 1, "oh": 1}, .5),
    7: ("hh/{}_hh_closed_vl3_rr2.flac", {"mid": 1, "oh": 1}, .5),           # another take, so eighths don't sound like a machine
    8: ("hh/{}_hh_open_vl3_rr1.flac", {"mid": 1, "oh": 1}, 2.0),
    9: ("hh/{}_hh_pedal_vl2_rr1.flac", {"mid": 1, "oh": 1}, .5),
    10: ("ride/{}_ride_ride_vl3_rr1.flac", {"mid": 1, "oh": 1}, 2.5),
    11: ("ride/{}_ride_bell_vl3_rr1.flac", {"mid": 1, "oh": 1}, 2.0),
    12: ("crash/{}_crash_crash_vl3_rr1.flac", {"mid": 1, "oh": 1}, 3.0),
    13: ("htom/{}_htom_center_vl12.flac", {"mid": 1, "oh": 1}, 1.2),
    14: ("ltom/{}_ltom_center_vl12.flac", {"mid": 1, "oh": 1}, 1.5),
    15: ("perc/mid/cowbell/Cowbell1_Normal_v2_rr1_Mid.wav", None, .6),
}


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def main(src, out):
    os.makedirs(out, exist_ok=True)
    for k, (name, mics, length) in KIT.items():
        if mics:
            parts = [read(os.path.join(src, m, name.format(m))) * v for m, v in mics.items()]
            n = min(map(len, parts))
            x = sum(p[:n] for p in parts)
        else:
            x = read(os.path.join(src, name))
        start = max(0, int(np.argmax(np.abs(x) > np.abs(x).max() * .05)) - int(.002 * SR))
        x = x[start:start + int(length * SR)].copy()
        fade = int(min(.4, length * .4) * SR)
        x[-fade:] *= np.linspace(1, 0, fade) ** 2
        x *= .85 / np.abs(x).max()
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "96k",
                        os.path.join(out, f"d{k}.mp3")], input=x.astype(np.float32).tobytes(), check=True)
        print(k, name, f"{len(x) / SR:.2f} s", f"rms first 100 ms {np.sqrt(np.mean(x[:SR // 10] ** 2)):.3f}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
