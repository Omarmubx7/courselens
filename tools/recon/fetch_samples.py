"""Fetch sanitized sample pages from HTU eLearning for tests.

Reads the session cookie from secrets/moodle_session.txt (gitignored) or the
MOODLE_SESSION env var. The cookie is never printed. Raw pages go to
private/recon/ (gitignored); sanitized copies go to samples/.

Usage: python tools/recon/fetch_samples.py [--course 8356] [--delay 1.5]
"""
import argparse
import json
import os
import re
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
BASE = "https://elearning.htu.edu.jo"
RAWDIR = ROOT / "private" / "recon"
SAMPLE = ROOT / "samples"
COOKIE_FILE = ROOT / "secrets" / "moodle_session.txt"

# Order: which activity module to sample first per page type.
TYPE_FOR_MODULE = {
    "page": "lecture",
    "url": "video",
    "assign": "assignment",
    "h5pactivity": "video_h5p",
    "quiz": "quiz",
    "resource": "resource",
    "book": "lecture_book",
    "forum": "forum",
}

SENSITIVE = [
    (re.compile(r'"sesskey":"[^"]*"'), '"sesskey":"REDACTED"'),
    (re.compile(r"sesskey=[A-Za-z0-9]+"), "sesskey=REDACTED"),
    (re.compile(r"MoodleSession[^;\"\s]*"), "MoodleSession=REDACTED"),
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "student@example.edu"),
    (re.compile(r"/user/(?:view|profile)\.php\?id=\d+"), "/user/view.php?id=0"),
    (re.compile(r'data-userid="\d+"'), 'data-userid="0"'),
    (re.compile(r"\b2\d{7}\b"), "STUDENTID"),  # HTU student numbers
]


def private_names():
    """Names to scrub, kept out of the repo: HTU_SCRUB_NAMES="Full Name;Surname"
    or one per line in private/scrub_names.txt (git-ignored)."""
    raw = os.environ.get("HTU_SCRUB_NAMES", "")
    f = ROOT / "private" / "scrub_names.txt"
    if not raw and f.exists():
        raw = f.read_text(encoding="utf-8")
    names = [n.strip() for n in re.split(r"[;\n]", raw) if n.strip()]
    if not names:
        return None
    return re.compile("(?i)" + "|".join(r"\s+".join(map(re.escape, n.split())) for n in names))


NAME_RE = private_names()


def read_cookie():
    value = os.environ.get("MOODLE_SESSION")
    if value:
        return value.strip()
    if COOKIE_FILE.exists():
        return COOKIE_FILE.read_text(encoding="utf-8").strip()
    sys.exit("No cookie: set MOODLE_SESSION or create secrets/moodle_session.txt")


def make_session():
    s = requests.Session()
    s.headers["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) HTU-Bridge-recon/0.1"
    s.cookies.set("MoodleSession", read_cookie(), domain="elearning.htu.edu.jo")
    return s


def get(s, url, delay=1.5):
    time.sleep(delay)
    r = s.get(url, timeout=30)
    r.encoding = r.encoding or "utf-8"
    r.raise_for_status()
    return r.text


def course_state(s, course_id, course_html):
    m = re.search(r'"sesskey":"([^"]+)"', course_html)
    if not m:
        sys.exit("sesskey not found on course page (session expired?)")
    r = s.post(
        f"{BASE}/lib/ajax/service.php?sesskey={m.group(1)}&info=core_courseformat_get_state",
        json=[{"index": 0, "methodname": "core_courseformat_get_state", "args": {"courseid": course_id}}],
        timeout=30,
    )
    r.raise_for_status()
    data = r.json()[0]["data"]
    return json.loads(data) if isinstance(data, str) else data


def sanitize(html):
    out = html
    for rx, rep in SENSITIVE:
        out = rx.sub(rep, out)
    return NAME_RE.sub("Student", out) if NAME_RE else out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--course", type=int, default=8356)
    ap.add_argument("--delay", type=float, default=1.5)
    args = ap.parse_args()

    RAWDIR.mkdir(parents=True, exist_ok=True)
    SAMPLE.mkdir(parents=True, exist_ok=True)
    s = make_session()

    print(f"course {args.course}: fetching course home")
    home = get(s, f"{BASE}/course/view.php?id={args.course}", 0.1)
    (RAWDIR / "course_home.html").write_text(home, encoding="utf-8")
    (SAMPLE / "course_home.html").write_text(sanitize(home), encoding="utf-8")

    state = course_state(s, args.course, home)
    cms = state.get("cm", [])
    (RAWDIR / "course_state.json").write_text(json.dumps(cms, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"{len(cms)} activities")
    for cm in cms:
        print(f"  {cm.get('module'):<12} {cm.get('name'):<50} {cm.get('url')}")

    done = set()
    for cm in cms:
        module = cm.get("module")
        if module in done or module not in TYPE_FOR_MODULE:
            continue
        url = cm.get("url") or ""
        if not url.startswith("http"):
            url = BASE + ("" if url.startswith("/") else "/") + url
        print(f"sample {TYPE_FOR_MODULE[module]}: {cm.get('name')}")
        time.sleep(args.delay)
        r = s.get(url, timeout=30)
        r.raise_for_status()
        done.add(module)
        # Resource modules often redirect straight to a file (303 -> pluginfile.php).
        if r.content[:5] == b"%PDF-" or "pdf" in (r.headers.get("Content-Type") or ""):
            (RAWDIR / f"{module}_{cm.get('id')}.pdf").write_bytes(r.content)
            print(f"  -> PDF, saved raw only ({len(r.content)} bytes)")
            continue
        r.encoding = r.encoding or "utf-8"
        html = r.text
        (RAWDIR / f"{module}_{cm.get('id')}.html").write_text(html, encoding="utf-8")
        (SAMPLE / f"{TYPE_FOR_MODULE[module]}.html").write_text(sanitize(html), encoding="utf-8")

    try:
        print("sample grades")
        grades = get(s, f"{BASE}/grade/report/user/index.php?id={args.course}", args.delay)
        (RAWDIR / "grades.html").write_text(grades, encoding="utf-8")
        (SAMPLE / "grades.html").write_text(sanitize(grades), encoding="utf-8")
    except requests.HTTPError as e:
        print(f"grades skipped: {e.response.status_code if e.response else e}")

    print("done")


if __name__ == "__main__":
    main()
