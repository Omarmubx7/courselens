# Phases and Tasks (check off as you go)

## Phase 0: Recon
- [x] Platform = Moodle, domain = elearning.htu.edu.jo (manifest + config updated)
- [x] Save sanitized HTML to `samples/` (course home, lecture, forum, grades; resource = PDF)
- [x] Initial Moodle URL patterns in config (verified against samples)
- [x] Videos are Vimeo embeds; captions need Referer (see tools/transcripts)
- [ ] Capture an `assignment` (mod/assign) and a `video` (mod/url/h5p) page from a course that has them

## Phase 1: Extractor (MVP core)
- [x] Starter: manifest, generic extractor, html2md, popup copy/download
- [x] Page-type detection from URL patterns
- [x] Per-type selectors in config; tuned against `samples/`
- [x] Extract: title, course/section (breadcrumb), body, attachments, deadlines
- [x] Unit tests for html2md and extractors using `samples/` (Node + jsdom, `npm test`)

## Phase 1b: Videos
- [x] Extractor collects video links on each page and adds them to the export
- [x] Verify against samples that Vimeo embeds are detected; tune `video_pattern`
- [x] Export a `found_videos.txt`-compatible list (`name | tag | url`) so `tools/transcripts/transcribe.py` works unchanged (popup: "Video list (.txt)")
- [x] Investigate Vimeo captions: player config exposes no `text_tracks` for HTU lectures, and `player.vimeo.com` sends no CORS headers, so in-browser caption fetch is not viable
- [x] Real transcripts instead of links: local native host (yt-dlp captions -> Whisper), cached, embedded in the bundle

## Phase 2: Context pack
- [x] HTU core pack: structure, bundle anatomy, verified platform facts (Moodle/Vimeo/ASR transcripts, Arabic-English mix), study-aid guardrails — HTU institutional rules still [VERIFY], needs the student handbook (docs/PACKS.md)
- [x] Pearson criteria pack: official command-verb glossary (owner-provided Table 11, verbatim in `docs/sources/`) + brief-working checklist; unit-specific criteria still come from each assignment brief
- [x] Per-course pack for Networking-Fall/27 (from samples: week-by-week map, labs, assessment assets); replaced the invented `bps.md` placeholder (`packs/courses/networking-fall-27.md`)
- [x] Options page: major, courses, language; included in export
- [x] Auto-fill profile from the opened course (code + language; never overwrites manual fields)
- [x] Assignment mode: map brief to Pass/Merit/Distinction checklist in the export

## Phase 3: Course crawl
- [x] Port `tools/transcripts/extract.py` to the extension: parse sesskey from course page, call `core_courseformat_get_state` with same-origin fetch, list `page`/`url` activities
- [x] Service worker crawl queue (concurrency 1, >=1.5 s delay, progress UI, cancel) — the crawl itself runs in the course-page content script (same session), the service worker persists state and serves the popup
- [x] Popup card-based redesign with branded header, visible button hierarchy, crawl/transcript progress bar, immediate one-click operation locks, and cancel kept available
- [x] Crawl reset/page/final writes require service-worker acknowledgement; storage failures stop the crawl instead of silently losing pages
- [x] Extension badge shows live crawl/transcript percentage and an error marker, so progress stays visible after the popup closes
- [x] Cache in `chrome.storage.local` (no IndexedDB dependency); resume after closing the popup or reloading the course page
- [x] Export single course bundle (one .md) + whole-course `found_videos.txt` list
- [x] Auto-start the crawl when a course page is opened (`auto.crawl_on_course_open`, `skip_if_fresh_hours`)
- [x] Build the bundle automatically when the crawl finishes (no extra clicks)
- [x] Inline PDF text extraction during the crawl (pdf.js vendored, up to 40 pages/file, 20 MB cap); briefs and slide PDFs land in the bundle, not just as links

## Phase 3b: Transcripts
- [x] Native messaging host (`tools/transcriber/host.py`, `host.cmd`, `install.ps1`, `selftest.py`) using the owner's yt-dlp + Whisper pipeline
- [x] Service worker transcript pass after the crawl: one video at a time, progress, cancel, failure-tolerant
- [x] Transcript cache (`tx:<videoId>`) shared across courses/re-crawls; `tools/transcriber/cache/` on disk for the helper
- [x] Embed transcripts in the bundle (`#### Transcript — …`, `transcripts:` front-matter), links stay when text is unavailable
- [x] Popup shows transcript progress and a cancel control; stale states rebuilt from cache
- [x] Transcripts-only export (`<course>-transcripts.md`) with a per-video picker (select all/none, unchecked videos excluded)

## Phase 3c: SIS portal (read-only)
- [x] Content script for `sis.htu.edu.jo/Classes.aspx` (SIS) — never fills/clicks/submits anything
- [x] "Copy course list for AI" button: exports the visible results table (course, section, hours, instructor, time/room, prerequisites) + your filters as Markdown
- [x] Selector tests against scrubbed real captures (`samples/sis_course_*.html`); student identity removed before commit

## Phase 4: MCP bridge
- [x] Native messaging host (install script for Win/Mac/Linux) — `mcp-server/install.ps1` (Windows) + `mcp-server/install.sh` (macOS/Linux); `host.py` + `host.cmd`/`host.sh` wrappers
- [x] MCP server with tools: list_courses, get_page, get_assignment_criteria, search_course — `mcp-server/server.js` (MCP stdio protocol, forwards to extension via TCP 127.0.0.1:18765)
- [x] Pairing/approval prompt in extension; read-only by default — Options page "Enable MCP Bridge" / "Disable MCP Bridge"; sw.js `mcpApprove`/`mcpRevoke`
- [x] Docs: connect to Claude Desktop, Claude Code, OpenCode — `mcp-server/README.md`

## Phase 5: Auto-update
- [x] Host `updates/config.json` (bundled at `extension/updates/config.json`; wire to GitHub Pages/Cloudflare to serve over HTTPS when ready)
- [x] Fetch on schedule, validate schema, version-gate, rollback on failure — `extension/lib/auto-update.js`; runs every 6 h from the service worker
- [ ] Optional signature check

## Phase 6: Ship
- [x] Privacy policy (`docs/PRIVACY.md`); minimal permissions review (dropped `activeTab`; SIS host added, read-only)
- [x] Store listing draft (`docs/STORE.md`: single purpose, permission justifications, reviewer notes), icons (16/32/48/128)
- [x] Transcript helper one-button install/uninstall for Windows/macOS/Linux + in-extension setup page with self-check
- [ ] Web Store submission package (screenshots 1280×800, 440×280 tile, hosting PRIVACY.md publicly)
- [x] Short student guide (EN/AR) — `docs/STUDENT_GUIDE.md`
- [x] Feedback form; 5 pilot students — `extension/feedback/feedback.html` (mailto; replace with Google Form URL for wider pilots)
