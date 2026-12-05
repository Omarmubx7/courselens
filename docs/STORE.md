# Chrome Web Store listing — HTU Bridge

## Identity
- **Name**: HTU Bridge
- **Category**: Education
- **Languages**: English, Arabic
- **Single purpose**: Export the student's own HTU course content (pages, PDFs, lecture transcripts) as Markdown, ready to hand to the AI assistant the student already uses.

## Short description (≤132 chars)
Export your HTU eLearning pages, PDFs and lecture transcripts as one Markdown file for your own AI. Local only, nothing uploaded.

## Full description (EN)
HTU Bridge turns the HTU eLearning you can already see in your browser into a single, clean Markdown document for your own AI tools — Claude, ChatGPT, your local model, anything.

One click: crawl the course, and the extension extracts every page (assignments, forums, announcements, grades structure, resources), inlines the text of PDF briefs and slide decks, transcribes lecture videos on your own machine (optional helper), and bundles it all with study-oriented context about HTU and Pearson assessment. Paste the bundle into your AI and ask questions about your own course material.

Also reads the SIS course list page (read-only) and copies filtered course/section data (days, times, rooms, prerequisites, seat counts) as Markdown for planning your semester with AI.

- Your content stays on your machine. No account, no server, no analytics, no ads.
- The extension never touches your password or session cookie; it reads the pages you open, in your own browser.
- Crawling is deliberate and gentle: one page at a time, ~1.5 s apart, and cancellable any time.
- Works offline once pages are cached.

Not affiliated with HTU, Moodle, Pearson or Vimeo. Not a substitute for reading your own course materials; AI answers can be wrong — verify.

السمة بالأسهلين: HTU Bridge جاهز لامتحاناتك بتصدير محتوى مساقاتك. كل شيء يبقى على جهازك.

## Permission justifications (for the review form)
| Permission | Justification |
|---|---|
| `storage` | Save crawled pages, the assembled bundle, local transcripts and the student's profile (major/courses/language) so re-opening the popup is instant and nothing leaves the device. Not used for any remote sync. |
| `nativeMessaging` | Optional "transcript helper": a local Python host the student may install to transcribe lecture audio offline (yt-dlp + Whisper). No other native host is contacted; communication is Chrome's stdio channel to `com.htu.bridge.transcriber`. The store build works without it; the button and its disclosure are in the popup's "Transcript helper setup" page. |
| `https://elearning.htu.edu.jo/*` | Read-only access to the student's own eLearning pages to extract course content they are entitled to see. |
| `https://sis.htu.edu.jo/*` | Read-only access to the SIS "View Courses List" page to export course/section data; the extension never fills, clicks or submits forms. |

No other hosts. No `webRequest`, no `cookies`, no `tabs`, no `activeTab`.

## Privacy practice statement (dashboard answers)
- Single purpose only. Uses the above hosts only, as above.
- No remote code; all logic ships in the package. (`updates/config.json` is build-time config, not fetched at runtime.)
- No data collection; see PRIVACY.md. `"host_permissions"` rationale exactly as above; the SIS integration is read-only and submits nothing.
- Native messaging disclosed above; the store build includes this section verbatim.

## Reviewer notes
- Test account not available (requires HTU credentials). Reproduction without credentials: load unpacked, open any Moodle/HTML page — extraction works generically (`content_scripts` on elearning.htu.edu.jo uses generic selectors + config). SIS page extraction is gated to `Classes.aspx`.
- Crawl is user-initiated and rate-limited (≥1.5 s/page); auto-start on course pages can be disabled in config (`auto.crawl_on_course_open: false`) — set it false in the review build if reviewers prefer.
- Transcripts via native messaging are optional and off until the student installs the helper; failure surfaces as a benign error message.
- Icons generated locally; no third-party brand assets.

## Assets to prepare before submission (owner tasks)
- [ ] 1280×800 screenshots (at least 2): popup on a course page; the Markdown bundle open in an editor; SIS export.
- [ ] 440×280 small promo tile.
- [ ] Public privacy-policy URL hosting docs/PRIVACY.md.
- [ ] Support URL (this repository's issues page).

## Listing URLs
- Homepage: repository URL
- Support: repository issues
