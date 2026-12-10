# Privacy Policy — HTU Bridge

Effective: 2026-12-07 · Contact: the support email on the add-on's store page

HTU Bridge ("the extension") helps HTU students export content they can already see on `elearning.htu.edu.jo` and `sis.htu.edu.jo` into Markdown for study with their own AI tools. **It collects nothing.**

## What the extension accesses, and why
- **Your eLearning course pages** (`https://elearning.htu.edu.jo/*`) — only when you open or crawl them, in your own logged-in browser, including the course files on them (PDF, Word, PowerPoint, Excel, text). Files you submitted yourself are never opened. Read locally; nothing is sent anywhere.
- **SIS pages you open** (`https://sis.htu.edu.jo/`, e.g. course list, schedule, study plan) — read-only, copied to your clipboard only when you click; the last copy of each page is kept in the extension's local storage so the semester planner can include it (your timetable, for example). The only form it sends is the SIS course search, when you ask it to look up several course numbers; it never registers, drops or changes anything, and the login page is never read.
- **Your browser storage** — crawled pages, transcripts (Whisper), the bundle cache, saved SIS pages and the SIS section search results, and your profile (major/courses/language) are stored locally in the extension's local storage on your device. Only the small profile (major/courses/language/AI choice) uses the browser's own sync storage, so it follows you only if you turned on Chrome or Firefox sync yourself. Nothing is sent to any developer server, because there is none.
- **Video audio** (only if you install the optional transcript helper): the extension asks the local helper to transcribe a lecture you opened; the helper downloads that video's audio from Vimeo and runs Whisper **on your machine**. Audio never leaves your computer and is deleted after transcription; the transcript text is stored locally.

## What the extension never does
- No analytics, no telemetry, no crash reporting, no ads, no tracking.
- No accounts, no sign-in, no server of its own.
- No cookies or credentials are read, stored or transmitted at any time. The extension never touches your session; the browser attaches it automatically because you are already signed in.
- No data is shared with the developer or any third party. The bundled "context pack" is static text shipped inside the extension.
- No remote code and no remote configuration: the settings the extension reads are bundled inside it. Updates ship through the browser's add-on store like any other extension.
- No AI is built in. The extension never sends your course content to an AI or anywhere else; you choose where to paste it.

## Permissions in plain words
- `storage`: keep your captured courses on your computer.
- `scripting`: start a capture in an HTU eLearning tab that was already open, using only the extension's own files.
- `nativeMessaging`: talk to the optional transcript helper on your own computer.
- Access to `elearning.htu.edu.jo` and `sis.htu.edu.jo` only. No other website.

## Your controls
- Delete everything the extension stored: remove the extension (Chrome: `chrome://extensions`; Firefox: `about:addons`), which deletes its storage; delete `tools/transcriber/cache/` for cached transcripts.
- Removing the extension deletes its storage with it.
- The optional transcript helper registers a native messaging host; remove it with `tools/transcriber/uninstall.ps1` (or `uninstall.sh`) and the extension's install page documents the same steps.

## Students under 18
HTU Bridge does not knowingly collect any data from anyone; it only renders data that is already on the student's own screen locally. Parents/guardians can remove the extension at any time as above.

## Arabic summary
امتداد HTU Bridge لا يجمع أي بيانات. يعمل داخل متصفحك فقط، يستخدم جلسة تسجيل الدخول الخاصة بك كما هي، ويخزّن كل شيء محليًا على جهازك. لا يرسل أي شيء إلى أي خادم. يمكنك حذف كل ما خزّنه الامتداد بإزالة الامتداد من صفحة الإضافات في متصفحك في أي وقت.

## Changes
Changes to this policy ship with the extension; the version shown in `manifest.json` identifies which policy applies.
