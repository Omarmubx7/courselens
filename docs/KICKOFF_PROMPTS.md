# Kickoff prompts (paste into OpenCode, in order)

## 0: Start
Read AGENTS.md and docs/*. Summarize the project in 5 lines, then list what is already built in extension/ and what the next unchecked task in docs/PHASES.md is. Do not change anything yet.

## 1: Recon (after you add samples/)
The platform is Moodle at elearning.htu.edu.jo (see AGENTS.md and tools/transcripts/). I added sanitized HTML pages in samples/. Verify and refine the URL patterns and CSS selectors for each page type in updates/config.json and extension/config.json (keep them in sync). Check that video links (Vimeo etc.) are detected in the samples. Show me a short summary of what you found and anything uncertain.

## 1b: Port the prototype
Read tools/transcripts/extract.py and transcribe.py. Port the course-discovery logic of extract.py into the extension (same-origin fetch, sesskey parsed from the course page HTML, core_courseformat_get_state, list page/url activities). No cookie access. Add an export that produces found_videos.txt in the same "name | tag | url" format so transcribe.py works unchanged. Give me test steps.

## 2: Extractor
Implement page-type detection and per-type extraction in extension/content/extract.js driven by config. Extract title, body, attachments, deadlines, and transcript if present. Add Node + jsdom tests that run against samples/ and print the Markdown. Give me test steps.

## 3: Context pack
Here are my official Pearson documents/assignment briefs: <paste or attach>. Fill extension/packs/pearson-criteria.md and extension/packs/courses/bps.md from them only. Mark anything not in the sources as [VERIFY]. Then make the export include an assignment-mode checklist (Pass/Merit/Distinction) when the page type is assignment.

## 4: Crawl
Implement the course crawler in the service worker: sequential, >=1.5 s delay, progress in popup, cancel, resume, cache in IndexedDB, export a single course bundle. Respect all rules in AGENTS.md.

## 5: MCP
Build mcp-server/ (Node/TypeScript) and the Chrome native messaging host. Expose tools list_courses, get_page, get_assignment_criteria, search_course. Read-only, with a pairing approval in the extension. Write install steps for Claude Desktop, Claude Code, and OpenCode.

## 6: Auto-update
Implement remote config fetch with schema_version checks, validation, and rollback. Data only. Document how to publish updates/config.json.

## 7: Ship
Prepare privacy policy, store listing text (EN + AR), permissions justification, and a one-page student guide.
