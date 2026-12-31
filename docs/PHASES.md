# Phases and Tasks (check off as you go)

## Rename and relaunch (planned, not started)
- [ ] Pick the new name and domain (see `docs/RENAME_PLAN.md`, section 1)
- [ ] Extension display strings, version 0.15.0 (plan Phase 2)
- [ ] Tests updated for the new name (Phase 3)
- [ ] Docs, site and SEO, logo (Phases 4 to 5)
- [ ] Feedback worker, packaging names (Phases 6 to 7)
- [ ] External steps: domain, stores, GitHub repo, 301 redirect (Phase 8, owner)
- [ ] Promo video in English and Arabic, naming only tested universities (Phase 9)
- [ ] Portfolio update (Phase 10, separate repo)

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
- [x] One-button popup: a big context-aware button (Open eLearning → Capture course → live % → Copy course for AI / Copy page for AI); all other tools moved under "More options"
- [x] Inline PDF text extraction during the crawl (pdf.js vendored, up to 40 pages/file, 20 MB cap); briefs and slide PDFs land in the bundle, not just as links

## Phase 3b: Transcripts
- [x] Native messaging host (`tools/transcriber/host.py`, `host.cmd`, `install.ps1`, `selftest.py`) using the owner's yt-dlp + Whisper pipeline
- [x] Service worker transcript pass after the crawl: one video at a time, progress, cancel, failure-tolerant
- [x] Transcript cache (`tx:<videoId>`) shared across courses/re-crawls; `tools/transcriber/cache/` on disk for the helper
- [x] Embed transcripts in the bundle (`#### Transcript — …`, `transcripts:` front-matter), links stay when text is unavailable
- [x] Popup shows transcript progress and a cancel control; stale states rebuilt from cache
- [x] Retry transcripts without re-crawling: popup auto-retries on open, "Get video transcripts" button, install-page check starts all courses; one bad video no longer stops the pass; installer pins the absolute Python path and registers Brave/Chromium too
- [x] Transcripts-only export (`<course>-transcripts.md`) with a per-video picker (select all/none, unchecked videos excluded) (removed in 0.11.0: one copy has everything)
- [x] 0.11.0: Vimeo videos are transcribed while the course is still being read; videos and pictures bars stacked above the reading card at the bottom right of the course page (0.11.1: not in the popup)

## Phase 3c: SIS portal (read-only)
- [x] Content script for `sis.htu.edu.jo/Classes.aspx` (SIS) — never fills/clicks/submits anything
- [x] "Copy course list for AI" button: exports the visible results table (course, section, hours, instructor, time/room, prerequisites) + your filters as Markdown
- [x] Selector tests against scrubbed real captures (`samples/sis_course_*.html`); student identity removed before commit
- [x] Every SIS page (schedule, study plan, marks, …): generic read-only "Copy page for AI" (text + tables, read-only fields as values; hidden fields, nav and login page skipped); popup big button "Copy SIS page for AI"
- [x] "Search many courses" on the course search page: paste course numbers, it runs the page's own Search for each (one at a time, every 2 s, max 40, stops if signed out), saves `htu-sections-<year>-<sem>.txt`, copies it with a "build my timetable" task for the AI, and keeps it for the semester planner. Only the search form is sent; nothing is registered
- [x] Searches run in the visible page exactly like the student: type the number in Course Number, press the page's own Search, read the table, next (progress kept in `chrome.storage.local` across the reloads; Stop works between searches; signed-out ends the batch). Live capture `samples/sis_course_live.html` in tests
- [ ] Real captures of the other SIS pages in `samples/` (needs the owner signed in) to tailor their exports like the course list

## Phase 3d: Tutor prompt and bundle quality
- [x] Context pack rewritten as a tutor prompt: first-reply overview (topics, briefs, deadlines, P/M/D counts, rules that can fail you, unreadable files), four modes (explain / plan to Distinction / review draft / quiz), study-aid guardrails, oral-exam and AI-declaration awareness
- [x] Bundle: page headings demoted below `## N.`, unreadable files tagged (`.docx`, `.xlsx`, `.csv`), profile shows course names not codes
- [x] "Criteria target" table at the top of every bundle: every P/M/D criterion from every brief (PDF or assignment page) with its command verb
- [x] Prompt v0.5.0: mission = every criterion; Coach (battle plan per criterion) + strict Examiner ("Face the Examiner": criterion-by-criterion verdicts, grade earned today, top 3 fixes); still never writes graded work
- [x] PDF text: pieces joined by position, so words are no longer split ("scien ce"); needs a re-capture for already captured PDFs

