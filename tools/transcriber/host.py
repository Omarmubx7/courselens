#!/usr/bin/env python3
"""Native messaging host: turns a Vimeo lecture link into transcript text.

Chrome starts this process once per course crawl. Messages are length-prefixed
JSON on stdin/stdout (native messaging protocol), so stdout carries protocol
bytes only - everything else is redirected to stderr.

Local only, free: reuses yt-dlp (captions / audio) and Whisper (speech to text).
No cookies, no account, no network service beyond Vimeo itself.
"""
import base64
import gc
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(HERE, "cache")
REFERER = "https://elearning.htu.edu.jo/"  # default; a request may carry its own university's address
# The ffmpeg the installer put next to us, used when the computer has none.
os.environ["PATH"] = os.environ.get("PATH", "") + os.pathsep + os.path.join(HERE, "bin")
MAX_PAYLOAD = 900_000  # Chrome accepts 1 MB per host -> browser message
# Raise when the extension needs a new helper command (file upload, OCR...).
# Helpers before 0.9.33 send no version at all; the extension then asks the
# student to run the setup again. Keep in step with REQUIRED in setup/helper.js
# and HELPER_REQUIRED in background/sw.js.
HELPER_VERSION = 11

# The student is using this computer while we work: take a share of the cores,
# never all of them (two thirds stay free for Whisper, more for pictures).
CPUS = os.cpu_count() or 4


def ram_gb():
    """Installed memory, or 0 when it cannot be read."""
    try:
        if os.name == "nt":
            import ctypes

            kb = ctypes.c_ulonglong(0)
            ctypes.windll.kernel32.GetPhysicallyInstalledSystemMemory(ctypes.byref(kb))
            return kb.value / 1048576
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 1024 ** 3
    except Exception:
        return 0


# Matches TWO_LANES_GB in background/sw.js.
BOTH_MODELS_GB = 11


def pick_model(cpus, ram):
    """Small computers get the small-footprint model, so it runs everywhere."""
    return "base" if cpus <= 4 or 0 < ram < 6 else "small"


# Counting threads says little about an old processor, so real pieces are timed
# too. Two slow ones in a row (one can just be a busy moment) move this computer
# to the light model for good; running the setup of a newer helper asks again.
SPEED_FILE = os.path.join(HERE, "speed.json")
SLOW_BELOW = 1.5  # seconds of audio per second of work
SLOW_LIMIT = 2
JUDGE_SECONDS = 60  # shorter pieces are too noisy to judge


def read_speed():
    try:
        with open(SPEED_FILE, encoding="utf-8") as fh:
            saved = json.load(fh)
        return saved if saved.get("version") == HELPER_VERSION else {}
    except (OSError, ValueError, AttributeError):
        return {}


def write_speed(slow, model=None):
    try:
        with open(SPEED_FILE, "w", encoding="utf-8") as fh:
            json.dump({"version": HELPER_VERSION, "slow": slow, "model": model}, fh)
    except OSError:
        pass


FORCED_MODEL = os.environ.get("HTU_WHISPER_MODEL")
MODEL = FORCED_MODEL or read_speed().get("model") or pick_model(CPUS, ram_gb())


def judge_speed(audio_seconds, work_seconds):
    global MODEL, _model
    if FORCED_MODEL or MODEL != "small" or audio_seconds < JUDGE_SECONDS:
        return
    saved = read_speed()
    if audio_seconds / max(work_seconds, 0.001) >= SLOW_BELOW:
        if saved.get("slow"):
            write_speed(0)
        return
    slow = saved.get("slow", 0) + 1
    if slow < SLOW_LIMIT:
        write_speed(slow)
        return
    log("this computer is slow with the small model; using base from now on")
    previous, MODEL, _model = _model, "base", None
    try:
        get_model()
    except Exception as exc:  # could not fetch it: keep the one that works
        log("base model unavailable:", exc)
        MODEL, _model = "small", previous
        return
    write_speed(slow, "base")
