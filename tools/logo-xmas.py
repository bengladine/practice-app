#!/usr/bin/env python3
"""The Christmas logo (temporary, app/xmas.css): app/img/logo-round.webp with a berry red metronome on white, in the snow.
   Run after tools/logo-arm.py: python3 tools/logo-xmas.py   (needs Pillow and numpy)."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
IMG = Path(__file__).resolve().parent.parent / "app/img"
K = 4
im = Image.open(IMG / "logo-round.webp").convert("RGB")
a = np.asarray(im).astype(float) / 255
def shape(draw, blur=.6):
    m = Image.new("L", (720 * K,) * 2, 0); draw(ImageDraw.Draw(m))
    return np.asarray(m.resize((720, 720), Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur))).astype(float)[..., None] / 255
z = lambda x, y: ((140 + x / 2.5) * K, (110 + y / 2.5) * K)
body = shape(lambda d: d.polygon([z(345, 74), z(670, 74), z(962, 1272), z(42, 1272)], fill=255))
mx, mn = a.max(2, keepdims=True), a.min(2, keepdims=True)
sat = (mx - mn) / np.maximum(mx, 1e-3)
# paper: how much a pixel is cream/peach background (light, little colour) → white, the big disc a cool pale blue
light = np.clip((mx - .86) / .08, 0, 1) * np.clip((.42 - sat) / .12, 0, 1)
disc = np.clip((sat - .10) / .10, 0, 1)
paper = np.array([1, 1, 1]) * (1 - disc) + np.array([.875, .925, .94]) * disc
out = a * (1 - light) + paper * light
# the metronome: orange → berry red, its shades kept; the face white, its marks gold
v = mx; frame = np.clip((sat - .45) / .15, 0, 1) * np.clip((v - .45) / .1, 0, 1)
shade = np.clip((a[..., 1:2] - .38) / .22, 0, 1)
red = np.array([.55, .07, .13]) * (1 - shade) + np.array([.80, .15, .23]) * shade
face = shape(lambda d: d.polygon([z(402, 188), z(612, 188), z(758, 970), z(260, 970)], fill=255))
gold = np.clip((sat - .12) / .4, 0, 1)
inside = np.array([1, 1, 1]) * (1 - gold) + np.array([.90, .66, .22]) * gold
dark = np.clip((.5 - v) / .15, 0, 1)
inside = inside * (1 - dark) + a * dark
met = out * (1 - frame) + red * frame
met = met * (1 - face) + inside * face
out = out * (1 - body) + met * body
# a snowdrift in front of the feet
def drift(d):
    d.ellipse([-120 * K, 598 * K, 420 * K, 900 * K], fill=255); d.ellipse([300 * K, 606 * K, 860 * K, 920 * K], fill=255); d.ellipse([130 * K, 603 * K, 590 * K, 960 * K], fill=255)
s = shape(drift); y = np.linspace(0, 1, 720)[:, None, None]
snow = np.array([1, 1, 1]) * (1 - np.clip((y - .84) / .3, 0, 1)) + np.array([.80, .88, .91]) * np.clip((y - .84) / .3, 0, 1)
edge = shape(drift, 5) * (1 - s)
out = out * (1 - edge * .25) + np.array([.55, .68, .74]) * edge * .25
out = out * (1 - s) + snow * s
Image.fromarray((np.clip(out, 0, 1) * 255).round().astype("uint8")).save(IMG / "logo-round-xmas.webp", quality=88, method=6)
