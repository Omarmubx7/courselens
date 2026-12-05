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
- [ ] Extract: transcript (needs a page that exposes one)
- [x] Unit tests for html2md and extractors using `samples/` (Node + jsdom, `npm test`)

## Phase 1b: Videos
- [x] Extractor collects video links on each page and adds them to the export
- [x] Verify against samples that Vimeo embeds are detected; tune `video_pattern`
- [x] Export a `found_videos.txt`-compatible list (`name | tag | url`) so `tools/transcripts/transcribe.py` works unchanged (popup: "Video list (.txt)")
- [ ] Investigate fetching Vimeo captions in-browser (text tracks) as a no-install alternative to yt-dlp

## Phase 2: Context pack
- [ ] Fill `packs/htu-core.md` with real HTU specifics ([VERIFY] items)
- [ ] Fill `packs/pearson-criteria.md` from official spec / the owner's briefs
- [ ] Add per-course pack (BPS first)
- [ ] Options page: major, courses, language; included in export
- [ ] Assignment mode: map brief to Pass/Merit/Distinction checklist in the export

## Phase 3: Course crawl
- [x] Port `tools/transcripts/extract.py` to the extension: parse sesskey from course page, call `core_courseformat_get_state` with same-origin fetch, list `page`/`url` activities
- [x] Service worker crawl queue (concurrency 1, >=1.5 s delay, progress UI, cancel) — the crawl itself runs in the course-page content script (same session), the service worker persists state and serves the popup
- [x] Cache in `chrome.storage.local` (no IndexedDB dependency); resume after closing the popup or reloading the course page
- [x] Export single course bundle (one .md) + whole-course `found_videos.txt` list

## Phase 4: MCP bridge
- [ ] Native messaging host (install script for Win/Mac/Linux)
- [ ] MCP server with tools: list_courses, get_page, get_assignment_criteria, search_course
- [ ] Pairing/approval prompt in extension; read-only by default
- [ ] Docs: connect to Claude Desktop, Claude Code, OpenCode

## Phase 5: Auto-update
- [ ] Host `updates/config.json` (GitHub Pages/Cloudflare)
- [ ] Fetch on schedule, validate schema, version-gate, rollback on failure
- [ ] Optional signature check

## Phase 6: Ship
- [ ] Privacy policy; minimal permissions review
- [ ] Web Store listing (EN + AR), screenshots
- [ ] Short student guide (EN/AR)
- [ ] Feedback form; 5 pilot students
