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
4. On a course home page (`/course/view.php?id=...`) press **Crawl course**: it walks every activity
   one at a time (>=1.5 s apart, cancellable), then **Course bundle (.md)** and **Video list (.txt)**
   export the whole course. Progress is stored locally and survives closing the popup.
5. Tests: `npm install` then `npm test` (Node + jsdom against the sanitized pages in `samples/`).

## Existing prototype
`tools/transcripts/` holds the owner's working Python scripts (course extraction + video transcription). See its README.

## Docs
- `docs/PLAN.md` product plan
- `docs/ARCHITECTURE.md` architecture and decisions
- `docs/PHASES.md` build phases with task checklists
- `docs/RISKS.md` risks and rules
- `docs/KICKOFF_PROMPTS.md` prompts to paste into OpenCode, one per phase
