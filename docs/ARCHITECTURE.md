# Architecture

```
 Student browser (logged in to HTU eLearning)
 +-------------------------------------------------------------+
 |  eLearning page                                             |
 |    ^ DOM                                                    |
 |  Content script (extract.js + html2md.js + crawl.js)        |
 |    ^ messages                                               |
 |  Popup / Options  <->  Service worker (crawl + transcripts) |
 |                          |                |                 |
 |        chrome.storage.local / sync        | native messaging|
 +--------------------------|----------------|-----------------+
        copy / download .md |                v
                            v        Local transcriber (yt-dlp + Whisper)
                 Student's AI (paste) -> transcripts cached on disk, returned in-session
 Remote (phase 5, data only): updates/config.json  (selectors + pack versions)
```

## Components
- **Content script:** runs on eLearning pages. Picks the main content container using selector config, strips chrome (nav, scripts), converts to Markdown, returns it with metadata.
- **html2md:** small DOM-to-Markdown converter (headings, lists, links, tables, code, images as links).
- **crawl.js (content script, course pages):** same-origin `fetch` of every activity in `core_courseformat_get_state`, one at a time with `config.crawl.delay_ms` (>=1500 ms), user-initiated and cancellable. Runs in the page, so the student's session is used and nothing is read from cookies.
- **Service worker:** persists crawl state per course in `chrome.storage.local` (`crawl:<courseId>`), serializes writes, serves the popup, runs the transcript pass. Fetching course pages never happens here.
- **bundle.js:** turns a stored crawl into one Markdown bundle (front-matter, contents, page sections, transcripts) and a whole-course `found_videos.txt` list.
- **Native transcriber (`tools/transcriber/`):** Python native-messaging host (`host.cmd` + `host.py`) launched by Chrome. Per video: tries Vimeo captions, else downloads audio and runs local Whisper. Caches text in `tools/transcriber/cache/`. `nativeMessaging` permission only; installed once with `install.ps1`.
- **Popup:** Copy for AI, Download .md, Video list (.txt), Crawl course (progress/cancel/resume), Course bundle (.md), transcript progress/cancel.
- **Options:** student profile (major, courses, language) in `chrome.storage.sync`.
- **Context packs (`extension/packs/`):** `htu-core.md`, `pearson-criteria.md`, `courses/<code>.md`. Composed into the export header.
- **MCP server (phase 4):** Node/TypeScript, talks to the extension via Chrome native messaging (safer than an open localhost port). Tools: `list_courses`, `get_page`, `get_assignment_criteria`, `search_course`.
- **Remote config (phase 5):** static JSON on any static host. Extension fetches on schedule, checks `schema_version`, applies selector overrides and pack updates. Data only, optionally signed.

## Export format
```
---
type: lecture|assignment|video|grades|other
source_url: <url>
captured_at: <ISO time>
---
<!-- CONTEXT PACK -->
...htu-core + pearson-criteria + course pack + student profile...
<!-- CONTENT -->
# Page title
...markdown...
```

Course bundle (Phase 3, one file for a whole course):
```
---
type: course_bundle
course: "<course name>"
course_id: <id>
source_url: <course home url>
captured_at: <ISO time>
pages: <n>
transcripts: <n>
---
<!-- CONTEXT PACK -->
## Contents
1. <title> — <source url>
...
---
## 1. <title>
- Type / Section / Source / Captured
...markdown, deadlines, videos, attachments...
- Video (iframe): https://player.vimeo.com/video/<id>
#### Transcript — <title>
_Source: vimeo-captions | whisper:small_
...spoken text...
```

## Key decisions
| Decision | Choice | Why |
|---|---|---|
| Auth | Use the page's own session | No credentials ever handled |
| AI | Student's own | Zero cost, no keys |
| Extraction | Selector config + generic fallback | Survives site changes via config |
| Bridge | Native messaging | Safer than open localhost port |
| Transcripts | Local host: captions then Whisper | Vimeo has no captions here; no cloud cost or upload |
| Updates | JSON data only | No remote code (store policy) |
| Build | Plain JS first, TS/Vite later | Fast to load and test |

## Open items
- Capture an assignment (`mod/assign`) and a quiz page to tune those extractors.
- Storage quota if a course grows past the ~10 MB `chrome.storage.local` limit.

## Moodle specifics (confirmed)
- Platform: Moodle, `https://elearning.htu.edu.jo`. Course discovery via `core_courseformat_get_state` (needs `sesskey` parsed from the course page HTML).
- Page types map to Moodle URLs: `/course/view.php`, `/mod/page/`, `/mod/url/`, `/mod/assign/`, `/mod/quiz/`, `/grade/report/` (see `updates/config.json`).
- Videos are mostly Vimeo embeds; Vimeo needs the eLearning domain as Referer.

## Video / transcript pipeline
```
Crawl (in-session)  ->  video links  ->  native host (Chrome stdio)
                                        -> Vimeo captions?  yes -> VTT -> text
                                        -> no  -> download audio -> Whisper -> text
                                        -> cache (tools/transcriber/cache/)
Bundle = pages + transcripts (one .md for the AI)
```
**SIS (`sis.htu.edu.jo/Classes.aspx`):** read-only content script. Injects one floating
"Copy course list for AI" button; parses the ASP.NET results table (`#t1`, `data-label`
cells) plus the filter dropdowns, and copies Markdown to the clipboard. Never fills,
clicks or submits forms; no data leaves the page except via the user's own clipboard.
`extract.py` is the reference implementation for the phase 3 crawler (port to in-browser fetch, no cookie handling).
