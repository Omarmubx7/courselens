"""Generate HTU Bridge icons (16/32/48/128) — a white bridge glyph on indigo.
Run: python tools/icon/make_icon.py
"""
import math
import os
from PIL import Image, ImageDraw

SIZES = [16, 32, 48, 128]
BG = (26, 86, 219, 255)      # #1a56db
FG = (255, 255, 255, 255)
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "extension", "icons")


def draw(size):
    s = 8  # supersample
    S = size * s
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = int(S * 0.22)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=radius, fill=BG)

    cx = S / 2
    deck_y = S * 0.66
    arch_w = S * 0.66
    arch_h = S * 0.34
    stroke = max(2, int(S * 0.055))

    # arch (upper half of an ellipse)
    bbox = [cx - arch_w / 2, deck_y - arch_h * 2, cx + arch_w / 2, deck_y + arch_h * 0.2]
    d.arc(bbox, start=180, end=360, fill=FG, width=stroke)
    # deck
    d.line([(S * 0.16, deck_y), (S * 0.84, deck_y)], fill=FG, width=stroke)
    # piers
    for fx in (0.24, 0.5, 0.76):
        x = S * fx
        top = deck_y - math.sqrt(max(0.0, (arch_h ** 2) * (1 - ((x - cx) / (arch_w / 2)) ** 2) * 0.0))  # placeholder, drawn below
        d.line([(x, deck_y), (x, S * 0.8)], fill=FG, width=stroke)
    # piers connect arch to deck: draw verticals from deck up to arch curve
    for fx in (0.24, 0.5, 0.76):
        x = S * fx
        # y on the ellipse at x
        t = (x - cx) / (arch_w / 2)
        y_on_arch = deck_y - arch_h * math.sqrt(max(0.0, 1 - t * t))
        d.line([(x, y_on_arch), (x, deck_y)], fill=FG, width=stroke)

    return img.resize((size, size), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
for size in SIZES:
    path = os.path.join(OUT, f"icon{size}.png")
    draw(size).save(path)
    print("wrote", path)
