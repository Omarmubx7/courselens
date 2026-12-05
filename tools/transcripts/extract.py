import os, re, json, subprocess, requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin

BASE = "https://elearning.htu.edu.jo"
COURSE_ID = 8348
COOKIE = os.environ["MOODLE_SESSION"]

s = requests.Session()
s.cookies.set("MoodleSession", COOKIE, domain="elearning.htu.edu.jo")

html = s.get(f"{BASE}/course/view.php?id={COURSE_ID}").text
sesskey = re.search(r'"sesskey":"([^"]+)"', html).group(1)
r = s.post(
    f"{BASE}/lib/ajax/service.php?sesskey={sesskey}&info=core_courseformat_get_state",
    json=[{"index": 0, "methodname": "core_courseformat_get_state", "args": {"courseid": COURSE_ID}}],
)
data = r.json()[0]["data"]
state = json.loads(data) if isinstance(data, str) else data
pages = [(cm["name"], cm["url"]) for cm in state["cm"] if cm.get("module") in ("page", "url")]
print(len(pages), "pages")

VIDEO = re.compile(r"youtube|youtu\.be|vimeo|\.mp4|\.m3u8|\.webm|kaltura|panopto|zoom|hvp|h5p|stream|video", re.I)
found, report = [], []
for name, url in pages:
    p = BeautifulSoup(s.get(url).text, "html.parser")
    main = p.find(id="region-main") or p
    for tag in main.find_all(["iframe", "source", "video", "a"]):
        src = tag.get("src") or tag.get("href") or ""
        if src and VIDEO.search(src):
            full = urljoin(BASE, src)
            found.append((name, full))
            report.append(f"{name} | {tag.name} | {full}")
open("found_videos.txt", "w", encoding="utf-8").write("\n".join(report))
print(len(found), "video-like links saved to found_videos.txt")