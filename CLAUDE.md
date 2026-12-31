# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Manifest V3 browser extension (Chrome/Edge/Brave/Opera and Firefox) that reads a student's login-protected Moodle eLearning course **in the student's own browser session** and exports it as one Markdown file for the student's own AI. No servers, no AI calls, no analytics. `AGENTS.md` holds the hard rules (no cookie/password handling, no remote code, host permissions limited to HTU, crawl at least 1.5 s apart, never write graded work). Follow them; they are not optional.

The product was renamed from "HTU Bridge" to "CourseLens" (see `docs/RENAME_PLAN.md`); only the IDs and folders that installed copies depend on still say `htu-bridge`. Before renaming anything, check the Bucket A list in `docs/RENAME_PLAN.md`: the Firefox add-on id, native host names (`com.htu.bridge.*`), installer paths and `chrome.storage` keys must not change, or installed copies break.

## Commands

```powershell
npm install                 # dev dependencies (root project only)
npm test                    # node --test: every tests/*.test.js, run against sanitized samples/
node --test tests/crawl.test.js                                   # one test file
node --test --test-name-pattern="crawl" tests/crawl.test.js       # one test by name
npm run dev                 # popup/setup live preview on http://localhost:8321/ (stubbed chrome.* API)
npm run package             # build store/manual zips into dist/ (tools/store/package.js)
npm audit --omit=dev --audit-level=high   # what CI enforces for shipped code
npm run site:dev            # project landing site (site/, Vite)
```

Load the extension for manual testing from `extension/` (Chrome: `chrome://extensions` → Load unpacked). Content-script and manifest changes need Reload on that page; the `npm run dev` preview does not cover them.

CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm test`, and the high-severity prod audit.

## Architecture (big picture)

The pieces only make sense together:

- **Reading happens in the page, not the service worker.** `extension/content/crawl.js` runs on the course page, reads `sesskey` from the HTML, calls Moodle's `core_courseformat_get_state` for the activity list, then fetches each activity with same-origin `fetch` at `config.crawl.delay_ms` (≥1500 ms), one at a time. `extension/content/extract.js` picks the main content container from selectors in config and hands the HTML to `extension/lib/html2md.js`.
- **`extension/background/sw.js` (service worker) owns state, not fetching.** It stores crawl state per course in `chrome.storage.local` under `crawl:<courseId>` (serialized writes), serves the popup, runs the transcript pass, and syncs content scripts for student-added universities (`syncSiteScripts`). Preserve the rule that it never fetches course pages.
- **Export pipeline:** stored pages → `extension/lib/bundle.js` → one Markdown file with YAML front matter, a context pack, a table of contents, page sections, and transcripts. PDF/Office text comes from `lib/pdf.js`, `lib/office.js`, `lib/filetext.js` (pdf.js is vendored in `extension/vendor/pdfjs/`, run with `isEvalSupported: false`).
- **University handling:** `extension/lib/site.js` decides whether a site is HTU (gets `packs/htu-core.md` + `packs/pearson-criteria.md`) or any other Moodle site (gets `packs/generic-core.md`). Selectors and URL/video patterns live in data, not logic: `extension/config.json` and `updates/config.json` must stay in sync.
- **Transcripts:** the extension asks a native-messaging host, `tools/transcriber/host.py` (launched via `host.cmd`), to get captions or run yt-dlp + local Whisper. Results are cached on disk in `tools/transcriber/cache/`. Install is one-time via `install.ps1`.
- **Optional MCP bridge:** `mcp-server/server.js`, a separate Node project with its own dependencies and audit. It connects to the extension through native messaging and binds to 127.0.0.1 only.
- **Other content scripts:** `content/sis.js` (read-only HTU SIS course list), `content/teams.js` (HTU Teams, optional), `content/stream.js`. `lib/planner.js` builds the semester plan from captured courses.
- **Tests** load the sanitized pages in `samples/` through jsdom with `tests/helpers.js`. Add a sample and a test when you change an extractor. Never add real student data to `samples/`.

## Things that are easy to get wrong

- **Do not read or modify** `secrets/` (contains a session cookie), `private/`, real captures, or `tools/transcripts/` (owner's reference prototype). `samples/` is sanitized test input; do not edit it.
- **Never add host permissions** beyond the HTU sites without asking. Other universities and Google Drive are optional permissions requested at runtime.
- **Versioning (every change set, in `extension/manifest.json`, `MAJOR.MINOR.PATCH`):** PATCH for fixes and wording (0.19.0 → 0.19.1); MINOR for a new button, feature or permission (0.19.1 → 0.20.0, PATCH back to 0); MAJOR stays 0 until the store release is declared stable as 1.0.0. Never reuse a number that was built or shared. Then add a heading for it in `docs/PHASES.md`, run `npm test` and `npm run package`. Raise `HELPER_VERSION` (host.py), `HELPER_REQUIRED` (sw.js) and `REQUIRED` (setup/helper.js) together, and only when students must run the helper setup again; `tools/transcriber/host.py` and `extension/install/host.py` stay identical.
- **`promo/` is a separate HyperFrames video project** with its own `promo/CLAUDE.md`. Follow that file for work under `promo/`, not the extension rules. Its avatar and voice rules live in the user's global CLAUDE.md.
- `docs/PHASES.md` holds the task checklist: check off a task there when it is done.
