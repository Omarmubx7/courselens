# Privacy Policy — HTU Bridge

Effective: 2026-12-05 · Contact: (repository issue tracker)

HTU Bridge ("the extension") helps HTU students export content they can already see on `elearning.htu.edu.jo` and `sis.htu.edu.jo` into Markdown for study with their own AI tools. **It collects nothing.**

## What the extension accesses, and why
- **Your eLearning course pages** (`https://elearning.htu.edu.jo/*`) — only when you open or crawl them, in your own logged-in browser. Read locally; nothing is sent anywhere.
- **Your SIS course list page** (`https://sis.htu.edu.jo/Classes.aspx`) — read-only, to copy course/section data to your clipboard. Nothing is filled in, submitted or changed.
- **Your browser storage** — crawled pages, transcripts (Whisper), the bundle cache and your profile (major/courses/language) are stored locally in `chrome.storage.local` / `chrome.storage.sync` on your device only. Nothing is synced to any developer server, because there is none.
- **Video audio** (only if you install the optional transcript helper): the extension asks the local helper to transcribe a lecture you opened; the helper downloads that video's audio from Vimeo and runs Whisper **on your machine**. Audio never leaves your computer and is deleted after transcription; the transcript text is stored locally.

## What the extension never does
- No analytics, no telemetry, no crash reporting, no ads, no tracking.
- No accounts, no sign-in, no server of its own.
- No cookies or credentials are read, stored or transmitted at any time. The extension never touches your session; the browser attaches it automatically because you are already signed in.
- No data is shared with the developer or any third party. The bundled "context pack" is static text shipped inside the extension.
- Remote configuration/updates are not in this version; the next update ships through the Chrome Web Store like any other extension.

## Your controls
- Delete everything the extension stored: `chrome://extensions` → HTU Bridge → site data → remove, or clear chrome.storage for the extension; delete `tools/transcriber/cache/` for cached transcripts.
- Removing the extension deletes its storage with it.
- The optional transcript helper registers a native messaging host; remove it with `tools/transcriber/uninstall.ps1` (or `uninstall.sh`) and the extension's install page documents the same steps.

## Students under 18
HTU Bridge does not knowingly collect any data from anyone; it only renders data that is already on the student's own screen locally. Parents/guardians can remove the extension at any time as above.

## Arabic summary
امتداد HTU Bridge لا يجمع أي بيانات. يعمل داخل متصفحك فقط، يستخدم جلسة تسجيل الدخول الخاصة بك كما هي، ويخزّن كل شيء محليًا على جهازك. لا يرسل أي شيء إلى أي خادم. يمكنك حذف كل ما خزّنه الامتداد من chrome://extensions في أي وقت.

## Changes
Changes to this policy ship with the extension; the version shown in `manifest.json` identifies which policy applies.
