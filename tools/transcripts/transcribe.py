import os, re, glob, subprocess, sys
import whisper

REFERER = "https://elearning.htu.edu.jo/"
os.makedirs("audio", exist_ok=True)
os.makedirs("transcripts", exist_ok=True)

items = []
for line in open("found_videos.txt", encoding="utf-8"):
    parts = [p.strip() for p in line.split("|")]
    if len(parts) == 3 and "vimeo.com/video" in parts[2]:
        items.append((parts[0], parts[2]))
print(len(items), "videos")

def vtt_to_text(path):
    out = []
    for l in open(path, encoding="utf-8", errors="ignore"):
        l = l.strip()
        if not l or l.startswith(("WEBVTT", "NOTE", "Kind:", "Language:")) or "-->" in l or l.isdigit():
            continue
        l = re.sub(r"<[^>]+>", "", l)
        if not out or out[-1] != l:
            out.append(l)
    return " ".join(out)

YTDLP = [sys.executable, "-m", "yt_dlp"]

model = None
for i, (name, url) in enumerate(items, 1):
    slug = re.sub(r"[^\w]+", "_", name).strip("_")
    base = f"{i:02d}_{slug}"
    final = f"transcripts/{base}.txt"
    if os.path.exists(final):
        continue

    # 1. try existing captions
    subprocess.run(YTDLP + ["--referer", REFERER, "--skip-download", "--write-subs",
                            "--write-auto-subs", "--sub-langs", "all", "--sub-format", "vtt",
                            "-o", f"audio/{base}", url])
    vtts = glob.glob(f"audio/{base}*.vtt")
    if vtts:
        open(final, "w", encoding="utf-8").write(f"{name}\n{url}\n\n{vtt_to_text(vtts[0])}")
        print("captions ->", base)
        continue

    # 2. fall back to Whisper
    mp3 = f"audio/{base}.mp3"
    subprocess.run(YTDLP + ["--referer", REFERER, "-x", "--audio-format", "mp3",
                            "-o", f"audio/{base}.%(ext)s", url])
    if not os.path.exists(mp3):
        print("FAILED download:", name)
        continue
    if model is None:
        model = whisper.load_model("small")  # "medium" is more accurate but slower
    text = model.transcribe(mp3)["text"]
    open(final, "w", encoding="utf-8").write(f"{name}\n{url}\n\n{text}")
    print("whisper ->", base)

# combine everything into one file
with open("all_transcripts.txt", "w", encoding="utf-8") as f:
    for p in sorted(glob.glob("transcripts/*.txt")):
        with open(p, encoding="utf-8") as src:
            f.write(src.read() + "\n\n" + "=" * 60 + "\n\n")
print("done: all_transcripts.txt")