## Phase 3f: Microsoft Teams (optional, read-only)
- [x] Recon from the owner's saved pages: channel posts (`data-tid=channel-pane-message`, `author-/content-/timestamp-/attachments-<id>`), Shared tab = SharePoint document library in an iframe (`hatuniversity.sharepoint.com`, `data-automationid=field-*` rows)
- [x] Optional hosts (Teams + HTU SharePoint) asked for only from the popup's "Use with Microsoft Teams"; "Turn off Teams" removes them; reader registered for exactly the allowed sites (`registerContentScripts`)
- [x] `content/teams.js`: reads the open channel's posts, replies, assignment cards and attachment names; merges as the student scrolls; Shared tab file list (folders, type, modified, by); selectors in `config.json` → `teams`
- [x] Popup: "Copy Teams channel for AI" / Save as file on a Teams tab; `teams-channel` front-matter
- [x] Samples `samples/teams_files.html` (scrubbed save) and `samples/teams_channel.html` (rebuilt from the recon, the raw save was overwritten) + tests
- [ ] Owner: re-save a real channel (Posts tab) and run `node tools/recon/teams_samples.js <file>` to replace the rebuilt channel sample
- [ ] Live test while signed in: turn Teams on, open a class channel, scroll, open Shared, copy (Chrome and Firefox)
- [ ] File contents: open folders and read PDF/Word/PowerPoint/Excel from the Shared tab (SharePoint downloads in the student's session, same caps as Moodle) — needs a live check of the download URLs
- [x] Teams videos: found in posts (0.9.27); their transcript is now read from the recording page (0.9.28). Not done: a recording that has no transcript (Whisper needs the video file, which needs a cookie-free way to hand it to the local helper)
- [x] 0.9.20: a team's channel is captured by itself when opened (shared rule `lib/auto-rule.js`, same as the course crawl; `teams.auto` in config); the walk scrolls up in paced steps (`teams.scroll`) to load the whole history, merging as it goes; cancel via `teamsCancel`; posts keep names and times, empty bullets and the reply's channel label are dropped
- [x] 0.9.21: fixes from the second real export: posts saved by older versions are tidied when the file is built; a thread header that only shows the channel name is no longer a reply; attachments keep real file names only (no "More actions" / "Share")
- [x] 0.9.22: files are read from SharePoint through its REST address in the student's session (checked read-only on the real site: library list, folder listing, a PDF downloaded intact): the channel's folder, `Class Files` (assignment files in `Assignments/<task name>`, matched to the assignment cards), `Class Materials`; PDF/Word/PowerPoint/Excel/text read with the course readers, CSV = header + first rows; `Student Work` is never opened; the Shared tab is opened by itself once so its frame loads, then the Posts tab is restored
- [x] 0.9.23: Teams shows the same progress as a course: one capture state per team; the card on the page ("CourseLens is reading", percent, bar, "File 4 of 6, about 10 sec left", then "Team ready" / "Capture stopped"); the percent on the toolbar icon (`!` on error); the popup hero ("Capturing team… 42%", bar, detail), a Stop button, "Continue capture" after a closed tab or Stop, and "Capture again". History is 0-40 % (an estimate: its length is unknown), file listing 40-45 %, file reading 45-100 % (exact). The progress card is now one shared file (`lib/pagebar.js`) used by courses and Teams
- [x] 0.9.24: Teams is automatic like HTU: the Teams/SharePoint sites are normal `host_permissions` (no "turn on Teams" step; the popup shows a button only if a browser such as Firefox has not granted them). Fixes from the owner's first live run (53 files read): less lag (the page watcher looks at most every 2.5 s and checks a team once per visit, not on every redraw) and the history walk no longer ends early when the Teams tab is in the background
- [x] 0.9.25: the Teams copy (and Save) starts with the same HTU/Pearson context pack and student profile as the course and page copies, after the front-matter, controlled by the same "Include HTU/Pearson context" tick
- [x] 0.9.26: fix for the Shared-files stage hanging: PDF/Office parsing runs on the SharePoint page's own thread (pdf.js falls back to its fake worker there), so big files froze it. Now: files over 8 MB are listed but not parsed, each file has a 45 s time limit, the card names the file being opened ("File 12 of 53: name (13 MB)"), partial results are saved every 8 files, and the Teams tab gives up on a frame silent for 90 s, keeps what was read, and returns to Posts
- [x] 0.9.27: a meeting recording shared in a post is now seen: attachments are read from Teams' own `file-chiclet-<name>` markup (name, video type, where it lives, link kept only in local storage), the study file lists `Video: <name> (<place>) — not transcribed yet` and a `videos:` count, and the doubled "name + link" attachment junk is gone. Recordings live in the lecturer's OneDrive (`hatuniversity-my.sharepoint.com`), a host the reader does not have yet, so the transcript step is still open. The recon scrubber now strips hidden forms, sign-in tokens, share links and account names
- [x] 0.9.28: Teams recordings get a transcript. Probed on the real recording: the lecturer's page (`hatuniversity-my.sharepoint.com`, Stream) already shows the meeting's own transcript; its data call comes back as packed bytes, so the page script reads the panel the student would see (scrolling it like a person, all 128 of 128 rows of a 42-minute recording in 6 steps). New `content/stream.js` (answers only when asked), a service-worker step that opens the recording in a background tab, asks once and closes it (allowed host only, a sign-in page is reported), and one more host in `host_permissions`. The study file prints the transcript under the video with minute:second times and a `transcripts:` count. The transcript is Teams' own and rough for Arabic speech (written in English letters).
- [x] 0.9.29: the Shared walk no longer gives up after one look at the frame title (it keeps checking for up to 20 s), so the "blue folder" missing case and the 60 s wait are gone; the frame is polled every 1 s instead of 3 s. Pacing is unchanged (1.5 s between requests, the crawl rule).
- [ ] Live check in Chrome and Firefox of 0.9.28: a team with a recording; the permission prompt for the new host on update.
- [ ] Live test in Chrome and Firefox (the probe was a plain page fetch, not the extension itself)
- [ ] Assignments: open each assignment card and read its folders and files (never the student's own submission): needs an Assignments page sample
- [ ] Other channels of the team, and matching teams to Moodle courses in the semester planner
- [ ] Popup cancel button while a team walk runs (message exists: `teamsCancel`)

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
- [x] Store pictures: 5 screenshots 1280×800 + 440×280 tile in `docs/store/` (`npm run store-shots`)
- [x] Store upload zip: `npm run package` → `dist/courselens-<version>-chrome.zip` (checks icons, hosts, config sync); `activeTab` dropped again
- [x] STORE.md rewritten field by field for the dashboard; PRIVACY.md updated (permissions in plain words, contact link)
- [x] New logo: "bridge H" (two pillars joined by an arch) on the blue → indigo gradient; popup header uses it (`python tools/icon/make_icon.py`)
- [x] Free device testing guide (`docs/TESTING.md`: zip → Load unpacked)
- [x] Owner name/ID removed from tracked files (scrub list now in git-ignored `private/scrub_names.txt` or `HTU_SCRUB_NAMES`)
- [ ] Host PRIVACY.md publicly, pay the developer fee, upload and submit (owner) → see Phase 8
- [x] Click tests for every button (popup, Profile page, install page, SIS panel) — `tests/popup.test.js`, `tests/buttons.test.js`
- [x] Glass look for the popup and the SIS page buttons/panel (frosted, falls back to solid when the system asks for less transparency)
- [x] Short student guide (EN/AR) — `docs/STUDENT_GUIDE.md`
- [x] Feedback form; 5 pilot students — `extension/feedback/feedback.html` (mailto; replace with Google Form URL for wider pilots)

## Phase 3e: Semester planner
- [x] `lib/planner.js`: one Markdown file across every captured course: deadlines in date order (next 14 days / later / just passed), days left, unreadable dates listed, per-course P/M/D checklist and topics, stale-capture warning
- [x] Brief dates read day/month/year (Activity N submission, Submission/Issue date, formative window)
- [x] SIS pages the student copies are kept locally (`sis:<path>`, last copy per page) and included (e.g. timetable)
- [x] Planner prompt pack (`packs/semester-planner.md`): first reply = next 14 days, pressure points, this week's plan around the timetable; milestones P → M → D with a review buffer
- [x] Popup: "Copy semester plan for AI (N courses)" in the main card; "Download semester plan (.md)" under More options
- [ ] Add the planner to the MCP bridge (`get_semester_plan` tool)

## Phase 7 (future, not started): SIS registration assistant
Goal: the student gives a plan ("register courses 1, 2, 3, sections …") and the extension carries it out on the SIS.
This changes the SIS rule from read-only to acting on the student's behalf, so it needs the owner's explicit go-ahead and these limits:
- [ ] Owner decision recorded in AGENTS.md (SIS goes from read-only to "acts only on a confirmed plan")
- [ ] Plan preview: the student sees every course/section and clash before anything happens
- [ ] One confirmation per submit; never runs in the background or on a schedule; stop button
- [ ] Same human pace as the crawl (≥ 1.5 s between actions); no retry storms when registration opens
- [ ] Uses the student's own signed-in tab; never reads or stores the password or session cookie
- [ ] Record captures of the registration pages first (selectors in config, not hardcoded)

## Phase 8 (next): Pilot, then the store
Goal: 3–5 students use it for real for two weeks; fix what breaks; then submit to the Chrome Web Store.

**8a. Pilot on real devices (free, unpacked)**
- [ ] Owner runs the `docs/TESTING.md` checklist on a second device (Chrome or Brave), including SIS batch search and the Examiner prompt on a real course
- [ ] 3–5 pilot students from different majors install the zip; each does one full course + one SIS search
- [x] Feedback sends itself: popup opens bridge.mubx.dev/feedback.html, `feedback-worker/` emails each submission (live)
- [x] 0.9.31: popup redesign (site banner and colour, labelled action list), several AI chats in setup, "Rate CourseLens" link
- [ ] 0.9.31: try it in Brave on eLearning, Portal and Teams, then package and upload to the stores
- [ ] Collect: which step confused them, what the AI got wrong, briefs where the Criteria target missed or cut a criterion (send the brief PDF name, not the student's work)

**8b. Fix round (from the pilot)**
- [ ] Criteria parser: fix any brief layouts it misses (add each as a scrubbed sample + test)
- [ ] Prompt tuning: Examiner too soft / too harsh, first reply too long — adjust `htu-core.md`, bump its version in all 3 configs
- [ ] Error messages for anything a pilot user got stuck on

**8c. Privacy clean-up before anything goes public**
- [ ] Rewrite git history so commits use the GitHub no-reply email instead of the university email (needs a force push; do it before making the repo public, never after)
- [ ] Remove or generalise internal docs not meant for students (`docs/KICKOFF_PROMPTS.md`, owner notes)
- [ ] Final scan: no names, student numbers, emails, cookies or session keys in files or history

**8d. Store submission**
- [ ] Privacy policy at a public link (repo stays private → public GitHub Gist with `docs/PRIVACY.md`)
- [ ] Developer account + one-time fee (owner)
- [ ] `npm run package`, upload, fill the dashboard from `docs/STORE.md`, add `docs/store/*.png`
- [ ] First release **Unlisted** (link-only) for the pilot group; switch to **Public** after a clean week
- [ ] Release routine: bump version → `npm test` → `npm run package` → upload → note changes in the store listing

## Phase 8e: Every browser
- [x] Firefox build (`dist/courselens-<v>-firefox.zip`): event-page background with the same libraries, fixed add-on id `htu-bridge@htu-bridge`, `data_collection_permissions: none`, options as `options_ui`
- [x] Firefox page-context requests (`content.fetch`) so the crawl uses the student's own session there too
- [x] Popup asks to "Allow access to HTU sites" when Firefox has site access switched off
- [x] Transcript helper and MCP bridge installers register for Firefox (`allowed_extensions`, Mozilla registry key / folders) and for Brave/Edge on Mac/Linux
- [x] STORE.md: Chrome ($5), Firefox, Edge and Opera (free) step by step; TESTING.md: Firefox temporary load and free signed `.xpi`
- [ ] Run Mozilla's checker on the Firefox build: `npx web-ext lint --source-dir <unzipped firefox build>` (needs the owner's OK to download web-ext)
- [x] Firefox check (`npm run firefox-check`): installs the build into a throwaway Firefox Developer Edition profile, opens popup / Profile / helper setup, checks the extension API, HTU access, background replies, pack loading and the add-on id, with no extension errors (passes on Firefox 162)
- [x] Firefox Developer Edition permanent install from `.xpi` (TESTING.md); setup page shows the new logo and browser-neutral wording
- [x] Firefox export fixes (from a real export): PDFs read in the background page (pdf.js fails in Firefox content scripts), tutorial links fetched with `redirect=0`, assignment pages cleaned (Turnitin IDs, comment widgets, profile links, student file links, duplicate feedback/deadlines/files), image files flagged as unreadable
- [x] Onboarding: welcome guide (English/Arabic) opens after install; pick your AI chat and answer language; popup "Open <AI> and paste" button after every copy; "New here?" and "How to use" links; AI choice also on the Profile page; Firefox check covers the guide
- [x] After an update, a course captured by an older version is captured again on the next visit (popup says "older capture"); course-home names decoded (`&amp;`), picture labels named after the file and flagged, Turnitin error messages dropped; `dist/latest/` always holds the newest build
- [x] 0.9.8: reads Word/PowerPoint/Excel/text files and files attached to assignments and folders (never the student's own submissions); "Where you stand" table and closing instruction in the course file; prompt htu-core v0.6.0; fixes: course file carried other courses' notes, code indentation flattened, language saved as "en", interrupted capture stuck "running", tutor feedback read as a brief, single-page copy not cleaned, MCP criteria tool returned no criteria
- [x] 0.9.9: course files carry content, not links (front-matter source_url stays); progress bar with time left on the course page and in the popup; product landing page and privacy page in `site/` (open `site/index.html`; fill the STORE links in `site/site.js` when the store pages are approved)
- [x] 0.9.10: red brand colour everywhere, new logo (an H whose crossbar is a suspension bridge; source `extension/icons/logo.svg`), store pictures redone, landing page rebuilt around a real Networking course (`npm run site-shots` refreshes its popup pictures)
- [x] 0.9.11: landing page rebuilt with Vite (`npm run site:dev`, `site:build`): a 3D line bridge the course crosses as you scroll, a sideways tour of the real output file, English and Arabic, reduced-motion and no-WebGL fallbacks; privacy page restyled
- [x] 0.9.12: landing page loader with a real percentage (waits for fonts and the 3D scene, so nothing jumps), copy proofread in English and Arabic, Arabic time wording fixed, keyboard and resize fixes
- [x] 0.9.13: landing page hover pictures follow the row under the mouse while scrolling, so they no longer get stuck on screen
- [x] 0.9.14: Firefox review warnings fixed: minimum Firefox 140 (Android 142), feedback page script moved to a file, no innerHTML with built strings in popup, welcome and SIS panel; welcome says "red button"
- [x] Site SEO/GEO for bridge.mubx.dev: canonical, Open Graph + link preview picture, SoftwareApplication and FAQPage structured data, robots.txt, sitemap.xml, llms.txt; store pictures restyled to match the site
- [x] 0.9.15: link activities set to "Open" captured (`forceview=1`), PDFs read up to 150 pages with picture-only pages named, full tutor feedback and Turnitin % in "Where you stand", Firefox shows the real helper error
- [x] 0.9.16: lecture-video setup is a main step of the welcome guide (no longer "optional"); one click downloads the installer, which also installs Python on Windows; the setup page detects when it is done and starts transcripts itself
- [x] 0.9.17: one setup page (`extension/setup/`) replaces the welcome guide, Profile page and installer page: one question per screen (Enter moves on), a big Install button, then a settings list; correct download size
- [x] 0.9.18: setup questions slide and move on by themselves; smaller helper download with the same engine and model (~950 MB to ~750 MB on Windows, ~3 GB to ~850 MB on Linux)
- [x] 0.9.32: Firefox detected from the extension address (not `content.fetch`), refused file reads retry in the background page; videos uploaded to eLearning (`.mp4` etc.) are transcribed (background download, streamed to the helper); OpenDocument, RTF, HTML, EPUB and ZIP files read; course file updates after each transcript. Plan for the rest: `docs/READ-EVERYTHING.md`
- [x] 0.9.33: local picture reader: pictures, picture-only PDF pages and unreadable PDFs are read by EasyOCR (Arabic + English) in the helper after the capture; "Text read from pictures" in the course file; installers add it as an optional step (needs the helper setup run again)
- [x] 0.9.34: helper update prompt: the helper reports a version (HELPER_VERSION 2); after an extension update an older helper opens "Update your video reader" (same one-click installer), the popup keeps a reminder until done, and the fixed helper fills in videos and pictures of courses already captured. Students without the helper see nothing new
- [x] 0.9.35: from a live CRP course: picture-only slides are named and SmartArt words read, `captured_at` is when the course was read, late/overdue work is marked in "Where you stand", course-page videos are named, interrupted transcripts resume, a long transcript is no longer marked done, stopping one course leaves another running
- [x] 0.9.36: the course tab no longer freezes while PDFs are read (pdf.js worker) or crawls at a snail's pace when hidden; the helper runs at below-normal priority on a third of the cores, one heavy job at a time; long recordings are done in 3-minute pieces and resume; pictures are read beside the video on computers with 8+ threads; cut-off work resumes by itself and a file that stops it 3 times is skipped (needs the helper setup run again)
- [x] 0.9.37: the helper uses faster-whisper when it installs (about 2x quicker, under half the memory; openai-whisper stays as the fallback) and picks the `base` model on computers with 4 threads or under 6 GB (needs the helper setup run again)
- [x] 0.9.38: the helper times real pieces; two slow ones in a row move that computer to the `base` model and it remembers (needs the helper setup run again)
- [x] 0.9.39: a capture that failed is retried when the course is opened again; the popup says transcripts run on the student's computer
- [x] 0.10.0: the release of the 0.9.35-0.9.39 work above; versions follow MAJOR.MINOR.PATCH (features bump MINOR, fixes PATCH); Firefox smoke check updated for the multi-AI setup screen and passing
- [ ] Live test in Firefox while signed in: capture a course, SIS search, transcript helper (owner)
- [ ] Submit: Firefox (free), Edge (free), Opera (free), Chrome ($5)
- [ ] Safari: only if students ask (Mac + Xcode + US$99/year)

## Phase 9 (after launch): next features, in priority order
- [ ] Timetable builder: from the saved SIS sections `.txt`, list every clash-free combination locally (no AI needed), then hand the best ones to the AI
- [ ] Planner in the MCP bridge (`get_semester_plan`)
- [ ] Tailored exports for the main SIS pages (schedule, study plan, marks) from real scrubbed captures
- [ ] Arabic popup (UI strings in `_locales/`)
- [ ] Assignment and video page samples (Phase 0 leftover) + tests
- [ ] Optional signature check for remote config (Phase 5 leftover)
- [ ] Phase 7 registration assistant stays parked until the owner decides (see Phase 7 limits)

## Phase 6: Other universities (Moodle)
- [x] `lib/site.js`: HTU built in; other universities added by the student (address typed once, one site approved in the browser), reader registered for that origin by the service worker
- [x] Neutral `packs/generic-core.md` for non-HTU exports; HTU/Pearson packs only on HTU
- [x] HTU-only checks made generic (file reads, picture reader, video referer, link cleanup, page titles, error messages)
- [x] Zarqa and University of Jordan sample pages (`uni-pages/`) run through the extractor: course home, sections, activities (incl. folders) and sesskey found on both
- [x] Self-adapting reading: content area picked by checking text (not only fixed selectors), course outline rebuilt from activity links under headings, course index falls back to page links
- [ ] Try it live on a real non-HTU Moodle account (Zarqa) and fix what differs
- [ ] Course ids are not namespaced by site yet: two universities with the same course id would collide in the cache
- [ ] Per-university selector overrides (options page) and non-Vimeo video hosts (YouTube/Panopto/Kaltura transcripts)
- [ ] Landing page and README wording for "any Moodle university"
- [x] 0.13.0: YouTube and Panopto/Kaltura/Echo360/Zoom (public) transcripts; Google Drive (shared by link) transcripts; old .doc/.ppt/.xls rough text; password-protected PDF note; sign-out mid-crawl stops cleanly; long courses copy in parts
- [x] 0.14.0: "Save picture pages" (images + zip, no PyTorch needed); private Drive videos and Google Docs/Slides/Sheets via the student's own sign-in (optional permission); forum discussions (10 per forum); `unlimitedStorage`; files up to 200 MB
- [ ] Quiz questions: not read on purpose (opening an attempt starts a graded attempt)


## 0.16.0: reliability and weak laptops
- [x] Firefox reads PDF and Word files; a course opened in a background tab is read
- [x] One or two jobs at once by memory and threads; idle model unloaded on small laptops
- [x] Progress stored apart from the course pages
- [ ] A new page still rewrites the whole course
- [ ] Owner: check the progress bars on a real course in Chrome and Firefox
- [ ] Owner: decide on raising `HELPER_VERSION` so installed video readers update

## 0.16.1: honest progress
- [x] Copy for AI copies the whole course in one press
- [x] Missing videos are said plainly; slow steps are named; the page card follows any transcript pass
- [x] Video reader version 8 (students are asked to update); allowed extension IDs are kept on reinstall
- [x] Copies installed by hand say when a newer release is out
- [x] Old name removed from everything except installed IDs and folders
- [ ] Owner: retest Chrome after installing the video reader from that copy
- [ ] Owner: publish a release (README links to `courselens-*` files that do not exist yet)
- [x] Popup: one main action, extras under More options
- [x] Choose weeks: only ticked weeks are copied, saved and transcribed
- [x] One palette (the setup page's) for popup, SIS panel, page card and badge

## 0.16.2
- [x] Choose weeks; one main button in the popup
- [x] Soft light glass design; eLearning red, portal blue, Teams purple
- [x] Key words bold in popup and setup messages
- [x] University asked once, in setup

## 0.16.3
- [x] Another university: HTU buttons, Teams, rules and wording disappear by themselves

## 0.16.4
- [x] elearning.<uni>.edu.jo is recognised and added in one press; setup accepts the short name
- [ ] Owner: try it on a real non-HTU eLearning

## 0.16.5
- [x] Browser start: reminder on the icon for an old video reader or a newer hand-install release
- [x] Safety check written down (docs/SAFETY_CHECK.md)
- [ ] Owner: publish release v0.16.6; upload to both stores
- [x] Upgrade the bundled pdf.js to 4.2.67 or newer (0.16.6: 4.10.38)

## 0.16.7
- [x] Chrome store copies ask the store for an update at browser start and popup open
- [ ] Owner: upload 0.16.7

## 0.16.8
- [x] Helper installers use a private Python environment (fixes Linux "externally-managed-environment")
- [ ] Confirmed on a real Linux and a real Mac
- [ ] Owner: upload 0.16.8

## 0.17.0: transcript accuracy and new reader

- [x] Restore English terms, remove stuck repeats when the study file is built
- [x] Helper version 9: students with the helper are asked to run setup again
- [ ] helper-install CI job (Ubuntu, Arch, macOS) passes on GitHub
- [ ] Store upload
- [x] Popup says when an update is waiting, and when the reader is newer than the extension
- [x] Rounder, stronger glass in the popup and setup page
- [x] Safety note with readable installer source; guard tests for permissions, remote code and new addresses
- [ ] Owner: 2-step verification on Google, Mozilla and GitHub; Chrome "Verified CRX Uploads"

## 0.18.0: reliable Arabic extraction, Whisper-only Vimeo, opt-in test report

- [x] Disable Vimeo auto-captions (always Whisper); ignore legacy cached `vimeo-captions` in helper and background
- [x] Helper version 10: `ocr_pdf()` detects garbled Arabic font encoding instead of short-circuiting on character count
- [x] Detect garbled Arabic PDFs in `pdf.js` and route them to EasyOCR in `ocr.js`; replace raw garbled text once OCR runs and warn loudly otherwise
- [x] Criteria target merges duplicate brief tables, rejects non-Pearson verbs, trims `Final Assignment - -` bleed, and parses `DD-Mon-YYYY` dates
- [x] Strip Moodle forum discussion index tables and chrome (`Display mode`, `Permalink Reply`, `Top of Form`, `&nbsp;`)
- [x] Temporary opt-in count-only test report button in popup, pre-filling `courselens.mubx.dev/feedback#report=` for user review (no automatic send, no private data) — removed in 0.19.0 after the transcriber stability check
- [x] Sanitized end-to-end scenario tests (`tests/repro-scenarios.test.js`; `tests/test-report.test.js` removed with the feature in 0.19.0)
- [x] Popup counts cached `vimeo-captions` as missing (same rule as the service worker), so the "missing video" retry re-runs Whisper on the bad transcripts already saved on the student's computer instead of copying the garbage again
- [x] Quiz attempt status is read from the quiz page (attempts table, Status row, "submitted for grading" sentences); a captured quiz with no readable status shows "not captured — verify in eLearning", never a bare `-` that an AI reads as "not submitted"
- [x] Brief submission date: labels Submission Date / Due date / Deadline / Closing date / Date and formats `02-Jan-2027`, `2nd January 2027`, `January 5, 2027`, `dd/mm/yyyy`
- [x] A brief saying "BTEC Unit ID: Not applicable" (or "not a BTEC unit") drops the Pearson criteria pack, softens the BTEC wording in the HTU pack, and adds a Grading note: grade against the brief only
- [x] Criteria merge ignores case and punctuation, so the same brief captured as both a page and a PDF merges into one table
- [x] Sharing note when a course includes forum pages (classmates' posts and names) — separate from the data-quality warning
- [x] htu-core v0.7.1: the AI is told to ignore any `vimeo-captions` block entirely
- [x] htu-core v0.7.2: one `Data check` step before every reply, so the AI acts on the bundle's quality, grading, hand-in and sharing notes uniformly for every course
- [x] Uniform QA self-check (`qualityCheck` in `lib/bundle.js`): the same rules drive the bundle's data-quality banner and the count-only test report; bad cached Vimeo captions are discarded from the bundle itself and never printed
- [x] Real Moodle quiz attempts tables (`| Attempt | State | Grade | ... |` and `| State | Grade / 4.00 | Review |`) are parsed including glued `FinishedSubmitted` badges and the grade column
- [x] Signed Declaration Form check and brief submission dates work on non-BTEC briefs (no P1/M1 criteria table needed)
- [x] `garbledNote` added to `lib/filetext.js` PDF header (same as `content/crawl.js`), so garbled pages are routed to EasyOCR in both readers
- [x] Planner popup test no longer rots (hard-coded past deadline replaced with a far-future date)

## 0.19.0: production cleanup — temporary test report removed

- [x] Transcriber stability check per `docs/TRANSCRIPT_STABILITY_TEST.md`: helper v10 in all three places, 128 cached transcripts all `whisper:small`, 0 `vimeo-captions` in cache or bundles, 0 garbled/phonetic texts, bundles carry real transcript headers and clean quiz status
- [x] Owner confirmed: temporary test report removed — `#testCard` and its handlers gone from the popup, `extension/lib/test-report.js` and `tests/test-report.test.js` deleted, `#prefillNote` and the `#report=` hash prefill removed from the feedback page
- [x] `qualityCheck` / `submissionState` in `lib/bundle.js` stay: the permanent QA self-check behind every bundle's data-quality banner
- [x] Version bumped for both stores (Chrome zip and Firefox zip are built from the same manifest)

## 0.19.1: skipped videos and clear failure reasons

- [x] A video or audio file posted as a resource is listed as a video and transcribed (it was tagged "not readable")
- [x] A failed video shows its name, reason and fix in the popup, and the reason in the course file; kept under `txerr:<videoId>`
- [x] Helper passes on the yt-dlp error line (private, removed, sign-in)
- [x] Saving as a file says to wait for the download and what `.crdownload` means
- [x] The save after reading no longer overwrites what a running video pass wrote

## 0.19.2: one bad video no longer stops the rest (helper v11)

- [x] A 404 or 403 on one video is that video's failure, not a missing helper
- [x] Real yt-dlp lines (private, sign-in) match their own message, not "helper broken"; advice is in plain words
- [x] The course file says why videos are missing: still being done (N of M), stopped, or the reader could not run
- [x] YouTube captions in the video's own language are preferred over a translated track
- [x] Broken characters are dropped from transcripts; more brief command verbs get a Verb cell
- [x] Helper version 11: students run the helper setup again to get download reasons

## 0.20.0: a quiet Support link

- [x] "Support" in the popup footer unfolds one line: tip on PayPal, or CliQ as a backup. No popup, no reminder
- [x] Privacy policy (docs and site) says payments happen on PayPal or the bank app, never in the extension

## 0.20.1: review fixes and a reason on the update notice

- [x] A PDF with one broken page keeps its clean pages when OCR reads the broken one
- [x] A quiz result is kept when the attempts table ends with a row that has no state
- [x] Only a labelled deadline is reported, not any "Date:" on the brief
- [x] A media file the reader cannot handle is listed as not readable instead of disappearing
- [x] The finished course file no longer says videos are still being turned into text
- [x] Saving a page or finishing the reading no longer overwrites what the video pass wrote
- [x] Deleting a course deletes its stored video failure reasons
- [x] The update screen (English and Arabic) and the popup say why the video reader needs updating

## 0.21.0: Copy this page, anywhere

- [x] "Copy this page" on any website, with no new permission (`activeTab`); selected text only, if something is selected
- [x] On a YouTube video the reader writes what is said; press again to get it

## 0.22.0: a calmer popup

- [x] Flat, readable look; one filled button per screen; Portal and Teams side by side
- [x] Course and page tools are hidden on other websites
- [x] The progress bar shows while a course is read

## 0.22.1: wording and two screens

- [x] The footer link says "Tip", so it is not read as technical support
- [x] "Use CourseLens here" stays the main button on a new university; after copying only one filled button

## 0.23.0: Apple-style look

- [x] Popup, setup page, picture-pages page and portal panels share one Apple-style look; no behaviour changed

## 0.23.1: one colour per platform

- [x] The whole screen is tinted red (eLearning), blue (Portal) or purple (Teams), not only the main button

## 0.24.0: students can fix video problems themselves

- [x] Each video problem shows numbered steps and one button (Try again, Set up the video reader, Refresh the page)
- [x] Videos with the same problem share one card; all of them are listed
- [x] A network hiccup is retried once by itself

## 0.24.1: review fixes and the 3D eye everywhere

- [x] Store pictures, link preview, icons and the site logo use the 3D eye
- [x] A helper that never sends progress is stopped after an hour
- [x] Copy this page leaves out what the site hides with CSS
- [x] Brief reading: BTEC, Declaration Form and criteria wording are read more carefully
- [x] A PDF page OCR could not read keeps its warning
- [x] A failed web video keeps its record for the course export

## 0.24.2: two fixes to 0.24.1

- [x] "Do not submit without a signed Declaration Form" shows the hand-in check again
- [x] A failed web video can be retried after the browser stopped the extension worker
- [x] Landing-page popup and setup pictures show the new eye

## 0.24.3: four more review fixes

- [x] "Final Assignment" inside a criterion no longer cuts it short
- [x] A PDF page OCR did not read is kept, with a warning
- [x] "Not required to sign" no longer shows the hand-in check
- [x] The silent-video steps no longer promise a link in the file

## 0.24.4: OCR coverage without a page list

- [x] A PDF is replaced by OCR only when every page of it came back

## 0.24.5: brief wording

- [x] A criterion may end with "Final Assignment"
- [x] The hand-in check needs wording that obliges; an optional form does not show it

## 0.24.6: permission is not a duty

- [x] "Allowed to sign" no longer shows the hand-in check

## 0.24.7: review fixes

- [x] Stop during a retry pause starts no new helper session
- [x] A late helper reply keeps the deadline of a pending transcript
- [x] A private Drive video says to allow Google Drive
- [x] Hand-in check and bold submission dates in briefs

## 0.24.8: star and coffee

- [x] Popup: "Help keep CourseLens free", a GitHub star button, then Buy me a coffee (PayPal and CliQ open under it)
- [x] Setup: the same ask, smaller, on the last screen
- [x] Popup and setup use the website's fonts, shipped in the extension

## 0.25.0: review fixes (and the minor number the 0.24.8 button called for)

- [x] A pending transcript gets a full first-progress deadline after an earlier reply
- [x] The hand-in check carries the form's name across a semicolon
- [x] The Arabic verb "أدرس" is no longer turned into "address"

## 0.26.2: the student starts the reading
- [x] Opening a course or a Teams channel only shows a card with Start / Continue; nothing is read before the press
- [x] The card has Stop while pages or videos are being read; a stopped capture never restarts by itself
- [x] The video reader update page opens once per needed reader version, not after every extension update
- [ ] Check the card on a real course page and a real Teams channel
