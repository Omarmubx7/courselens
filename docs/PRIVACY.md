# Privacy Policy — CourseLens

Effective: 2026-12-21 · Contact: the support email on the add-on's store page

CourseLens ("the extension") helps students export content they can already see on their university's Moodle eLearning (and, for HTU students, SIS and Teams) into Markdown for study with their own AI tools. **It collects nothing.**

## What the extension accesses, and why
- **Your eLearning course pages** (`https://elearning.htu.edu.jo/*`) — only when you open or crawl them, in your own logged-in browser, including the course files on them (PDF, Word, PowerPoint, Excel, text). Files you submitted yourself are never opened. Read locally; nothing is sent anywhere.
- **SIS pages you open** (`https://sis.htu.edu.jo/`, e.g. course list, schedule, study plan) — read-only, copied to your clipboard only when you click; the last copy of each page is kept in the extension's local storage so the semester planner can include it (your timetable, for example). The only form it sends is the SIS course search, when you ask it to look up several course numbers; it never registers, drops or changes anything, and the login page is never read.
- **Microsoft Teams** (`teams.microsoft.com`, `teams.cloud.microsoft`, HTU's SharePoint `hatuniversity.sharepoint.com` for the Shared tab, and the lecturer's recording page `hatuniversity-my.sharepoint.com`) — read-only, like the HTU sites. On the class team channel you open (and only there), the extension reads the posts and replies on your screen (which include your lecturers' and classmates' names) and the files of the team's SharePoint site that belong to the class (the channel's own folder, "Class Files" with the assignment files, and "Class Materials"), including the text inside PDF, Word, PowerPoint, Excel and text files. It never opens "Student Work" (students' own submissions) or any other library, and it does not play or transcribe videos yet. It keeps them in local storage and copies them only when you click. It never posts, replies, reacts, uploads or opens chats. "Turn off Teams" in the popup removes the access again.
- **Your browser storage** — crawled pages, transcripts (Whisper), the bundle cache, saved SIS pages and the SIS section search results, and your profile (name/major/courses/language) are stored locally in the extension's local storage on your device. Only the small profile (name/major/courses/language/AI choice) uses the browser's own sync storage, so it follows you only if you turned on Chrome or Firefox sync yourself. Nothing is sent to any developer server, because there is none.
- **Videos and pictures** (only if you install the video reader): a helper on your computer gets a lecture's captions or audio from where the video is hosted (for example Vimeo, YouTube or Google Drive) and turns speech into text **on your machine**; it also reads text inside pictures. Installing it downloads its programs and speech models from the internet (on Windows it also installs Python if it is missing). Downloaded audio is deleted after transcription and your course content is not uploaded; the text is stored locally.
- **Another university**: CourseLens reads another Moodle site only after you press to allow that one site in your browser. It then works there as on HTU, without the HTU study rules.
- **Google Docs and Drive** linked in a course: only if you allow it, read with your own Google sign-in, and kept on your computer.

- **Any other website**: Copy this page: on any website, only when you press the button, CourseLens reads the page you are on (or just the text you selected) and puts it on your clipboard. On YouTube the video reader on your computer can also write what is said. Nothing is sent to us.

## What the extension never does
- No analytics, no telemetry, no crash reporting, no ads, no tracking.
- Supporting CourseLens is optional: payments happen on PayPal (or in your own bank app for CliQ), never in the extension.
- No accounts, no sign-in, no server of its own.
- The optional feedback form (courselens.mubx.dev/feedback) sends only what you type, plus the extension version, to the developer's email through Cloudflare when you press Send.
- No cookies or credentials are read, stored or transmitted at any time. The extension never touches your session; the browser attaches it automatically because you are already signed in.
- No data is shared with the developer or any third party. The bundled "context pack" is static text shipped inside the extension.
- No remote code and no remote configuration: the settings the extension reads are bundled inside it. Updates ship through the browser's add-on store like any other extension.
- No AI is built in. The extension never sends your course content to an AI or anywhere else; you choose where to paste it.

## Permissions in plain words
- `storage` and `unlimitedStorage`: keep your captured courses on your computer, even large ones.
- `scripting`: start a capture in an eLearning tab that was already open, using only the extension's own files.
- `activeTab`: when you click the CourseLens icon, see the current tab's address, to recognise your university's eLearning.
- `nativeMessaging`: talk to the transcript helper on your own computer.
- Access to `elearning.htu.edu.jo` and `sis.htu.edu.jo`. No other website is allowed until you approve it, except Microsoft Teams (`teams.microsoft.com`, `teams.cloud.microsoft`) HTU's SharePoint (`hatuniversity.sharepoint.com`) and the page of a meeting recording a lecturer shared in that team (`hatuniversity-my.sharepoint.com`), read-only, on the class team you open. For a recording, the extension opens that page in a background tab of your own browser, reads the transcript Microsoft already made (the text panel you would see), and closes the tab. It does not download the video or read any token or cookie.

## Your controls
- Delete everything the extension stored: remove the extension (Chrome: `chrome://extensions`; Firefox: `about:addons`), which deletes its storage; delete `tools/transcriber/cache/` for cached transcripts.
- Removing the extension deletes its storage with it.
- The transcript helper registers a native messaging host; remove it with `tools/transcriber/uninstall.ps1` (or `uninstall.sh`) and the extension's install page documents the same steps.

## Students under 18
CourseLens does not knowingly collect any data from anyone; it only renders data that is already on the student's own screen locally. Parents/guardians can remove the extension at any time as above.

## Arabic summary
امتداد CourseLens لا يجمع أي بيانات. يعمل داخل متصفحك فقط، يستخدم جلسة تسجيل الدخول الخاصة بك كما هي، ويخزّن كل شيء محليًا على جهازك. لا يرسل أي شيء إلى أي خادم. يمكنك حذف كل ما خزّنه الامتداد بإزالة الامتداد من صفحة الإضافات في متصفحك في أي وقت.

## Changes
Changes to this policy ship with the extension; the version shown in `manifest.json` identifies which policy applies.

## Debug log

Off unless you tick **Record a debug log** in the popup. It records what CourseLens did (events, timings, errors, browser version, web addresses without their private parts), never page text, titles, cookies or passwords. It stays in your browser until you save the file yourself, and **Clear debug log** deletes it.

## Version check (copies installed by hand)

Only a copy installed by hand (not from a browser store) asks `api.github.com`, at most once a day, for the newest CourseLens version number. Nothing about you or your courses is sent; GitHub sees your IP address, as with any web request.
