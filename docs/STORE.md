# Store listings — HTU Bridge

## Which store, which file, what it costs
`npm run package` builds both files in `dist/`.

| Store | Covers | File to upload | Cost |
|---|---|---|---|
| Chrome Web Store | Chrome, Brave, Vivaldi, Arc, Opera* | `htu-bridge-<v>-chrome.zip` | US$5 once |
| Firefox Add-ons (addons.mozilla.org) | Firefox (desktop) | `htu-bridge-<v>-firefox.zip` | **Free** |
| Microsoft Edge Add-ons | Edge | `htu-bridge-<v>-chrome.zip` | **Free** |
| Opera add-ons | Opera, Opera GX | `htu-bridge-<v>-chrome.zip` | **Free** |
| Safari (Mac App Store) | Safari | needs converting with Xcode on a Mac | US$99 / year (Apple) — later |

\* Brave, Vivaldi, Arc and Opera can all install straight from the Chrome Web Store. Edge can too, but its own store is free.

Every store uses the same texts below (name, descriptions, screenshots, privacy answers). Store-specific notes are at the end.

## Chrome Web Store
Copy each block into the matching field of the Chrome Web Store Developer Dashboard.

## Store listing tab

**Name**: HTU Bridge
**Category**: Education
**Language**: English (add Arabic as a second listing language if you want; text below)

### Short description (max 132 characters)
Turn your HTU eLearning course into one study file for your own AI: lectures, PDFs, briefs and criteria. Local only, nothing uploaded.

### Full description
HTU Bridge is a free study tool for HTU students. It turns the course content you can already see into one clean file that you paste into the AI chat you already use.

HOW IT WORKS
1. Sign in to HTU eLearning and open a course.
2. HTU Bridge reads every lecture page, PDF, assignment brief and video link, one page at a time.
3. Press "Copy course for AI" and paste it into your AI.

WHAT YOU GET
• Your whole course in one file, in week order, with the text of PDF, Word, PowerPoint and Excel files included.
• A "where you stand" table: what you handed in, grades and tutor feedback.
• Every Pass / Merit / Distinction criterion from your assignment briefs, in one table at the top.
• A built-in study prompt: your AI acts as a coach that plans every criterion with you, and as a strict examiner that checks your draft against the brief, criterion by criterion.
• Lecture video transcripts (uses a free one-time helper that runs on your own computer).
• Semester planner: every deadline from all your courses in date order, with days left.
• SIS helper: copy any SIS page (schedule, study plan, marks) for your AI, and look up the offered sections for a list of course numbers in one go, so your AI can help you build a timetable.

STUDY AID, NOT A CHEAT TOOL
The prompt tells the AI to explain, plan, quiz and give feedback, and never to write work you will submit for a grade.

PRIVATE BY DESIGN
• No account, no server, no analytics, no ads.
• Never reads, stores or sends your password or session cookies. It works inside your own signed-in browser.
• Everything is saved in your browser on your computer. Nothing is uploaded.
• Works only on elearning.htu.edu.jo and sis.htu.edu.jo.
• Read-only on the SIS: it never registers, drops or changes anything.

Not affiliated with or endorsed by HTU, Moodle, Pearson or Vimeo. AI answers can be wrong: always check them against your course material.

### Arabic summary (optional second language)
HTU Bridge أداة دراسة مجانية لطلاب جامعة الحسين التقنية. تحوّل محتوى مساقك على eLearning (المحاضرات، ملفات PDF، وصف الواجب ومعايير Pass / Merit / Distinction) إلى ملف واحد تلصقه في أداة الذكاء الاصطناعي التي تستخدمها. لا تقرأ كلمة المرور ولا ترسل أي بيانات؛ كل شيء يبقى على جهازك. وعلى نظام SIS تقرأ فقط ولا تسجّل أي مساق.

### Pictures (in `docs/store/`, made by `node tools/store/shots.js`)
| Field | File |
|---|---|
| Screenshots (1280×800, upload in this order) | `1-course-ready.png`, `2-criteria-examiner.png`, `3-sis-sections.png`, `4-semester-plan.png`, `5-private.png` |
| Small promo tile (440×280) | `tile-440x280.png` |
| Store icon (128×128) | `extension/icons/icon128.png` |

### Links
- Homepage: https://github.com/Omarmubx7/htu-bridge
- Support: https://github.com/Omarmubx7/htu-bridge/issues
- Privacy policy: the public URL of `docs/PRIVACY.md` (see "Host the privacy policy" below)

## Privacy practices tab

### Single purpose
Help HTU students study by exporting the course content they can already see on HTU eLearning and the HTU SIS as Markdown for the AI assistant they choose, with an HTU/Pearson study prompt attached.

