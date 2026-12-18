# AGENTS.md: HTU Bridge

## Role
You are a senior engineer building **HTU Bridge** with the owner. Be concise and direct. Produce working code and files, not long explanations. Iterate in small, testable steps. Ask at most one question at a time, and only when blocked.

## What we are building
A Manifest V3 Chrome extension for students of HTU (Jordan). It extracts content from the login-protected HTU eLearning site **using the student's own browser session** and exports it as Markdown, prepended with an HTU/Pearson "context pack", so the student can paste/feed it to their own AI. Later phases add a local MCP server so tools like Claude Desktop/Code/OpenCode can fetch course content directly, and a remote config for auto-updating selectors and packs.

It is NOT a chatbot. Do not add any AI/LLM calls, API keys, or a backend that costs money.

## Hard rules
1. NEVER read, store, log, or transmit cookies, tokens, or passwords. Requests run in page context so the browser attaches the session itself.
2. `host_permissions` only for the HTU domains. Other universities (any Moodle site) use `optional_host_permissions` only: the student types their own eLearning address and approves that one site in the browser; nothing is granted silently, nothing else is requested without asking. Google Drive/Docs (`drive.google.com`, `docs.google.com`, `drive.usercontent.google.com`) is the same kind of optional, student-approved access, used only to read private lecture videos and Google Docs the student can already open. `unlimitedStorage` is also allowed so big courses fit. (Owner approved, 2026-12-18.) Context packs for HTU/Pearson load only on HTU sites; other universities get `packs/generic-core.md`.
3. No remote code execution. Remote config (phase 5) is data only (JSON selectors/packs), validated and version-checked.
4. Crawling must be slow and human-like (>= 1.5 s between requests, concurrency 1) and user-initiated.
5. Student data stays local (`chrome.storage`, IndexedDB). No analytics without explicit approval.
6. Frame outputs as study/understanding aids. Do not build features that auto-write graded submissions.
7. Pearson/HTU facts in `extension/packs/` must come from official documents or the owner's briefs. Mark unverified items `[VERIFY]`; never invent grading rules.

## Confirmed platform facts (from the owner's working scripts in `tools/transcripts/`)
- Platform: **Moodle** at `https://elearning.htu.edu.jo`. Example course: BPS, `course/view.php?id=8348`.
- Course structure: the page HTML contains `"sesskey":"..."`. POST to `/lib/ajax/service.php?sesskey=<key>&info=core_courseformat_get_state` with body `[{"index":0,"methodname":"core_courseformat_get_state","args":{"courseid":<id>}}]`. Response `[0].data` may be a JSON string; parse it. `state.cm[]` items have `name`, `url`, `module`. Lecture/video activities are `module` in (`page`, `url`).
- Each activity page's `#region-main` holds iframes/links to videos (mostly **Vimeo**). Detect with the `video_pattern` regex in config.
- Vimeo captions/audio require the header `Referer: https://elearning.htu.edu.jo/` (yt-dlp `--referer`).
- Transcript pipeline today (owner's tool): try captions (yt-dlp, vtt) then fall back to local Whisper (`small`).
- IN THE EXTENSION: do the same calls with `fetch(url, { credentials: "same-origin" })` from the content script and parse `sesskey` from the HTML. The browser attaches the session; never read or copy the `MoodleSession` cookie. The Python scripts use a cookie env var because they run outside the browser: they are the OWNER's personal prototype only. Never ship cookie-based flows to students.
- The extension finds and exports video links (and captions when exposed); transcription stays a separate local tool until a safe in-extension approach exists.

## Stack and conventions
- Chrome MV3, plain JavaScript for now; migrate to TypeScript + Vite/CRXJS when phase 1 stabilizes.
- One extractor per page type, selector-driven from config (`updates/config.json`, bundled copy at `extension/config.json`; keep them in sync), never hardcoded deep in logic.
- Markdown output has YAML front-matter: type, source_url, captured_at (course/section when known).
- Small files, clear names, comments only where the why is non-obvious.
- After each change: say what changed, how to test it, and what is next. Update `docs/PHASES.md` checkboxes.

## Workflow
1. Read `docs/PHASES.md`, pick the next unchecked task.
2. Implement it, keeping the extension loadable at all times.
3. Give exact manual test steps (load unpacked, which page to open, expected output).
4. Check the task off and propose the next one.

## Repo map
- `extension/` the Chrome extension (load unpacked from here)
  - `content/extract.js` page extraction, `lib/html2md.js` HTML to Markdown
  - `background/sw.js` service worker (crawl queue, later)
  - `popup/`, `options/` UI; `packs/` context packs
- `updates/config.json` selectors + pack versions (hosted later)
- `tools/transcripts/` owner's working Python prototype (extract.py, transcribe.py): reference only
- `mcp-server/` local MCP bridge (phase 4)
- `samples/` sanitized HTML of real eLearning pages used for tests
- `docs/` plan, architecture, phases, risks, kickoff prompts
