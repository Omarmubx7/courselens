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
3. Open an eLearning page, click the extension, press "Copy for AI".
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
3. `powershell -ExecutionPolicy Bypass -File tools\transcriber\install.ps1 -ExtensionId <id>`
4. Reload the extension and re-crawl a course. First run downloads the Whisper model;
   transcripts are cached in `tools/transcriber/cache/` so re-crawls are instant.
5. `python tools\transcriber\selftest.py ping` checks the host without Chrome.

Model is `small` by default; set `HTU_WHISPER_MODEL=base` (faster) or `medium` (better) in the
environment before Chrome starts. Whisper detects the spoken language, so Arabic lectures come out
in Arabic; `medium` is noticeably better for Arabic if you can wait.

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
