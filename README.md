# HTU Bridge

A Chrome extension that lets HTU students give **their own AI** (Claude, ChatGPT, OpenCode, ...) access to the login-protected HTU eLearning content, with HTU + Pearson context attached automatically, so they never re-explain the context.

- Not a chatbot. No AI backend. No AI cost.
- Runs inside the student's own logged-in browser session. Never touches passwords/cookies.
- Output: clean Markdown bundle = context pack + course content.

## Quick start (building with OpenCode)
1. `cd htu-bridge && opencode`
2. OpenCode reads `AGENTS.md` automatically.
3. Paste the first prompt from `docs/KICKOFF_PROMPTS.md`.
4. Put sample HTML pages in `samples/` (remove personal info first).

## Try the extension now
1. The manifest is already set to `https://elearning.htu.edu.jo/*` (Moodle).
2. Chrome -> `chrome://extensions` -> Developer mode -> Load unpacked -> select `extension/`.
3. Open an eLearning page, click the extension, press "Copy for AI". PDFs are inlined as text into the bundle automatically (pdf.js runs locally).
4. Open a course home page (`/course/view.php?id=...`): the crawl starts automatically once the
   page opens (config `auto.crawl_on_course_open`), walks every activity one at a time (>=1.5 s
   apart, cancellable), then runs the local transcript pass. **Course bundle (.md)** is one
   Markdown file with the pack, every page, and the lecture transcripts; **Video list (.txt)**
   stays compatible with `tools/transcripts/transcribe.py`.
5. Transcripts need the one-time local helper — see **Transcripts** below.
6. **Transcripts (.md)** under the crawl buttons exports only the lecture transcripts
   (the checkboxes above it pick which videos); **Course bundle (.md)** exports everything.

## Transcripts (local helper)
Vimeo captions are missing on HTU lectures, so the extension asks a local host for the spoken
text. It runs **your** `yt-dlp` + `Whisper`; nothing is uploaded, no keys, no cost.

1. `python --version` (3.9+), `python -m yt_dlp --version`, `python -c "import whisper"` must work.
2. Load the extension, copy its ID from `chrome://extensions`.
3. (Optional, recommended) Open the popup → **Transcript helper setup…** → it shows exactly what will be installed (Python packages, ffmpeg, native host) and downloads the right installer for your OS. You run it once; nothing auto-installs.
4. Reload the extension and re-crawl a course. First run downloads the Whisper model;
   transcripts are cached in `tools/transcriber/cache/` so re-crawls are instant.
5. `python tools\transcriber\selftest.py ping` checks the host without Chrome (or use the
   **Check my installation** button on the setup page).

Model is `small` by default; set `HTU_WHISPER_MODEL=base` (faster) or `medium` (better) in the
environment before Chrome starts. Whisper detects the spoken language, so Arabic lectures come out
in Arabic; `medium` is noticeably better for Arabic if you can wait.

## SIS course list (sis.htu.edu.jo)
On any SIS page (`sis.htu.edu.jo`) a **Copy page for AI** button floats bottom-right (on the course search it is **Copy course list for AI** with a clean table). The popup's big button does the same.
Run any search on the portal page yourself, then click it: the visible results table (course, section,
hours, instructor, time/room, prerequisites) is copied as Markdown. Paste it into your AI to plan your
semester. The extension is read-only here: it never fills, clicks or submits anything.

## If something fails
Every error says what broke and how to fix it; hovering the status line or progress line shows the raw message for bug reports.

| You see | Fix |
|---|---|
| Transcript helper not installed | `powershell -ExecutionPolicy Bypass -File tools\transcriber\install.ps1 -ExtensionId <extension-id>`, then reload the extension |
| Transcript helper is broken | `python tools\transcriber\selftest.py ping`; if that fails, `pip install -U yt-dlp openai-whisper` and check `ffmpeg` is on PATH |
| Session expired / HTTP 401/403 | Sign in at elearning.htu.edu.jo again, open the course, press Re-crawl |
| Page not found (404) | The activity is hidden or moved — tell your lecturer the link is broken |
| HTTP 5xx | eLearning is down — wait and press Resume; persistent = HTU IT |
| Cannot reach elearning.htu.edu.jo | Check connection/VPN; confirm the site opens in a normal tab |
| Storage full | Browser storage is full (crawls + transcripts share ~10 MB): clear this extension's site data at `chrome://extensions` |
| No speech was detected | Nothing to transcribe for that video; its link stays in the bundle |

## Live preview while you edit
`npm run dev` → http://localhost:8321/ serves the popup and options pages with a stubbed
`chrome.*` API (fake crawl with transcripts, fake stored bundle). Saving any file in `extension/`
reloads the tab automatically. The real extension still needs `chrome://extensions` reload for
content-script/manifest changes.

## Tests
`npm install` then `npm test` (Node + jsdom against the sanitized pages in `samples/`).

## Existing prototype
`tools/transcripts/` holds the owner's working Python scripts (course extraction + video transcription). See its README.

## Docs
- `docs/PLAN.md` product plan
- `docs/ARCHITECTURE.md` architecture and decisions
- `docs/PHASES.md` build phases with task checklists
- `docs/RISKS.md` risks and rules
- `docs/KICKOFF_PROMPTS.md` prompts to paste into OpenCode, one per phase
