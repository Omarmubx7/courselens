"""Generate HTU Bridge icons (16/32/48/128) plus a preview sheet.

The mark is a "bridge H": two pillars joined by an arch, white on the
blue -> indigo gradient used across the UI. Simple enough to read at 16 px.
Run: python tools/icon/make_icon.py
"""
import os
from PIL import Image, ImageDraw

SIZES = [16, 32, 48, 128]
TOP_LEFT = (37, 99, 235)      # #2563eb
BOTTOM_RIGHT = (109, 40, 217)  # #6d28d9
FG = (255, 255, 255, 255)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "extension", "icons")


def gradient(S):
    g = Image.new("RGBA", (S, S))
    px = g.load()
    for y in range(S):
        for x in range(S):
            t = (x + y) / (2 * (S - 1))
            px[x, y] = tuple(int(a + (b - a) * t) for a, b in zip(TOP_LEFT, BOTTOM_RIGHT)) + (255,)
    return g


def quad(p0, p1, p2, t):
    u = 1 - t
    return (u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
            u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1])


def draw(size):
    s = 8 if size >= 48 else 16  # supersample more for tiny sizes
    S = size * s
    f = S / 128.0  # design grid is 128 units

    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(28 * f), fill=255)
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    img.paste(gradient(S), (0, 0), mask)

    d = ImageDraw.Draw(img)
    # Soft glass highlight on the top half.
    hl = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(hl).rounded_rectangle([0, 0, S - 1, int(S * 0.5)], radius=int(28 * f), fill=(255, 255, 255, 28))
    img.alpha_composite(Image.composite(hl, Image.new("RGBA", (S, S)), mask))

    # Pillars (thicker at small sizes so they survive downscaling).
    w = (20 if size <= 16 else 18) * f
    left_x, right_x = 30 * f, 98 * f - w
    top, bottom = 30 * f, 98 * f
    r = w / 2
    d.rounded_rectangle([left_x, top, left_x + w, bottom], radius=r, fill=FG)
    d.rounded_rectangle([right_x, top, right_x + w, bottom], radius=r, fill=FG)

    # Arch: a thick quadratic curve from pillar to pillar, rising in the middle.
    thick = (17 if size <= 16 else 14) * f
    p0, p1, p2 = (left_x + w * 0.5, 74 * f), (64 * f, 36 * f), (right_x + w * 0.5, 74 * f)
    steps = 400
    for i in range(steps + 1):
        x, y = quad(p0, p1, p2, i / steps)
        d.ellipse([x - thick / 2, y - thick / 2, x + thick / 2, y + thick / 2], fill=FG)

    return img.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    icons = {}
    for size in SIZES:
        icons[size] = draw(size)
        icons[size].save(os.path.join(OUT, "icon%d.png" % size))
        print("wrote icon%d.png" % size)
    # Preview: each size at real size, then 4x (128 at 1x), on light and dark.
    sheet = Image.new("RGBA", (900, 420), (255, 255, 255, 255))
    ImageDraw.Draw(sheet).rectangle([0, 210, 900, 420], fill=(32, 33, 36, 255))
    for y0 in (20, 230):
        x = 20
        for size in SIZES:
            sheet.alpha_composite(icons[size], (x, y0))
            x += size + 12
        for size in SIZES:
            big = icons[size].resize((min(size * 4, 128),) * 2, Image.NEAREST) if size < 128 else icons[size]
            sheet.alpha_composite(big, (x, y0 + 40))
            x += big.size[0] + 24
    sheet.save(os.path.join(HERE, "preview.png"))
    print("wrote tools/icon/preview.png")


if __name__ == "__main__":
    main()
