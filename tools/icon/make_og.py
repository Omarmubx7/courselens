"""Generate the social share image (1200x630) for the site: eye icon, name, one line.
Run: python tools/icon/make_og.py   (run make_icon.py first so the icon exists)
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
ICON = os.path.join(ROOT, "extension", "icons", "icon128.png")
OUT = os.path.join(ROOT, "site", "public", "img", "og.png")
FONT = r"C:\Windows\Fonts\segoeuib.ttf"
FONT_REG = r"C:\Windows\Fonts\segoeui.ttf"
PAPER, INK, RED, MUTED = (242, 243, 245), (18, 18, 22), (210, 35, 52), (107, 107, 117)

img = Image.new("RGB", (1200, 630), PAPER)
d = ImageDraw.Draw(img)
icon = Image.open(ICON).convert("RGBA").resize((200, 200), Image.LANCZOS)
img.paste(icon, (90, 110), icon)
d.text((90, 340), "CourseLens", font=ImageFont.truetype(FONT, 150), fill=INK)
d.text((96, 520), "Your course, ready for your AI.", font=ImageFont.truetype(FONT, 46), fill=RED)
d.text((96, 580), "Free browser extension  ·  Claude, ChatGPT, Gemini", font=ImageFont.truetype(FONT_REG, 28), fill=MUTED)
img.save(OUT)
print("wrote", os.path.normpath(OUT))
