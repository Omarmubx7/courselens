# Rough first cut of the CourseLens Arabic reel (no voiceover yet).
# Cuts the Firefox screen recording into 9:16 clips, adds Arabic captions and background music.
# Run: python promo/courselens/build/reel-draft.py   (needs ffmpeg, Pillow, arabic-reshaper, python-bidi)
import os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont
import arabic_reshaper
from bidi.algorithm import get_display

SRC = "C:/Users/omara/Videos/Recording 2026-12-20 015117.mp4"
MUSIC = "C:/Users/omara/projectx/htu-bridge/promo/courselens/audio/music-bed.mp3"
OUT = "C:/Users/omara/projectx/htu-bridge/promo/courselens/out/reel-draft-v1.mp4"
TMP = "C:/Users/omara/AppData/Local/Temp/claude/s/895961591022/scratchpad/reel"
W, H = 1080, 1920
FONT = "C:/Windows/Fonts/arialbd.ttf"
CENTER = "crop=606:1078:656:0"   # 9:16 slice of the 1918x1078 source, middle
PANEL = "crop=606:1078:1312:0"   # 9:16 slice on the right, where the CourseLens panel sits

def ar(text):
    # Pillow with raqm shapes and orders Arabic itself; reshaping first breaks it.
    return text

def caption_png(path, text):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, 58)
    t = ar(text)
    l, tp, r, b = d.textbbox((0, 0), t, font=font)
    tw, th = r - l, b - tp
    x = (W - tw) // 2
    y = 1180
    d.rounded_rectangle([x - 36, y - 24, x + tw + 36, y + th + 24], radius=28, fill=(0, 0, 0, 175))
    d.text((x, y), t, font=font, fill=(255, 255, 255, 255))
    img.save(path)

def endcard_png(path):
    img = Image.new("RGB", (W, H), (242, 243, 245))
    d = ImageDraw.Draw(img)
    big = ImageFont.truetype(FONT, 72)
    small = ImageFont.truetype(FONT, 52)
    for text, font, y, color in [
        (ar("أداة تساعدك تفهم، مو بديل عن مذاكرتك"), big, 800, (17, 17, 17)),
        (ar("الرابط بالبايو"), small, 960, (200, 30, 45)),
    ]:
        l, tp, r, b = d.textbbox((0, 0), text, font=font)
        d.text(((W - (r - l)) // 2, y), text, font=font, fill=color)
    img.save(path)

def run(args):
    subprocess.run(["ffmpeg", "-y", "-v", "error", *args], check=True)

def main():
    os.makedirs(TMP, exist_ok=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)

    # (name, source start, seconds, crop, caption)
    shots = [
        ("s1", 28, 8, CENTER, "١. ركّب الإضافة من المتصفح"),
        ("s2", 44, 6, CENTER, "٢. اختار لغتك والذكاء الاصطناعي"),
        ("s3", 97, 5, CENTER, "٣. شغّل سكربت الإعداد مرة وحدة بس"),
        ("s4", 122, 6, PANEL, "٤. افتح الكورس، والبانل بيطلع لحاله"),
        ("s5", 128, 12, PANEL, "٥. انسخ البرومبت وحطه بالذكاء الاصطناعي"),
        ("s6", 178, 10, CENTER, "٦. الصقه وابدأ تذاكر"),
    ]
    parts = []
    for name, start, dur, crop, cap in shots:
        cap_file = f"{TMP}/{name}-cap.png"
        caption_png(cap_file, cap)
        out = f"{TMP}/{name}.mp4"
        run([
            "-ss", str(start), "-t", str(dur), "-i", SRC,
            "-loop", "1", "-t", str(dur), "-i", cap_file,
            "-filter_complex",
            f"[0:v]{crop},scale={W}:{H},setsar=1,fps=30,format=yuv420p[b];[b][1:v]overlay=0:0:shortest=1[v]",
            "-map", "[v]", "-an", "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", out,
        ])
        parts.append(out)

    # end card, 4 seconds
    end_png = f"{TMP}/endcard.png"
    endcard_png(end_png)
    end_mp4 = f"{TMP}/endcard.mp4"
    run(["-loop", "1", "-t", "4", "-i", end_png,
         "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", end_mp4])
    parts.append(end_mp4)

    # join the parts
    lst = f"{TMP}/list.txt"
    with open(lst, "w", encoding="utf-8") as f:
        for p in parts:
            f.write(f"file '{p}'\n")
    joined = f"{TMP}/joined.mp4"
    run(["-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", joined])

    total = sum(s[2] for s in shots) + 4
    # background music from our library, low volume, fades out at the end
    run([
        "-i", joined,
        "-stream_loop", "-1", "-i", MUSIC,
        "-filter_complex",
        f"[1:a]atrim=0:{total},afade=t=out:st={total-2}:d=2,volume=0.30[a]",
        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
        "-t", str(total), "-movflags", "+faststart", OUT,
    ])
    print("OK", OUT, total, "seconds")

if __name__ == "__main__":
    sys.exit(main())
