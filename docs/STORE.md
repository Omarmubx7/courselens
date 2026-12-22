# Store listings — CourseLens

## Which store, which file, what it costs
`npm run package` builds both files in `dist/`.

| Store | Covers | File to upload | Cost |
|---|---|---|---|
| Chrome Web Store | Chrome, Brave, Vivaldi, Arc, Opera* | `courselens-<v>-chrome.zip` | US$5 once |
| Firefox Add-ons (addons.mozilla.org) | Firefox (desktop) | `courselens-<v>-firefox.zip` | **Free** |
| Microsoft Edge Add-ons | Edge | `courselens-<v>-chrome.zip` | **Free** |
| Opera add-ons | Opera, Opera GX | `courselens-<v>-chrome.zip` | **Free** |
| Safari (Mac App Store) | Safari | needs converting with Xcode on a Mac | US$99 / year (Apple) — later |

\* Brave, Vivaldi, Arc and Opera can all install straight from the Chrome Web Store. Edge can too, but its own store is free.

Every store uses the same texts below (name, descriptions, screenshots, privacy answers). Store-specific notes are at the end.

## Chrome Web Store
Copy each block into the matching field of the Chrome Web Store Developer Dashboard.

## Store listing tab

**Name** (comes from the package, `manifest.json`): CourseLens
**Summary** (comes from the package, max 132 characters): Let your AI see your Moodle course: pages, files and video transcripts, then a tutor brief. Nothing is uploaded.
**Category**: Education
**Language**: English. Add Arabic as a second listing language (text below).

### Full description (English)
CourseLens lets your AI see your university course.

Your lectures, slides, PDFs and videos sit behind a login on your university's Moodle eLearning site, so your AI can't open them. CourseLens reads the course pages you can already see, in your own signed-in browser, and gives your AI everything it needs to act as your tutor.

HOW IT WORKS
1. Sign in to your eLearning site and open a course.
2. Click the CourseLens icon. It reads the whole course by itself, slowly, one page at a time.
3. Press "Copy course for AI" (or save it as a file) and paste it into the AI you already use.

WHAT YOUR AI RECEIVES
• Your whole course in week order: lecture pages, and the text inside PDF, Word, PowerPoint and Excel files.
• Video transcripts, so your AI knows what was said in the lectures (uses a free video reader that runs on your own computer; about 1 GB or more to download once). It tells you when the reader needs updating.
• Choose which weeks go into the file.
• Every Pass, Merit and Distinction criterion from your assignment briefs, in one table.
• A "where you stand" list: what you handed in and what is still due.
• A tutor brief: your AI plays your tutor, explains every lecture, quizzes you, and checks your drafts like a strict examiner.
• A semester plan with every deadline from all your courses, in date order.

WORKS AT YOUR UNIVERSITY
CourseLens works on Moodle eLearning sites. Tested at Al Hussein Technical University (HTU), the University of Jordan and Zarqa University. Add your own university once: open your eLearning (or type its address in the setup) and approve that one site in your browser. Nothing is granted silently.
HTU students also get HTU and Pearson study rules in the file, a read-only SIS section search, and Microsoft Teams class notes.

STUDY AID, NOT A CHEAT TOOL
The brief tells your AI to explain, plan, quiz and give feedback, and never to write work you will submit for a grade. Your course's AI rules still apply.

PRIVATE BY DESIGN
• No account, no server, no analytics, no ads. Free.
• Never reads, stores or sends your password or session cookies.
• Everything is saved in your browser on your computer. Nothing is uploaded.
• It only reads sites you approve.
• The video reader is optional. You can read every file its installer runs before you run it, and all the code is public: github.com/Omarmubx7/courselens

CourseLens is an independent student project, not affiliated with or endorsed by any university or by the services it works with. AI answers can be wrong: always check them against your course material.

### Full description (Arabic, second listing language)
يجعل CourseLens ذكاءك الاصطناعي يرى مساقك الجامعي.

محاضراتك وشرائحك وملفات PDF والفيديوهات موجودة خلف تسجيل الدخول في موقع eLearning (Moodle) لجامعتك، ولذلك لا يستطيع ChatGPT أو Claude أو Gemini فتحها. يقرأ CourseLens صفحات المساق التي تراها أنت أصلًا، داخل متصفحك وأنت مسجّل الدخول، ويعطي ذكاءك الاصطناعي كل ما يحتاجه ليكون معلّمك.

كيف يعمل
١. سجّل الدخول إلى موقع eLearning وافتح مساقًا.
٢. اضغط أيقونة CourseLens. يقرأ المساق كله وحده، ببطء، صفحة بعد صفحة.
٣. اضغط "نسخ المساق للذكاء الاصطناعي" (أو احفظه كملف) والصقه في الأداة التي تستخدمها.

