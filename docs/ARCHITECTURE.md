# Architecture

```
 Student browser (logged in to HTU eLearning)
 +-------------------------------------------------------------+
 |  eLearning page                                             |
 |    ^ DOM                                                    |
 |  Content script (extract.js + html2md.js + crawl.js)        |
 |    ^ messages                                               |
 |  Popup / Options  <->  Service worker (crawl state, cache)  |
 |                          |                                  |
 |        chrome.storage.local / sync (local only)             |
 +--------------------------|----------------------------------+
        copy / download .md |        native messaging (phase 4)
                            v                    v
                 Student's AI (paste)     Local MCP server -> Claude Desktop / Code / OpenCode
 Remote (phase 5, data only): updates/config.json  (selectors + pack versions)
```

## Components
- **Content script:** runs on eLearning pages. Picks the main content container using selector config, strips chrome (nav, scripts), converts to Markdown, returns it with metadata.
- **html2md:** small DOM-to-Markdown converter (headings, lists, links, tables, code, images as links).
- **crawl.js (content script, course pages):** same-origin `fetch` of every activity in `core_courseformat_get_state`, one at a time with `config.crawl.delay_ms` (>=1500 ms), user-initiated and cancellable. Runs in the page, so the student's session is used and nothing is read from cookies.
- **Service worker:** persists crawl state per course in `chrome.storage.local` (`crawl:<courseId>`), serializes writes, serves the popup. Fetching never happens here.
- **bundle.js:** turns a stored crawl into one Markdown bundle (front-matter, contents, page sections) and a whole-course `found_videos.txt` list.
- **Popup:** Copy for AI, Download .md, Video list (.txt), Crawl course (progress/cancel/resume), Course bundle (.md).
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
---
<!-- CONTEXT PACK -->
## Contents
1. <title> — <source url>
...
---
## 1. <title>
- Type / Section / Source / Captured
...markdown, deadlines, videos, attachments...
```

## Key decisions
| Decision | Choice | Why |
|---|---|---|
| Auth | Use the page's own session | No credentials ever handled |
| AI | Student's own | Zero cost, no keys |
| Extraction | Selector config + generic fallback | Survives site changes via config |
| Bridge | Native messaging | Safer than open localhost port |
| Updates | JSON data only | No remote code (store policy) |
| Build | Plain JS first, TS/Vite later | Fast to load and test |

## Open items
- eLearning platform (Moodle?) and exact domain: fill `host_permissions` and selectors.
- How video transcripts are exposed (captions track, transcript endpoint, or none).

## Moodle specifics (confirmed)
- Platform: Moodle, `https://elearning.htu.edu.jo`. Course discovery via `core_courseformat_get_state` (needs `sesskey` parsed from the course page HTML).
- Page types map to Moodle URLs: `/course/view.php`, `/mod/page/`, `/mod/url/`, `/mod/assign/`, `/mod/quiz/`, `/grade/report/` (see `updates/config.json`).
- Videos are mostly Vimeo embeds; Vimeo needs the eLearning domain as Referer.

## Video / transcript pipeline
```
Extension (in-session)  --finds-->  video links (+ captions if exposed)  --export-->  found_videos.txt / bundle
Local tool (tools/transcripts/transcribe.py): yt-dlp captions -> Whisper fallback -> transcripts/*.txt
(Phase 4) MCP server can serve transcripts to the student's AI
```
`extract.py` is the reference implementation for the phase 3 crawler (port to in-browser fetch, no cookie handling).
