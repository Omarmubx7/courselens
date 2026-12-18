"""Chrome Web Store icon: 128x128 PNG with the artwork at 96x96 and 16px transparent padding,
as the store's image guidelines ask. Run: python tools/icon/make_store_icon.py"""
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
src = Image.open(os.path.join(ROOT, "extension", "icons", "icon128.png")).convert("RGBA").resize((96, 96), Image.LANCZOS)
out = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
out.paste(src, (16, 16), src)
os.makedirs(os.path.join(ROOT, "docs", "store"), exist_ok=True)
out.save(os.path.join(ROOT, "docs", "store", "store-icon-128.png"))
print("wrote docs/store/store-icon-128.png")