WHISPER_THREADS = max(2, CPUS // 3)
OCR_THREADS = max(1, CPUS // 6)
# Long recordings are done in pieces, each saved as it finishes, so a restart
# carries on instead of starting over.
CHUNK_SECONDS = 180
SAMPLE_RATE = 16000


def be_gentle():
    """Below-normal priority: typing and browsing always go first. ffmpeg and
    yt-dlp started from here inherit it."""
    try:
        if os.name == "nt":
            import ctypes

            kernel32 = ctypes.windll.kernel32
            kernel32.GetCurrentProcess.restype = ctypes.c_void_p
            kernel32.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
            kernel32.SetPriorityClass(kernel32.GetCurrentProcess(), 0x4000)
        else:
            os.nice(10)
    except Exception:
        pass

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
    try:
        PROTO.write(struct.pack("<I", len(data)) + data)
        PROTO.flush()
    except OSError:
        # The browser stopped listening (Stop, or it closed). Do not keep the
        # computer busy for nobody; finished pieces are already saved.
        os._exit(0)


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


# Lecture platforms the helper may open by address (public recordings only).
PAGE_OK = re.compile(r"^https://(?:[\w-]+\.)*(?:panopto\.(?:com|eu)|kaltura\.com|echo360\.(?:org|net)(?:\.\w+)?|zoom\.us)/[^\s\"'<>]*$", re.I)


def player_url(video):
    if video.get("yt"):
        return "https://www.youtube.com/watch?v=" + re.sub(r"[^A-Za-z0-9_-]", "", str(video["id"])[3:])
    if video.get("page") and PAGE_OK.match(str(video["page"])):
        return str(video["page"])
    if video.get("drive"):
        # Google Drive file shared by link; the id carries a "gd_" prefix.
        return "https://drive.google.com/file/d/" + re.sub(r"[^A-Za-z0-9_-]", "", str(video["id"])[3:]) + "/view"
    url = "https://player.vimeo.com/video/" + str(video["id"])
    if video.get("hash"):
        url += "?h=" + video["hash"]
    return url


_referer = REFERER


def set_referer(value):
    # Only a plain https address: it goes to yt-dlp as the Referer header.
    global _referer
    v = str(value or "")
    _referer = v if re.fullmatch(r"https://[A-Za-z0-9.-]+/", v) else REFERER


_ytdlp_log = ""  # what the last yt-dlp run printed, to say why it failed


def ytdlp(*args):
    global _ytdlp_log
    done = subprocess.run(
        [sys.executable, "-m", "yt_dlp", "--referer", _referer, "--no-playlist", *args],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        check=False,
    )
    _ytdlp_log = (done.stderr or b"").decode("utf-8", "replace")
    sys.stderr.write(_ytdlp_log)
    return done


def download_error(log_text):
    """The extension turns this line into a message the student can act on."""
    errors = [line.strip() for line in log_text.splitlines() if line.startswith("ERROR:")]
    return "could not download audio" + (": " + errors[-1][:300] if errors else "")


def caption_order(names):
    """The video's own language first: YouTube marks it "-orig", while a shorter
    or earlier name can be a machine translation."""
    return sorted(names, key=lambda n: ("-orig." not in n, len(n), n))


def fetch_captions(url, workdir, langs="all"):
    base = os.path.join(workdir, "cap")
    ytdlp(
        "--skip-download",
        "--write-subs",
        "--write-auto-subs",
        "--sub-langs",
        langs,
        "--sub-format",
        "vtt",
        "-o",
        base,
        url,
    )
    for name in caption_order([n for n in os.listdir(workdir) if n.startswith("cap") and n.endswith(".vtt")]):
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


def engine():
    """faster-whisper where it installs (quicker, half the memory), otherwise
    the original Whisper, which the installer always puts there."""
    try:
        import faster_whisper  # noqa: F401

        return "faster-whisper"
    except Exception:
        return "openai-whisper"


def make_room(loading):
    """The speech and picture models together need about 4 GB, so a smaller
    computer keeps only the one it is about to use."""
    global _model, _reader
    if ram_gb() >= BOTH_MODELS_GB:
        return
    if loading == "speech":
        _reader = None
    else:
        _model = None
    gc.collect()


def get_model():
    """A function: audio samples + language (or None) -> (text, language)."""
    global _model
    if _model is None:
        make_room("speech")
        _model = load_faster() if engine() == "faster-whisper" else None
        _model = _model or load_openai()
    return _model


def load_faster():
    try:
        from faster_whisper import WhisperModel

        log("loading faster-whisper model", MODEL, "threads", WHISPER_THREADS)
        model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=WHISPER_THREADS)
    except Exception as exc:  # model download blocked, unsupported processor...
        log("faster-whisper unavailable:", exc)
        return None

    def run(audio, language):
        segments, info = model.transcribe(audio, language=language, beam_size=1, vad_filter=True,
                                          condition_on_previous_text=False)
        text = " ".join(s.text.strip() for s in segments)
        # A silent piece says nothing about the language; let the next one decide.
        return text, info.language if text else None

    return run


def load_openai():
    import torch
    import whisper

    torch.set_num_threads(WHISPER_THREADS)
    log("loading whisper model", MODEL, "threads", WHISPER_THREADS)
    model = whisper.load_model(MODEL)

    def run(audio, language):
        result = model.transcribe(audio, fp16=False, language=language, condition_on_previous_text=False)
        return (result.get("text") or "").strip(), result.get("language")

    return run


def load_audio(path):
    """16 kHz mono samples. faster-whisper reads files itself, without loading
    PyTorch."""
    if engine() == "faster-whisper":
        try:
            from faster_whisper import decode_audio

            return decode_audio(path, sampling_rate=SAMPLE_RATE)
        except Exception as exc:  # a mismatched audio library: ffmpeg reads it too
            log("decode failed, using ffmpeg:", exc)
    import whisper

    return whisper.load_audio(path)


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


def stage(msg_id, name, percent=None):
    out = {"type": "stage", "id": msg_id, "stage": name}
    if percent is not None:
        out["percent"] = percent
    send(out)


# --- One heavy job at a time, on the whole computer ---------------------------
# Two browsers (or two courses) each start their own helper; without this they
# would run two Whisper jobs at once and freeze the machine.
@contextmanager
def one_at_a_time(kind, msg_id):
    fh = open(os.path.join(HERE, kind + ".lock"), "a+b")
    try:
        while True:
            try:
                fh.seek(0)
                if os.name == "nt":
                    import msvcrt

                    msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl

                    fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except OSError:
                stage(msg_id, "waiting", 0)
                time.sleep(5)
        yield
    finally:
        fh.close()  # closing the file releases the lock


# --- Saved progress of an unfinished job --------------------------------------
def read_part(item_id):
    return read_cache(str(item_id) + "_part") or {}


def write_part(item_id, record):
    write_cache(str(item_id) + "_part", record)


def drop_part(item_id):
    try:
        os.remove(cache_path(str(item_id) + "_part"))
    except OSError:
        pass


def split_points(audio):
    """(start, end) sample ranges of about CHUNK_SECONDS, cut at the quietest
    moment near each boundary so words are not split."""
    size, look, frame = CHUNK_SECONDS * SAMPLE_RATE, 15 * SAMPLE_RATE, SAMPLE_RATE // 5
    start, total = 0, len(audio)
    while start < total:
        end = start + size
        if end + look >= total:
            yield start, total
            return
        window = audio[end - look:end]
        loud = [float(abs(window[i:i + frame]).mean()) for i in range(0, len(window) - frame + 1, frame)]
        end = end - look + loud.index(min(loud)) * frame + frame // 2
        yield start, end
        start = end


def whisper_text(path, item_id, msg_id):
    """Transcribes piece by piece; resumes after the last finished piece."""
    audio = load_audio(path)
    part = read_part(item_id)
    if part.get("samples") != len(audio):
        part = {"samples": len(audio), "done": 0, "texts": [], "language": None}
    for start, end in split_points(audio):
        if end <= part["done"]:
            continue
        stage(msg_id, "transcribe", int(100 * start / max(len(audio), 1)))
        with one_at_a_time("whisper", msg_id):
            run = get_model()  # loading (and the first download) is not timed
            began = time.time()
            text, language = run(audio[start:end], part["language"])
            took = time.time() - began
        if text:  # silence is skipped quickly and says nothing about speed
            judge_speed((end - start) / SAMPLE_RATE, took)
        part["language"] = part["language"] or language
        part["texts"].append(text.strip())
        part["done"] = end
        write_part(item_id, part)
    drop_part(item_id)
    return " ".join(t for t in part["texts"] if t).strip()


# --- Files the extension streams in (video/audio uploaded to eLearning) -------
# The extension downloads them with the student's own browser session and sends
# the bytes here in base64 pieces; this host never sees a cookie or a URL.
MAX_UPLOAD = 2 * 1024 * 1024 * 1024
_uploads = {}  # file id -> {"dir", "path", "fh", "size", "done"}


def _safe_id(value):
    return re.sub(r"[^0-9a-z_]+", "_", str(value or "").lower())[:64]


def _drop_upload(file_id):
    up = _uploads.pop(file_id, None)
    if not up:
        return
    try:
        if up.get("fh"):
            up["fh"].close()
    except OSError:
        pass
    try:
        up["dir"].cleanup()
    except OSError:
        pass


def file_begin(msg):
    f = msg.get("file") or {}
    file_id = _safe_id(f.get("id"))
    if not file_id:
        return {"id": msg.get("id"), "ok": False, "error": "file id missing"}
    _drop_upload(file_id)
    ext = os.path.splitext(str(f.get("name") or ""))[1].lower()
    if not re.fullmatch(r"\.[a-z0-9]{1,5}", ext):
        ext = ".bin"
    tmp = tempfile.TemporaryDirectory(prefix="htu-")
    path = os.path.join(tmp.name, "upload" + ext)
    _uploads[file_id] = {"dir": tmp, "path": path, "fh": open(path, "wb"), "size": 0, "done": False}
    return {"id": msg.get("id"), "ok": True}


def file_chunk(msg):
    up = _uploads.get(_safe_id((msg.get("file") or {}).get("id")))
    if not up or up["done"]:
        return {"id": msg.get("id"), "ok": False, "error": "upload not started"}
    data = base64.b64decode(msg.get("data") or "")
    up["size"] += len(data)
    if up["size"] > MAX_UPLOAD:
        _drop_upload(_safe_id((msg.get("file") or {}).get("id")))
        return {"id": msg.get("id"), "ok": False, "error": "file larger than 2 GB"}
    up["fh"].write(data)
    return {"id": msg.get("id"), "ok": True}


def file_end(msg):
    up = _uploads.get(_safe_id((msg.get("file") or {}).get("id")))
    if not up:
        return {"id": msg.get("id"), "ok": False, "error": "upload not started"}
    up["fh"].close()
    up["fh"] = None
    up["done"] = True
    return {"id": msg.get("id"), "ok": True, "size": up["size"]}


def transcribe_upload(msg, video_id):
    up = _uploads.get(_safe_id(video_id))
    if not up or not up["done"]:
        return {"id": msg.get("id"), "ok": False, "error": "need_upload"}
    try:
        # Whisper reads any video or audio container through ffmpeg.
        text = whisper_text(up["path"], video_id, msg.get("id"))
    finally:
        _drop_upload(_safe_id(video_id))
    if not text:
        return {"id": msg.get("id"), "ok": False, "error": "empty transcript (no speech found)"}
    source = "whisper:" + MODEL
    write_cache(video_id, {"text": text, "source": source, "model": MODEL, "video": video_id})
    return {"id": msg.get("id"), "ok": True, "text": text, "source": source, "model": MODEL}


# --- Pictures and scanned PDFs (OCR) ----------------------------------------
# EasyOCR (Arabic + English models, run on this computer) and PyMuPDF (draws
# PDF pages as pictures). Both are optional: without them the extension is
# told, and the course file keeps saying the picture was not read.
OCR_LANGS = ["ar", "en"]
OCR_MAX_PAGES = 40
_reader = None


def ocr_ready():
    try:
        import easyocr  # noqa: F401
        import fitz  # noqa: F401
        return True
    except Exception:
        return False


def get_reader():
    global _reader
    if _reader is None:
        make_room("pictures")
        import easyocr

        import torch

        torch.set_num_threads(OCR_THREADS)
        log("loading OCR models", OCR_LANGS, "threads", OCR_THREADS)
        _reader = easyocr.Reader(OCR_LANGS, gpu=False, verbose=False)
    return _reader


ARABIC_RE = re.compile(r"[؀-ۿ]")


def _ocr_array(img):
    # Word boxes -> lines (top to bottom) -> words in reading order (right to
    # left when the line is Arabic). EasyOCR's own paragraph mode can shuffle words.
    boxes = []
    for box, text, conf in get_reader().readtext(img, detail=1, paragraph=False):
        text = (text or "").strip()
        if not text or conf < 0.2:
            continue
        ys = [pt[1] for pt in box]
        xs = [pt[0] for pt in box]
        boxes.append({"t": text, "top": min(ys), "bottom": max(ys), "x": min(xs)})
    boxes.sort(key=lambda b: b["top"])
    lines = []
    for b in boxes:
        last = lines[-1] if lines else None
        mid = (b["top"] + b["bottom"]) / 2
        if last and last["top"] <= mid <= last["bottom"]:
            last["words"].append(b)
            last["bottom"] = max(last["bottom"], b["bottom"])
        else:
            lines.append({"top": b["top"], "bottom": b["bottom"], "words": [b]})
    out = []
    for line in lines:
        rtl = sum(bool(ARABIC_RE.search(w["t"])) for w in line["words"]) * 2 > len(line["words"])
        words = sorted(line["words"], key=lambda w: w["x"], reverse=rtl)
        out.append(" ".join(w["t"] for w in words))
    return "\n".join(out)


def ocr_image(path):
    import numpy as np
    from PIL import Image

    with Image.open(path) as im:
        im.seek(0)  # first frame of a GIF
        rgb = im.convert("RGB")
        # Small pictures read badly; large ones are slow. Aim for ~2000 px wide.
        w, h = rgb.size
        scale = 2000 / max(w, 1)
        if scale > 1.5 or scale < 0.5:
            rgb = rgb.resize((max(1, int(w * scale)), max(1, int(h * scale))))
        return _ocr_array(np.array(rgb))


PRES_RE = re.compile(r"[\uFB50-\uFDFF\uFE70-\uFEFF]")
PUA_REPL_RE = re.compile(r"[\uE000-\uF8FF\uFFFD]")
GLUED_RE = re.compile(r"[\uFB50-\uFDFF\uFE70-\uFEFF][A-Za-z0-9%&*+^~`|\\@]|[A-Za-z0-9%&*+^~`|\\@][\uFB50-\uFDFF\uFE70-\uFEFF]")


def is_garbled_text(text):
    """True when a PDF's broken ToUnicode map turns Arabic/text into junk glyphs."""
    t = re.sub(r"\s+", " ", text or "").strip()
    if len(t) < 40:
        return False
    nospace = re.sub(r"\s+", "", t)
    if len(PUA_REPL_RE.findall(nospace)) / max(1, len(nospace)) > 0.05:
        return True
    pres = len(PRES_RE.findall(t))
    ar_total = pres + len(ARABIC_RE.findall(t))
    if pres >= 10 and ar_total > 0:
        pres_ratio = pres / ar_total
        if pres_ratio > 0.35 and (len(GLUED_RE.findall(t)) >= 3 or pres_ratio > 0.5):
            return True
    return False


def ocr_pdf(path, pages, item_id, msg_id):
    import fitz
    import numpy as np

    out = []
    with fitz.open(path) as doc:
        wanted = [p for p in (pages or range(1, doc.page_count + 1)) if 1 <= p <= doc.page_count][:OCR_MAX_PAGES]
        done = read_part(item_id).get("pages") or {}
        for i, n in enumerate(wanted):
            if str(n) in done:
                if done[str(n)]:
                    out.append("Page " + str(n) + ":\n" + done[str(n)])
                continue
            stage(msg_id, "ocr", int(100 * i / len(wanted)))
            page = doc[n - 1]
            # A page with real text (a PDF the browser failed to read) needs no OCR;
            # broken Arabic font maps still need EasyOCR on the rendered image.
            text = page.get_text().strip()
            if len(text) < 80 or is_garbled_text(text):
                pix = page.get_pixmap(dpi=150)
                img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
                if pix.n == 4:
                    img = img[:, :, :3]
                with one_at_a_time("ocr", msg_id):
                    text = _ocr_array(img)
            if text:
                out.append("Page " + str(n) + ":\n" + text)
            done[str(n)] = text
            write_part(item_id, {"pages": done})
    drop_part(item_id)
    return "\n\n".join(out)


def ocr(msg):
    f = msg.get("file") or {}
    file_id = str(f.get("id") or "")
    if not file_id:
        return {"id": msg.get("id"), "ok": False, "error": "file id missing"}
    cached = read_cache(file_id)
    if cached and "text" in cached:
        _drop_upload(_safe_id(file_id))
        return {"id": msg.get("id"), "ok": True, "cached": True, "text": cached["text"], "source": cached.get("source", "ocr")}
    if not ocr_ready():
        return {"id": msg.get("id"), "ok": False, "error": "ocr_missing: the picture reader is not installed; run the helper setup again"}
    up = _uploads.get(_safe_id(file_id))
    if not up or not up["done"]:
        return {"id": msg.get("id"), "ok": False, "error": "need_upload"}
    try:
        stage(msg.get("id"), "ocr", 0)
        pages = [int(p) for p in (f.get("pages") or []) if str(p).isdigit()]
        if f.get("kind") == "pdf":
            text = ocr_pdf(up["path"], pages, file_id, msg.get("id"))
        else:
            with one_at_a_time("ocr", msg.get("id")):
                text = ocr_image(up["path"])
    finally:
        _drop_upload(_safe_id(file_id))
    source = "ocr:easyocr"
    # An empty result is cached too: a photo with no words should not be read again.
    write_cache(file_id, {"text": text, "source": source})
    return {"id": msg.get("id"), "ok": True, "text": text, "source": source}


def transcribe(msg):
    video = msg.get("video") or {}
    video_id = str(video.get("id") or "")
    if not video_id:
        return {"id": msg.get("id"), "ok": False, "error": "video id missing"}
    set_referer(video.get("referer"))

    cached = read_cache(video_id)
    # Vimeo auto-captions turn Arabic lectures into phonetic English gibberish;
    # never reuse cached vimeo-captions.
    if cached and cached.get("text") and cached.get("source") != "vimeo-captions":
        _drop_upload(_safe_id(video_id))
        return {"id": msg.get("id"), "ok": True, "id_hint": video_id, "cached": True,
                "text": cached["text"], "source": cached.get("source", "cache"),
                "model": cached.get("model", "")}

    if video.get("file"):
        return transcribe_upload(msg, video_id)

    url = player_url(video)
    is_vimeo = not (video.get("yt") or video.get("drive") or video.get("page"))
    with tempfile.TemporaryDirectory() as workdir:
        text, source = "", ""
        # Skip Vimeo captions entirely: most lectures are Arabic and Vimeo's
        # captions output phonetic English nonsense. Always transcribe with Whisper.
        if not is_vimeo:
            send({"type": "stage", "id": msg.get("id"), "stage": "captions"})
            try:
                # YouTube offers dozens of machine translations: ask for Arabic and English only.
                text = fetch_captions(url, workdir, "ar.*,en.*" if video.get("yt") else "all")
                source = "youtube-captions" if video.get("yt") else "captions"
            except Exception as exc:  # yt-dlp missing/broken: fall through to audio
                log("captions failed:", exc)
                text, source = "", ""

        if not text:
            send({"type": "stage", "id": msg.get("id"), "stage": "download"})
            audio = fetch_audio(url, workdir)
            if not audio:
                why = download_error(_ytdlp_log)
                if video.get("drive"):
                    why += " (Google Drive: the video must be shared as 'anyone with the link')"
                elif video.get("page"):
                    why += " (this lecture site needs a sign-in the helper does not have)"
                return {"id": msg.get("id"), "ok": False, "error": why}
            text = whisper_text(audio, video_id, msg.get("id"))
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
        if engine() != "faster-whisper":
            import whisper  # noqa: F401
        whisper_ok = True
    except Exception:
        whisper_ok = False
    return {"id": msg.get("id"), "ok": True, "ytdlp": ytdlp_ok, "whisper": whisper_ok, "model": MODEL, "engine": engine(), "ocr": ocr_ready(), "version": HELPER_VERSION}


def info(msg):
    """Cheap facts about this computer (ping also loads Whisper, which is slow)."""
    return {"id": msg.get("id"), "ok": True, "ramGb": round(ram_gb(), 1), "version": HELPER_VERSION}


def main():
    be_gentle()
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
            elif cmd == "info":
                send(info(msg))
            elif cmd == "transcript":
                send(transcribe(msg))
            elif cmd == "ocr":
                send(ocr(msg))
            elif cmd == "file_begin":
                send(file_begin(msg))
            elif cmd == "file_chunk":
                send(file_chunk(msg))
            elif cmd == "file_end":
                send(file_end(msg))
            elif cmd == "shutdown":
                break
            else:
                send({"id": msg.get("id"), "ok": False, "error": "unknown command " + str(cmd)})
        except Exception as exc:  # never kill the host on one bad video
            log("error:", exc)
            send({"id": msg.get("id"), "ok": False, "error": str(exc)})


if __name__ == "__main__":
    main()