ما الذي يصل إلى ذكائك الاصطناعي
• مساقك كله بترتيب الأسابيع، مع نص ملفات PDF وWord وPowerPoint وExcel.
• تفريغ نصي للفيديوهات، ليعرف ذكاؤك ما قيل في المحاضرات (يستعمل قارئ فيديو مجانيًا يعمل على جهازك، ويُنزَّل مرة واحدة بحجم نحو 1 جيجابايت أو أكثر). ويخبرك عندما يحتاج إلى تحديث.
• اختر الأسابيع التي تدخل في الملف.
• كل معايير Pass وMerit وDistinction من وصف الواجب في جدول واحد.
• قائمة "أين وصلت": ما سلّمته وما بقي عليك.
• تعليمات معلّم: يلعب ذكاؤك دور معلّمك، فيشرح كل محاضرة، ويختبرك، ويفحص مسوداتك كممتحن صارم.
• خطة الفصل بكل المواعيد من كل مساقاتك مرتبة بالتاريخ.

يعمل في جامعتك
يعمل CourseLens على مواقع eLearning المبنية على Moodle. جُرّب في جامعة الحسين التقنية (HTU) والجامعة الأردنية وجامعة الزرقاء. أضف جامعتك مرة واحدة: اكتب عنوان موقع eLearning ووافق على هذا الموقع وحده في المتصفح. لا يُمنح أي إذن بصمت.

أداة دراسة وليست أداة غش
تطلب التعليمات من الذكاء الاصطناعي أن يشرح ويخطط ويختبر ويعطي ملاحظات، وألّا يكتب أبدًا عملًا ستسلّمه للتقييم. وتبقى قواعد جامعتك بشأن الذكاء الاصطناعي سارية.

الخصوصية أولًا
• بلا حساب، بلا خادم، بلا تحليلات، بلا إعلانات. مجاني.
• لا يقرأ كلمة مرورك ولا ملفات تعريف الارتباط ولا يخزّنها ولا يرسلها.
• كل شيء يُحفظ في متصفحك على جهازك. لا يُرفع أي شيء.
• يقرأ المواقع التي توافق عليها فقط.
• قارئ الفيديو اختياري، وتستطيع قراءة كل ملف يشغّله قبل تشغيله، وكل الكود منشور: github.com/Omarmubx7/courselens

CourseLens مشروع طلابي مستقل، وغير تابع لأي جامعة أو للخدمات التي يعمل معها. قد يخطئ الذكاء الاصطناعي، فتحقّق من إجاباته في مادة مساقك.

### Pictures (in `docs/store/`, made by `node tools/store/shots.js` and `python tools/icon/make_store_icon.py`)
| Field | File | Size |
|---|---|---|
| Store icon | `docs/store/store-icon-128.png` (artwork 96x96 with 16px padding, as the store asks) | 128x128 |
| Screenshots (upload in this order) | `docs/store/1-course-ready.png`, `2-criteria-examiner.png`, `3-video-transcripts.png`, `4-semester-plan.png`, `5-private.png` | 1280x800, no alpha |
| Small promo tile | `docs/store/tile-440x280.png` | 440x280 |
| Marquee promo tile (optional) | `docs/store/marquee-1400x560.png` | 1400x560 |
| Global promo video (optional) | YouTube link, after the new promo video exists | |

The extension's own icons (used by the browser toolbar and the add-on pages) are in `extension/icons/`: `icon16.png`, `icon32.png`, `icon48.png`, `icon128.png`, plus the source `logo.svg` and `logo-small.svg`. Regenerate with `python tools/icon/make_icon.py`.

### Links
- Official URL: leave empty until `courselens.mubx.dev` is verified in Google Search Console, then pick it.
- Homepage URL: https://courselens.mubx.dev/
- Support URL: https://courselens.mubx.dev/feedback.html
- Privacy policy: https://courselens.mubx.dev/privacy.html
- Mature content: none. Google Analytics: leave off (the project promises no analytics).

## Privacy practices tab

### Single purpose
Help university students study by letting the AI assistant they choose see their Moodle eLearning course. CourseLens reads the course content the student can already see, in their own signed-in browser, and exports it as Markdown with a tutor brief. For HTU it also reads the HTU SIS and class teams, read-only.

