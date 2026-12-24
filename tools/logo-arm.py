#!/usr/bin/env python3
"""The opening screen's logo in two layers, so the metronome's arm can swing (app/index.html, .boot):
   app/img/logo-round.webp  the logo without the arm; app/img/logo-arm.svg  the arm, upright (app.css turns it).
   Run: python3 tools/logo-arm.py   (needs Pillow). Source: app/img/icon-source.png (960 px)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
IMG = Path(__file__).resolve().parent.parent / "app/img"
K = 4                                                # draw 4x larger, then shrink: smooth edges
im = Image.open(IMG / "icon-source.png").convert("RGB").crop((77, 48, 883, 854)).resize((720, 720), Image.LANCZOS)
z = lambda x, y: ((140 + x / 2.5) * K, (110 + y / 2.5) * K)   # measured on a 2.5x enlargement of the metronome
px = lambda x, y: im.getpixel((round(140 + x / 2.5), round(110 + y / 2.5)))
hub, tip = (526, 980), (905, 222)
# what is behind the arm: background, frame, face, and the two scale marks it crosses
back = im.resize((720 * K,) * 2, Image.BICUBIC); d = ImageDraw.Draw(back)
d.rectangle([z(560, 150), z(960, 900)], fill=px(960, 330))
d.polygon([z(560, 120), z(662, 120), z(905, 1063), z(560, 1063)], fill=px(700, 420))
d.polygon([z(540, 200), z(621, 200), z(768, 950), z(540, 950)], fill=px(640, 560))
for y, x2 in ((636, 633), (728, 651), (821, 670)):
    d.rounded_rectangle([z(551, y - 7.5), z(x2, y + 7.5)], radius=3 * K, fill=px(580, y))
# only where the arm is, a little wider
mask = Image.new("L", back.size, 0); m = ImageDraw.Draw(mask)
m.line([z(*hub), z(*tip)], fill=255, width=round(50 / 2.5 * K))
m.ellipse([z(tip[0] - 27, tip[1] - 27), z(tip[0] + 27, tip[1] + 27)], fill=255)
m.polygon([z(812, 258), z(938, 318), z(864, 452), z(746, 390)], fill=255)
m.ellipse([z(hub[0] - 62, hub[1] - 62), z(hub[0] + 62, hub[1] + 62)], fill=0)      # the hub stays
mask = mask.filter(ImageFilter.GaussianBlur(K))
big = im.resize(back.size, Image.BICUBIC); big.paste(back, (0, 0), mask)
big.resize((720, 720), Image.LANCZOS).save(IMG / "logo-round.webp", quality=86, method=6)
(IMG / "logo-arm.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 720"><path d="M350.4 502V170" stroke="#2f231b" stroke-width="13" stroke-linecap="round"/>'
  '<rect x="326" y="198" width="49" height="49" rx="5" fill="#4a3829"/></svg>\n')
