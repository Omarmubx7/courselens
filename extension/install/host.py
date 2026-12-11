#!/usr/bin/env python3
"""Native messaging host: turns a Vimeo lecture link into transcript text.

Chrome starts this process once per course crawl. Messages are length-prefixed
JSON on stdin/stdout (native messaging protocol), so stdout carries protocol
bytes only - everything else is redirected to stderr.

Local only, free: reuses yt-dlp (captions / audio) and Whisper (speech to text).
No cookies, no account, no network service beyond Vimeo itself.
"""
import json
import os
import re
import struct
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(HERE, "cache")
REFERER = "https://elearning.htu.edu.jo/"
MODEL = os.environ.get("HTU_WHISPER_MODEL", "small")
# The ffmpeg the installer put next to us, used when the computer has none.
os.environ["PATH"] = os.environ.get("PATH", "") + os.pathsep + os.path.join(HERE, "bin")
MAX_PAYLOAD = 900_000  # Chrome accepts 1 MB per host -> browser message

PROTO = sys.stdout.buffer
try:
    # Windows consoles default to a legacy code page; Arabic or other scripts in
    # log lines must never raise (that would kill the host mid-pass).
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass
sys.stdout = sys.stderr  # yt-dlp/whisper prints must never corrupt the protocol

_model = None


def read_message():
    head = sys.stdin.buffer.read(4)
    if len(head) < 4:
        return None
    (size,) = struct.unpack("<I", head)
    body = sys.stdin.buffer.read(size)
    if len(body) < size:
        return None
    return json.loads(body.decode("utf-8"))


def send(msg):
    data = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    if len(data) > MAX_PAYLOAD:
        msg = dict(msg)
        msg["text"] = msg.get("text", "")[: MAX_PAYLOAD // 4]
        msg["truncated"] = True
        data = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    PROTO.write(struct.pack("<I", len(data)) + data)
    PROTO.flush()


def log(*args):
    print("[htu-transcriber]", *args, file=sys.stderr, flush=True)


def vtt_to_text(path):
    out = []
    with open(path, encoding="utf-8", errors="ignore") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith(("WEBVTT", "NOTE", "Kind:", "Language:")):
                continue
            if "-->" in line or line.isdigit():
                continue
            line = re.sub(r"<[^>]+>", "", line)
            if line and (not out or out[-1] != line):
                out.append(line)
    return " ".join(out)


def player_url(video):
    url = "https://player.vimeo.com/video/" + str(video["id"])
    if video.get("hash"):
        url += "?h=" + video["hash"]
    return url


def ytdlp(*args):
    return subprocess.run(
        [sys.executable, "-m", "yt_dlp", "--referer", REFERER, "--no-playlist", *args],
        stdout=subprocess.DEVNULL,
        stderr=sys.stderr,
        check=False,
    )


def fetch_captions(url, workdir):
    base = os.path.join(workdir, "cap")
    ytdlp(
        "--skip-download",
        "--write-subs",
        "--write-auto-subs",
        "--sub-langs",
        "all",
        "--sub-format",
        "vtt",
        "-o",
        base,
        url,
    )
    for name in os.listdir(workdir):
        if name.startswith("cap") and name.endswith(".vtt"):
            text = vtt_to_text(os.path.join(workdir, name))
            if text:
                return text
    return ""


def fetch_audio(url, workdir):
    base = os.path.join(workdir, "audio")
    ytdlp("-x", "--audio-format", "mp3", "-o", base + ".%(ext)s", url)
    for name in os.listdir(workdir):
        if name.startswith("audio."):
            return os.path.join(workdir, name)
    return ""


def get_model():
    global _model
    if _model is None:
        import whisper

        log("loading whisper model", MODEL)
        _model = whisper.load_model(MODEL)
    return _model


def cache_path(video_id):
    safe = re.sub(r"[^0-9a-z]+", "_", str(video_id))
    return os.path.join(CACHE_DIR, safe + ".json")


def read_cache(video_id):
    try:
        with open(cache_path(video_id), encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None


def write_cache(video_id, record):
    os.makedirs(CACHE_DIR, exist_ok=True)
    tmp = cache_path(video_id) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(record, fh, ensure_ascii=False)
    os.replace(tmp, cache_path(video_id))


def transcribe(msg):
    video = msg.get("video") or {}
    video_id = str(video.get("id") or "")
    if not video_id:
        return {"id": msg.get("id"), "ok": False, "error": "video id missing"}

    cached = read_cache(video_id)
    if cached and cached.get("text"):
        return {"id": msg.get("id"), "ok": True, "id_hint": video_id, "cached": True,
                "text": cached["text"], "source": cached.get("source", "cache"),
                "model": cached.get("model", "")}

    url = player_url(video)
    send({"type": "stage", "id": msg.get("id"), "stage": "captions"})
    with tempfile.TemporaryDirectory() as workdir:
        try:
            text = fetch_captions(url, workdir)
            source = "vimeo-captions"
        except Exception as exc:  # yt-dlp missing/broken: fall through to audio
            log("captions failed:", exc)
            text, source = "", ""

        if not text:
            send({"type": "stage", "id": msg.get("id"), "stage": "download"})
            audio = fetch_audio(url, workdir)
            if not audio:
                return {"id": msg.get("id"), "ok": False, "error": "could not download audio"}
            send({"type": "stage", "id": msg.get("id"), "stage": "transcribe"})
            result = get_model().transcribe(audio, fp16=False)
            text = (result.get("text") or "").strip()
            source = "whisper:" + MODEL

    if not text:
        return {"id": msg.get("id"), "ok": False, "error": "empty transcript"}

    write_cache(video_id, {"text": text, "source": source, "model": MODEL, "video": video_id})
    return {"id": msg.get("id"), "ok": True, "text": text, "source": source, "model": MODEL}


def ping(msg):
    try:
        import yt_dlp  # noqa: F401
        ytdlp_ok = True
    except Exception:
        ytdlp_ok = False
    try:
        import whisper  # noqa: F401
        whisper_ok = True
    except Exception:
        whisper_ok = False
    return {"id": msg.get("id"), "ok": True, "ytdlp": ytdlp_ok, "whisper": whisper_ok, "model": MODEL}


def main():
    while True:
        try:
            msg = read_message()
        except Exception as exc:
            log("bad message:", exc)
            break
        if msg is None:
            break
        cmd = msg.get("cmd")
        try:
            if cmd == "ping":
                send(ping(msg))
            elif cmd == "transcript":
                send(transcribe(msg))
            elif cmd == "shutdown":
                break
            else:
                send({"id": msg.get("id"), "ok": False, "error": "unknown command " + str(cmd)})
        except Exception as exc:  # never kill the host on one bad video
            log("error:", exc)
            send({"id": msg.get("id"), "ok": False, "error": str(exc)})


if __name__ == "__main__":
    main()