### Permission justifications
| Permission | Justification |
|---|---|
| `storage` | Saves captured course pages, the assembled study file, transcripts, saved SIS pages and the student's profile (name, major, courses, language) on the device, so the popup opens instantly. Nothing is sent anywhere. |
| `unlimitedStorage` | A whole course (every lecture page, the text of its PDF, Word, PowerPoint and Excel files, video transcripts) can be larger than the default 10 MB `chrome.storage.local` limit, and the student may keep several courses at once. Without it a big course fails to save halfway. Everything stays in the student's own browser (`chrome.storage` and IndexedDB). Nothing is uploaded. |
| `scripting` | If a course tab was open before the extension was installed or updated, the popup injects the extension's own bundled content scripts into that HTU eLearning tab so the capture can start without a reload. Only files packaged in the extension; only on elearning.htu.edu.jo, and on Teams/SharePoint only for the sites listed below (the Teams reader is registered with `scripting.registerContentScripts` for exactly those sites). |
| `activeTab` | When the student clicks the CourseLens icon, read the address of the current tab, to recognise their university's eLearning (`elearning.<university>.edu.jo`) and offer to add it. Nothing is read from the page, and no access is given until the student presses Allow. |
| `nativeMessaging` | Transcript helper the student installs from the extension's setup page. It turns lecture audio into text on the student's own computer. Talks only to the host `com.htu.bridge.transcriber` (and, if the student enables it, the local read-only MCP bridge). Everything except lecture-video text works without it. |
| Host `https://elearning.htu.edu.jo/*` | Reads the student's own course pages (in their signed-in browser) to build the study file. One page at a time, at least 1.5 s apart, started by the student. |
| Optional hosts `https://*/*` (optional_host_permissions) | Not granted at install. When a student at another university types their own eLearning address, the browser asks them to approve that one site, and only then does CourseLens read it. Used for the same read-only course reading as above. Nothing else is requested without asking. |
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
`https://github.com/Omarmubx7/courselens/blob/master/docs/PRIVACY.md`.
If the repository should stay private, create a public GitHub Gist (or a Google Doc shared "anyone with the link") with the text of `docs/PRIVACY.md` and use that link.

## Submit checklist
- [ ] Developer account at https://chrome.google.com/webstore/devconsole (one-time US$5 fee, paid by the owner).
- [ ] Build the package: `npm run package` → `dist/courselens-<version>-chrome.zip`.
- [ ] Upload the zip, fill the three tabs above, add the pictures.
- [ ] Privacy policy link is public and opens without signing in.
- [ ] Submit for review (usually a few days; new extensions with host permissions can take longer).

## Firefox Add-ons (free) — https://addons.mozilla.org/developers/
1. Sign in with a free Firefox account → **Submit a New Add-on**.
2. Choose **On this site** (listed on addons.mozilla.org, public) or **On your own** (unlisted: Mozilla signs the file and you share it yourself; good for the pilot).
3. Upload `dist/courselens-<version>-firefox.zip`. The add-on id is fixed as `htu-bridge@htu-bridge` (the transcript helper relies on it; never change it).
4. **Source code question**: answer **Yes**. The only generated file is `vendor/pdfjs/pdf.min.js`: the official `pdfjs-dist` 4.10.38 `legacy/build/pdf.mjs`, wrapped into a plain script because content scripts can't load modules. Attach a zip with `package.json`, `package-lock.json`, `tools/vendor-pdfjs.js` and `extension/` only (never `secrets/` or `private/`), and write as build steps: `npm ci`, then `node tools/vendor-pdfjs.js`. `pdf.worker.min.mjs` and the fonts are unmodified copies from the npm package.
5. Listing: reuse the texts above. Firefox has no Education category: pick **Search Tools** and **Download Management**. Leave "experimental" and "requires payment" unticked. Licence: **All Rights Reserved** while the repo is private. Support website: leave empty until the repo or a public page exists.
6. Privacy policy: paste the text of `docs/PRIVACY.md` (Firefox accepts the text itself, no link needed).
7. Data collection (asked in the form and declared in the manifest): **none**.
8. Reviewer notes: same as the Chrome reviewer notes above.
Automatic checks finish in minutes; a human review can follow later.

## Microsoft Edge Add-ons (free) — https://partner.microsoft.com/dashboard/microsoftedge/
1. Register (free) with a Microsoft account → **Create new extension**.
2. Upload `dist/courselens-<version>-chrome.zip` (the same file as Chrome).
3. Reuse the texts, pictures and privacy answers above. Privacy policy link: the same public link as Chrome.
Review usually takes up to 7 working days.

## Opera add-ons (free) — https://addons.opera.com/developer/
1. Sign in with an Opera account → **Upload new extension**.
2. Upload `dist/courselens-<version>-chrome.zip`.
3. Reuse the texts and pictures. Opera reviews by hand and can take a few weeks; Opera users can meanwhile install from the Chrome Web Store.

## Safari (later)
Needs a Mac with Xcode: `xcrun safari-web-extension-converter dist/<unzipped chrome build>` makes an app project, which ships through the Mac App Store with an Apple Developer account (US$99/year). The transcript helper would not work in Safari. Parked until there is demand.

