"""Generate CourseLens icons (16/32/48/128), the site apple-touch icon and a preview sheet.

The mark is an open eye: white of the eye, red iris, dark pupil and one highlight,
on the red gradient used across the UI. It matches extension/icons/logo.svg.
Run: python tools/icon/make_icon.py
"""
import os
from PIL import Image, ImageDraw

SIZES = [16, 32, 48, 128]
TOP_LEFT = (229, 50, 63)       # #e5323f
BOTTOM_RIGHT = (163, 19, 42)   # #a3132a
IRIS = (163, 19, 42, 255)
PUPIL = (43, 5, 11, 255)
WHITE = (255, 255, 255, 255)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "extension", "icons")
SITE = os.path.join(HERE, "..", "..", "site", "public", "img")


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


def almond(f, steps=200):
    """The eye outline on the 128-unit design grid, scaled by f."""
    left, right = (12 * f, 64 * f), (116 * f, 64 * f)
    top, bottom = (64 * f, 6 * f), (64 * f, 122 * f)
    up = [quad(left, top, right, i / steps) for i in range(steps + 1)]
    down = [quad(right, bottom, left, i / steps) for i in range(steps + 1)]
    return up + down


def draw(size):
    s = 8 if size >= 48 else 16  # supersample more for tiny sizes
    S = size * s
    f = S / 128.0

    tile = Image.new("L", (S, S), 0)
    ImageDraw.Draw(tile).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(30 * f), fill=255)
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    img.paste(gradient(S), (0, 0), tile)

    shape = almond(f)
    d = ImageDraw.Draw(img)
    d.polygon(shape, fill=WHITE)

    # Iris and pupil, clipped to the eye outline.
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    c = 64 * f
    iris_r = (29 if size <= 16 else 27) * f
    pupil_r = (13 if size <= 16 else 12) * f
    ld.ellipse([c - iris_r, c - iris_r, c + iris_r, c + iris_r], fill=IRIS)
    ld.ellipse([c - pupil_r, c - pupil_r, c + pupil_r, c + pupil_r], fill=PUPIL)
    clip = Image.new("L", (S, S), 0)
    ImageDraw.Draw(clip).polygon(shape, fill=255)
    img.paste(layer, (0, 0), Image.composite(layer.split()[3], Image.new("L", (S, S), 0), clip))

    # The highlight keeps the eye alive; skip it at 16 px where it only adds noise.
    if size > 16:
        hx, hy, hr = 73 * f, 55 * f, 5.5 * f
        d.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=WHITE)

    return img.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    icons = {}
    for size in SIZES:
        icons[size] = draw(size)
        icons[size].save(os.path.join(OUT, "icon%d.png" % size))
        print("wrote icon%d.png" % size)
    if os.path.isdir(SITE):
        draw(180).save(os.path.join(SITE, "icon-180.png"))
        print("wrote site icon-180.png")
    # Preview: each size at real size, then enlarged, on light and dark.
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
