# Architecture

```
 Student browser (logged in to HTU eLearning)
 +-------------------------------------------------------------+
 |  eLearning page                                             |
 |    ^ DOM                                                    |
 |  Content script (extract.js + html2md.js)                   |
 |    ^ messages                                               |
 |  Popup / Options  <->  Service worker (crawl queue, cache)  |
 |                          |                                  |
 |        chrome.storage / IndexedDB (local only)              |
 +--------------------------|----------------------------------+
        copy / download .md |        native messaging (phase 4)
                            v                    v
                 Student's AI (paste)     Local MCP server -> Claude Desktop / Code / OpenCode
 Remote (phase 5, data only): updates/config.json  (selectors + pack versions)
```

## Components
- **Content script:** runs on eLearning pages. Picks the main content container using selector config, strips chrome (nav, scripts), converts to Markdown, returns it with metadata.
- **html2md:** small DOM-to-Markdown converter (headings, lists, links, tables, code, images as links).
- **Service worker:** orchestrates crawling (sequential, delayed), caches results, handles messaging.
- **Popup:** Copy for AI, Download .md, (later) Crawl course.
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