### Permission justifications
| Permission | Justification |
|---|---|
| `storage` | Saves captured course pages, the assembled study file, transcripts, saved SIS pages and the student's profile (name, major, courses, language) on the device, so the popup opens instantly. Nothing is sent anywhere. |
| `scripting` | If a course tab was open before the extension was installed or updated, the popup injects the extension's own bundled content scripts into that HTU eLearning tab so the capture can start without a reload. Only files packaged in the extension; only on elearning.htu.edu.jo, and on Teams/SharePoint only for the sites listed below (the Teams reader is registered with `scripting.registerContentScripts` for exactly those sites). |
| `nativeMessaging` | Transcript helper the student installs from the extension's setup page. It turns lecture audio into text on the student's own computer. Talks only to the host `com.htu.bridge.transcriber` (and, if the student enables it, the local read-only MCP bridge). Everything except lecture-video text works without it. |
| Host `https://elearning.htu.edu.jo/*` | Reads the student's own course pages (in their signed-in browser) to build the study file. One page at a time, at least 1.5 s apart, started by the student. |
| Hosts `https://teams.microsoft.com/*`, `https://teams.cloud.microsoft/*`, `https://hatuniversity.sharepoint.com/*`, `https://hatuniversity-my.sharepoint.com/*` | Granted at install, like the HTU sites, so class teams are read automatically (the owner asked for no manual step). The extension reads, read-only, the Teams channel the student has open (posts and replies on screen) and the files of that team's SharePoint site (the channel's folder, Class Files with the assignment files, Class Materials), read through SharePoint's own file address in the student's own session, one request every 1.5 s. Never opens the Student Work library (students' submissions) or any library not on that list. Copied only when the student clicks; stored locally. Never posts, replies, reacts or uploads; never reads cookies or tokens. The student can switch the sites off in the browser's extension settings. The last one is only the page of a meeting recording shared in a post: the extension opens it in a background tab, reads the transcript panel Microsoft already made, and closes the tab (no download, no token or cookie read). |
| Host `https://sis.htu.edu.jo/*` | Read-only: copies the SIS page the student is on when they click, and, when they ask, runs the course-list page's own Search for each course number they paste (one every 2 s, at most 40). Never registers, drops or changes anything; never reads the login page. |

### Remote code
**No, I am not using remote code.** All JavaScript ships inside the package (pdf.js is vendored in `vendor/pdfjs/`). The settings file the extension reads is bundled JSON data, not code.

### Data usage (tick boxes)
Tick **none** of the data types. The extension does not collect or transmit user data: everything stays in `chrome.storage` on the device. Then certify all three statements (not sold, not used for unrelated purposes, not used for credit).

## Distribution tab
- Visibility: **Public** (or **Unlisted** for a pilot: only people with the link can install it).
- Regions: all regions (or Jordan only).
- Price: free.

## Reviewer notes (Test instructions field)
The extension only works on HTU's private sites (elearning.htu.edu.jo, sis.htu.edu.jo), which need an HTU student account, so a test account cannot be provided.
- Without an account: open the popup anywhere: it shows "Open your HTU eLearning". The setup page (right-click icon → Options) opens without signing in.
- What it does on HTU pages: reads the page the student already sees and copies it as Markdown when they click. The course capture is started by the student, goes one page at a time (≥ 1.5 s apart) and can be cancelled.
- SIS: read-only. The only form it sends is the course search, when the student pastes course numbers and presses "Search all"; it never registers anything.
- The transcript helper is a separate program the student downloads (one click on the setup page) and runs themselves; nothing is downloaded or run without that click. Without it, everything except lecture-video text works and the extension shows a short message.
- No account, no server, no analytics; no cookies or passwords are read.

## Host the privacy policy (needed before submitting)
The store needs a public link. Easiest option: make the GitHub repository public and use
`https://github.com/Omarmubx7/htu-bridge/blob/master/docs/PRIVACY.md`.
If the repository should stay private, create a public GitHub Gist (or a Google Doc shared "anyone with the link") with the text of `docs/PRIVACY.md` and use that link.

## Submit checklist
- [ ] Developer account at https://chrome.google.com/webstore/devconsole (one-time US$5 fee, paid by the owner).
- [ ] Build the package: `npm run package` → `dist/htu-bridge-<version>-chrome.zip`.
- [ ] Upload the zip, fill the three tabs above, add the pictures.
- [ ] Privacy policy link is public and opens without signing in.
- [ ] Submit for review (usually a few days; new extensions with host permissions can take longer).

## Firefox Add-ons (free) — https://addons.mozilla.org/developers/
1. Sign in with a free Firefox account → **Submit a New Add-on**.
2. Choose **On this site** (listed on addons.mozilla.org, public) or **On your own** (unlisted: Mozilla signs the file and you share it yourself; good for the pilot).
3. Upload `dist/htu-bridge-<version>-firefox.zip`. The add-on id is fixed as `htu-bridge@htu-bridge` (the transcript helper relies on it; never change it).
4. **Source code question**: answer **No**. The only minified file is pdf.js (`vendor/pdfjs/pdf.min.js`), an unmodified copy of `pdfjs-dist` 3.11.174 `legacy/build/` (pdf.min.js and pdf.worker.min.js are byte-identical to the npm package).
5. Listing: reuse the texts above. Firefox has no Education category: pick **Search Tools** and **Download Management**. Leave "experimental" and "requires payment" unticked. Licence: **All Rights Reserved** while the repo is private. Support website: leave empty until the repo or a public page exists.
6. Privacy policy: paste the text of `docs/PRIVACY.md` (Firefox accepts the text itself, no link needed).
7. Data collection (asked in the form and declared in the manifest): **none**.
8. Reviewer notes: same as the Chrome reviewer notes above.
Automatic checks finish in minutes; a human review can follow later.

## Microsoft Edge Add-ons (free) — https://partner.microsoft.com/dashboard/microsoftedge/
1. Register (free) with a Microsoft account → **Create new extension**.
2. Upload `dist/htu-bridge-<version>-chrome.zip` (the same file as Chrome).
3. Reuse the texts, pictures and privacy answers above. Privacy policy link: the same public link as Chrome.
Review usually takes up to 7 working days.

## Opera add-ons (free) — https://addons.opera.com/developer/
1. Sign in with an Opera account → **Upload new extension**.
2. Upload `dist/htu-bridge-<version>-chrome.zip`.
3. Reuse the texts and pictures. Opera reviews by hand and can take a few weeks; Opera users can meanwhile install from the Chrome Web Store.

## Safari (later)
Needs a Mac with Xcode: `xcrun safari-web-extension-converter dist/<unzipped chrome build>` makes an app project, which ships through the Mac App Store with an Apple Developer account (US$99/year). The transcript helper would not work in Safari. Parked until there is demand.

