# CourseLens

**Turn your university's login-protected eLearning course into one clean file your own AI can study with you.**

<p>
  <a href="https://github.com/Omarmubx7/courselens/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Omarmubx7/courselens?label=release&color=2ea44f"></a>
  <a href="https://github.com/Omarmubx7/courselens/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Omarmubx7/courselens/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-4285f4">
  <img alt="Chrome, Edge, Brave, Firefox" src="https://img.shields.io/badge/browsers-Chrome%20%7C%20Edge%20%7C%20Brave%20%7C%20Firefox-orange">
  <img alt="Works with any Moodle university" src="https://img.shields.io/badge/works%20with-any%20Moodle%20university-f98012">
</p>
<p>
  <img alt="No AI calls, no servers" src="https://img.shields.io/badge/AI%20calls-none-lightgrey">
  <img alt="No analytics or tracking" src="https://img.shields.io/badge/tracking-none-brightgreen">
  <img alt="Never reads cookies or passwords" src="https://img.shields.io/badge/cookies%20%26%20passwords-never%20read-brightgreen">
  <img alt="Shipped dependencies: 0 known vulnerabilities" src="https://img.shields.io/badge/shipped%20dependencies-0%20known%20vulnerabilities-brightgreen">
  <a href="CONTRIBUTING.md"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-ff69b4"></a>
  <a href="https://github.com/Omarmubx7/courselens/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/Omarmubx7/courselens?style=flat"></a>
  <a href="https://github.com/Omarmubx7/courselens/commits"><img alt="Last commit" src="https://img.shields.io/github/last-commit/Omarmubx7/courselens"></a>
</p>

## What is this?

Your lectures, slides, PDFs and videos live behind a login on your university's eLearning site (a **Moodle** site). Your AI (ChatGPT, Claude, Gemini, ...) can't open it, so it can't help you study it.

**CourseLens is a free browser extension that fixes that.** While you are signed in, it reads the course pages *you can already see*, and builds **one Markdown file** with all your course text, the text inside your PDFs and Office files, and the spoken text of your lecture videos. You paste that file into your AI and ask it to explain, quiz you, or help you revise.

- Built first for students of Al Hussein Technical University (HTU, Jordan), who also get HTU and Pearson study rules in the file. Also tested at the University of Jordan and Zarqa University.
- **Works at any university that uses Moodle.** Add your own site once; everyone else gets a neutral study guide (a strict, no-nonsense "Doctor" who makes sure you really understand).
- A **study aid, not a chatbot**: no AI inside, no API keys, no cost, no servers. It never writes your graded work.

> CourseLens is an independent open-source project. It is not affiliated with HTU, any university, Moodle, Pearson, Google or Vimeo. See [NOTICE](NOTICE). License: [MIT](LICENSE).

---

## Screenshots

| Course ready | Study rules at the top | Semester planning (HTU portal) |
|---|---|---|
| ![Course ready in the popup](docs/store/1-course-ready.png) | ![Context pack at the top of the export](docs/store/2-criteria-examiner.png) | ![Semester plan](docs/store/4-semester-plan.png) |

These were taken on the HTU version. Other universities see the same popup with the neutral study guide.

---

## Download

| Browser | Get it | Updates |
|---|---|---|
| **Chrome, Edge, Brave, Opera** | [Chrome Web Store](https://chromewebstore.google.com/detail/courselens/poiifhhhgcdkiidpdbjgldpaeofecilo?authuser=0&hl=en) | automatic |
| **Firefox** | [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/courselens/) | automatic |
| Chrome family, manual install | [`courselens-chrome.zip`](https://github.com/Omarmubx7/courselens/releases/latest/download/courselens-chrome.zip) | you download new versions |
| Firefox, manual install | [`courselens-firefox.xpi`](https://github.com/Omarmubx7/courselens/releases/latest/download/courselens-firefox.xpi) | you download new versions |

All versions and release notes: **[Releases](https://github.com/Omarmubx7/courselens/releases)**. Prefer the store links: they update themselves.

---

## Contents

- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Updating](#updating)
- [Using it at your university](#using-it-at-your-university)
- [What it can read](#what-it-can-read)
- [Features](#features)
- [FAQ](#faq)
- [How it works (architecture)](#how-it-works-architecture)
- [Security and privacy model](#security-and-privacy-model)
- [Security and privacy status](#security-and-privacy-status)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Building and testing](#building-and-testing)
- [Adding or improving a university](#adding-or-improving-a-university)
- [Transcripts (local helper)](#transcripts-local-helper)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Documentation](#documentation)

---

## Quick start

1. **Install** from the store link above (or the manual zip, see below).
2. **Sign in** to your eLearning site in a normal tab and open a course.
3. Click the CourseLens icon. Press **Capture course** (or **Start** on the card at the bottom right of the course page): it reads the whole course, slowly, one request at a time.
4. Press **Copy course for AI** and paste into your AI chat. Very long courses are copied in parts: press the button again for the next part.

### Manual install (no store)

**Chrome, Edge, Brave:** download `courselens-chrome.zip`, unzip it to a folder you will keep, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick that folder.

**Firefox:** open the downloaded `.xpi` in Firefox, or use `about:debugging#/runtime/this-firefox` > **Load Temporary Add-on** and pick `manifest.json` from the unzipped Firefox zip.

**From source:** clone the repo and load the `extension/` folder as above.

### Optional: videos and picture slides

Reading **lecture videos** (transcripts) and **picture-only slides** (OCR) uses a small helper on your own computer. It is set up once from the popup (**Install the video reader**). Nothing is uploaded. See [Transcripts (local helper)](#transcripts-local-helper). Everything else works without it.

---

## Updating

- **Store installs** (Chrome Web Store, Firefox Add-ons) update **automatically**. Nothing to do.
- **Manual installs**: download the newest zip from [Releases](https://github.com/Omarmubx7/courselens/releases), unzip over the old folder, then click **Reload** on `chrome://extensions`.
- **Selectors and pack versions** can be refreshed as plain data (JSON, never code) without a new release.
- **The video reader helper** is a separate piece. If a new version needs a newer helper, the popup tells you with an **Update your video reader** link; run the setup again.
- Press **Read course** again after an update to pick up new fixes. Your older captures stay on your computer until you remove them.

---

## Using it at your university

**HTU students:** nothing to set up.

**Any other Moodle university:**
1. Open your eLearning, then the CourseLens popup. A Jordanian address like `elearning.<university>.edu.jo` is recognised: press **Use CourseLens here**. For any other address, press **Use another university** and type it in the setup page.
2. Your browser asks you to allow **that one site**. Say yes. (Nothing is allowed silently, and you can remove a site any time.)
3. Sign in to eLearning, open a course (reload the tab if it was already open) and press **Start** (or **Continue**) on the card at the bottom right.

Untick the weeks you do not need before copying or saving. Video transcripts need the free video reader (Windows, macOS or Linux; about 1 GB or more to download). Store copies update by themselves, and CourseLens tells you when the video reader needs updating.

You get a neutral context pack: no HTU or Pearson rules, only a study guide that tells your AI to explain your course, quiz you, point at pictures, and never write graded work. Private Google Drive videos and Google Docs need one extra click, **Allow Google Drive**.

Your university not Moodle (Blackboard, Canvas, ...)? Then it needs a new reader, see [Adding or improving a university](#adding-or-improving-a-university).

---

## What it can read

| Content | Result |
|---|---|
| Course pages, labels, books, lessons, links, folders, forum discussions (up to 10 per forum) | Read as text |
| PDF (up to 200 MB) | Text of every page; picture-only pages are named so you can attach them |
| Word, PowerPoint (with speaker notes), Excel, OpenDocument, RTF, EPUB, zip, text and code | Read as text |
| Old `.doc`, `.ppt`, `.xls` | Rough text, labelled as such |
| Google Docs, Slides, Sheets | Text, if you allow Google Drive and the file is shared with you |
| Videos: Vimeo, YouTube, Google Drive, files uploaded to Moodle, public Panopto/Kaltura/Echo360/Zoom | Transcript, with the optional local helper |
| Picture-only slides and diagrams | **Save picture pages** makes a zip of images (in batches of 10) you attach to your AI chat |
| Quizzes | Only the quiz info page. Quiz questions are never opened, because that would start a graded attempt |
| Password-protected PDFs, restricted videos, files you cannot open | Named in the file, so your AI asks you for the text |

Everything the extension cannot read is named in the file ("Activities not read", "not readable"), so nothing is silently missing. Lists of other students' IDs and marks are left out for privacy.

---

## Features

| Feature | What it does |
|---|---|
| **Copy for AI** | One button: copies the current page, or the whole course once it is read, with the study guide on top. |
| **Course crawl** | Reads every activity one at a time (at least 1.5 s apart), cancellable and resumable. Adapts to different Moodle themes and versions. |
| **Course bundle (.md)** | One Markdown file: study guide, table of contents, every page, file text and transcripts. Copied in parts if it is too long for one chat message. |
| **Lecture transcripts** | Local helper (`yt-dlp` plus Whisper) turns videos into text. Results are cached. |
| **Save picture pages** | Saves picture-only slides as images, named after their section, in batches you can attach to an AI chat. |
| **Use another university** | Add any Moodle site yourself; one site at a time, browser-approved. |
| **SIS course list (HTU)** | Copies the visible course table from the HTU student portal for semester planning. Read-only. |
| **Microsoft Teams (HTU, optional)** | Reads a class team's posts and files. Read-only. |
| **Context packs** | `extension/packs/`: HTU and Pearson packs for HTU, `generic-core.md` for everyone else. |
| **Optional MCP bridge** | A local [Model Context Protocol](https://modelcontextprotocol.io) server so Claude Desktop or Claude Code can read your courses directly. You approve it in the popup. See [`mcp-server/README.md`](mcp-server/README.md). |

---

## FAQ

**Is it safe? Does it take my password?**
No. It runs inside your already-signed-in tab; the browser attaches your login itself. It never reads, stores or sends cookies, tokens or passwords.

**Does my course go to a server?**
No. There are no servers. The file stays on your computer until *you* paste it into your AI.

**Is it allowed?**
It only reads what you can already see, slowly, and only when you ask. Check your university's rules about automated access. It exports study material and never submits or writes graded work.

**Why does it ask for permission to "all websites" (optional)?**
It does not use it by itself. Chrome and Firefox require that to let you add *your* university site. You approve one site at a time, and the extension never asks for others.

**Videos are not transcribed.**
Install the video reader helper once (popup > **Install the video reader**). YouTube, Vimeo, Google Drive and public lecture sites work; private ones may need **Allow Google Drive** or are listed as unread.

**Does it work with ChatGPT / Claude / Gemini?**
Any AI that takes pasted text. For picture slides, also attach the saved images.

**My university isn't Moodle.**
Not supported yet. See [Adding or improving a university](#adding-or-improving-a-university).

---

## How it works (architecture)

### System context

The extension has no server. Every part runs either in your browser or on your own machine.

```mermaid
flowchart LR
    subgraph Browser["Student's browser (already logged in)"]
        DOM["eLearning page DOM"]
        CS["Content scripts<br/>extract.js, crawl.js, html2md.js, pdf.js"]
        SW["Service worker<br/>background/sw.js"]
        UI["Popup and setup page"]
        CS --> DOM
        CS <-->|messages| SW
        UI <-->|messages| SW
    end

    Moodle[("University eLearning<br/>(Moodle)")]
    CS -->|"same-origin fetch,<br/>browser attaches session"| Moodle

    SW -->|"native messaging<br/>(stdio JSON)"| Host["Native host<br/>tools/transcriber/host.py"]
    Host --> YT["yt-dlp"]
    Host --> Whisper["Whisper (local model)"]
    Host --> Cache[("Transcript cache<br/>on disk")]

    SW -.->|"optional, approved by student"| MCP["MCP server<br/>mcp-server/server.js"]
    MCP -->|"127.0.0.1 only"| SW

    UI -->|"copy / download .md"| AI["Student's own AI"]
```

### Crawl sequence

The crawl runs in the page, so it uses the student's own session. The service worker only stores state and writes the bundle.

```mermaid
sequenceDiagram
    autonumber
    actor S as Student
    participant P as Popup
    participant SW as Service worker
    participant C as Content script (course page)
    participant M as eLearning (Moodle)

    S->>P: Press "Crawl course"
    P->>SW: start(courseId)
    C->>M: GET course home (same session)
    C->>C: Read sesskey from the HTML
    C->>M: POST core_courseformat_get_state
    M-->>C: Sections and activities
    loop Each activity, at least 1.5 s apart
        C->>M: GET activity page
        M-->>C: HTML
        C->>C: Extract content and convert to Markdown
        C->>SW: Save page
        SW->>SW: Write crawl:<courseId> (serialized)
    end
    SW->>SW: Run transcript pass for video links
    S->>P: Download course bundle
    P->>SW: bundle(courseId)
    SW-->>P: Markdown file
```

### Transcript pipeline

```mermaid
flowchart TD
    A["Video link found in a page"] --> B{"Captions<br/>available?"}
    B -- yes --> C["Download captions (VTT)<br/>and convert to text"]
    B -- no --> D["Download audio<br/>(yt-dlp, Referer set)"]
    D --> E["Transcribe locally<br/>(Whisper, default model: small)"]
    C --> F["Text"]
    E --> F
    F --> G[("Cache in<br/>tools/transcriber/cache/")]
    G --> H["Insert into course bundle"]
```

### Export format

Every export starts with YAML front matter, then the context pack, then the content. A course bundle looks like this:

```markdown
---
type: course_bundle
course: "<course name>"
course_id: <id>
source_url: <course home url>
captured_at: <ISO time>
pages: <n>
transcripts: <n>
---
<!-- CONTEXT PACK -->
## Contents
1. <title>, <source url>
---
## 1. <title>
- Type / Section / Source / Captured
...markdown...
#### Transcript, <title>
_Source: vimeo-captions | whisper:small_
...spoken text...
```

### Components

| Component | Location | Role |
|---|---|---|
| Content scripts | `extension/content/` | Read pages on the eLearning and SIS sites. `extract.js` picks the content container from config and `crawl.js` walks a course. |
| HTML to Markdown | `extension/lib/html2md.js` | Small DOM-to-Markdown converter (headings, lists, links, tables, code). |
| PDF and Office text | `extension/lib/pdf.js`, `office.js` | Inlines text from attached PDFs and documents. pdf.js runs locally. |
| Service worker | `extension/background/sw.js` | Owns crawl state per course, serializes writes, runs the transcript pass, and serves the popup. Never fetches course pages. |
| Bundle builder | `extension/lib/bundle.js` | Turns stored pages into one Markdown bundle and a video list. |
| Config and selectors | `extension/config.json`, `extension/updates/config.json` | Selectors, URL patterns, video regex, and crawl timing. Data only. |
| Context packs | `extension/packs/` | `htu-core.md`, `pearson-criteria.md`, and per-course notes. |
| Popup and setup | `extension/popup/`, `extension/setup/` | Export buttons, progress, and the one-time transcript helper setup. |
| Native host | `tools/transcriber/`, `extension/install/` | Python program that Chrome launches through native messaging. Runs yt-dlp and Whisper. |
| MCP bridge (optional) | `mcp-server/` | Local MCP server with read-only tools: `list_courses`, `get_page`, `get_assignment_criteria`, `search_course`. |
| Landing site | `site/` | Vite project for the public project page. Separate from the extension. |

---

## Security and privacy model

CourseLens is designed so that a student's credentials never leave the browser's own session handling.

- **No credential handling.** Requests run in page context, so the browser attaches the session cookie itself. The extension never reads or copies `MoodleSession`.
- **Minimal permissions.** `host_permissions` lists only the HTU sites. Any other university (and Google Drive) is an *optional* permission the student approves for one specific site in the browser prompt, and can remove at any time. `unlimitedStorage` only lets big courses be saved locally.
- **No remote code.** Remote configuration is JSON data only: selectors and pack text. It is validated and version-checked, and the extension never executes it.
- **Local data.** Crawls, bundles, and transcripts stay in `chrome.storage.local`, the transcript cache on disk, or the file you download. There are no analytics and no network calls to our servers, because there are no servers.
- **Polite crawling.** At least 1.5 s between requests, one request at a time, user-initiated, and cancellable.
- **Local transcription.** Audio is processed on your machine. Nothing is uploaded.
- **Local-only bridge.** The MCP bridge listens on `127.0.0.1` only, and you approve it in the popup.

If you find a security problem, see [SECURITY.md](SECURITY.md).

---

## Security and privacy status

What was checked (December 2026), so you do not have to take our word for it:

| Check | Result |
|---|---|
| Secrets in the repository (API keys, tokens, private keys, session cookies) | None found. Real eLearning pages are kept out of git (`uni-pages/` is ignored, `samples/` is sanitized) |
| Vulnerabilities in what ships to students (`npm audit --omit=dev`) | 0 known, in the root project and in `mcp-server/` |
| PDF engine | pdf.js 3.x is vendored. Its known script-in-font issue is blocked by running it with `isEvalSupported: false` everywhere it is used |
| Dev-only tooling (`npm audit`, test and site build tools) | A few findings (for example an old `tar`). They never ship in the extension and are not used on student data. They are tracked and updated |
| Extension permissions | HTU sites only by default. Other sites and Google Drive are optional, one site at a time, approved by the student |
| Remote code | None. Only a small JSON settings file is fetched, and it is validated |
| Tests | `npm test` runs on every push and pull request (CI badge above) |

Found something? Please follow [SECURITY.md](SECURITY.md) and report it privately.

---

## Tech stack

- **Extension:** Chrome and Firefox Manifest V3, plain JavaScript (TypeScript and Vite planned once the core stabilizes), `chrome.storage`, native messaging, content scripts.
- **PDF:** pdf.js (Apache 2.0), vendored in `extension/vendor/pdfjs/`.
- **Transcripts:** Python 3.9+, `yt-dlp`, `openai-whisper`, `ffmpeg`.
- **MCP bridge:** Node.js, Model Context Protocol over stdio.
- **Tests:** Node's built-in test runner (`node --test`) with jsdom, run against sanitized HTML pages in `samples/`.
- **Project site and tooling:** Vite, GSAP, Three.js, Lenis, pdfjs-dist (dev dependencies only).

Third-party components and their licenses are listed in [NOTICE](NOTICE).

---

## Repository layout

```text
courselens/
├── extension/          The browser extension (load this folder)
│   ├── background/     Service worker: crawl state, transcript pass
│   ├── content/        Page readers: extract, crawl, SIS, Teams
│   ├── lib/            Shared logic: site (which university), html2md, bundle, office/pdf readers, transcripts, zip, errors
│   ├── pics/           "Save picture pages" page (renders picture slides to images)
│   ├── packs/          Context packs: htu-core + pearson (HTU), generic-core (everyone else)
│   ├── popup/          Toolbar popup
│   ├── setup/          Setup and options page
│   ├── install/        Native host installers (one per OS)
│   ├── vendor/pdfjs/   Vendored pdf.js
│   ├── config.json     Selectors and site settings (kept in sync with updates/)
│   └── manifest.json   Permissions, content scripts, version
├── updates/            config.json for future hosted updates
├── tools/
│   ├── transcriber/    Native host for local transcripts (Python)
│   ├── transcripts/    Owner's original Python prototype (reference only)
│   ├── dev/            Live preview server with a stubbed chrome.* API
│   ├── store/          Packaging and store screenshot scripts
│   └── recon/          Sample capture helpers (review before sharing output)
├── mcp-server/         Optional local MCP bridge
├── samples/            Sanitized HTML pages used by the tests
├── tests/              Node test suite
├── site/               Project landing site (Vite)
└── docs/               Plan, architecture, phases, risks, privacy, testing
```

---

## Building and testing

### Requirements

- Chrome or Firefox (for the extension)
- Node.js, current LTS (for tests, the dev server, and packaging)
- Python 3.9+ (only for the transcript helper)

### Commands

```powershell
npm install        # install dev dependencies
npm test           # run the test suite (Node + jsdom, against samples/)
npm run dev        # live preview of popup and setup at http://localhost:8321/
npm run package    # build the store packages (tools/store/package.js)
npm run site:dev   # project site in development
npm run site:build # project site production build
```

### Live preview

`npm run dev` serves the popup and setup pages with a stubbed `chrome.*` API: a fake crawl with transcripts and a fake stored bundle. Saving a file in `extension/` reloads the preview. Content-script and manifest changes still need **Reload** on `chrome://extensions`.

### Testing your changes

1. Run `npm test`.
2. Load the unpacked `extension/` folder and reload it after each change.
3. Open a page from `samples/` or a real course page, and check the exported Markdown.

For the full testing approach, see [`docs/TESTING.md`](docs/TESTING.md).

---

## Adding or improving a university

**Most Moodle universities already work** through the popup's **Use another university** button (see above), with no code change. This section is for making a university work *better*, or for a platform that is not Moodle.

### How the code decides what is HTU and what is not

- `extension/lib/site.js` knows which sites are HTU and which the student added. HTU gets `packs/htu-core.md` and `packs/pearson-criteria.md`; every other site gets `packs/generic-core.md`.
- The student's added sites are registered as content scripts at runtime by the service worker (`syncSiteScripts` in `extension/background/sw.js`).
- The readers adapt on their own: they try the configured selectors, check the result, and fall back to Moodle conventions (activity links under their headings, the fullest content area). If you can add a clean selector for a theme in `extension/config.json` (keep `extension/updates/config.json` and `updates/config.json` in sync), do.

### Send us a university that does not work

1. Save a sanitized copy of a **course page** and an **activity page** into `samples/`. Remove names, IDs, `sesskey`, cookies and any `M.cfg` personal fields. Never commit real student data.
2. Add or adjust selectors in the config files, and a test in `tests/` using your sample.
3. Run `npm test`, then open a pull request that says which university and Moodle version it is.

### A platform that is not Moodle

It needs its own page reader and course-index reader (what `content/extract.js` and `content/crawl.js` do for Moodle). Open an issue first so we agree on the design. Keep the rules below: no credential handling, slow polite crawling, no remote code, no AI inside.

### Forking for your own project

You may fork under the [MIT license](LICENSE). Do not use HTU's or Pearson's name or logo to suggest they endorse your fork, rename the extension and icons, and keep HTU/Pearson text out of packs you publish for another university. Check your institution's rules about automated access.

---

## Transcripts (local helper)

Some lectures are embedded videos without captions. The extension asks a local helper to get the spoken text. The helper runs **your** `yt-dlp` and Whisper. Nothing is uploaded and there are no keys.

1. Check that Python is there (the installer adds everything else):
   ```powershell
   python --version
   ```
2. Load the extension and copy its ID from `chrome://extensions`.
3. (Recommended) Open the popup, choose **Transcript helper setup**, and follow the page. It lists exactly what will be installed (Python packages, ffmpeg, the native host) and gives you the right installer for your OS. You run it once. Nothing installs automatically.
4. Reload the extension and crawl a course again. The first run downloads the Whisper model. Transcripts are cached in `tools/transcriber/cache/`, so later crawls are fast.
5. Check the host without Chrome:
   ```powershell
   tools\transcriber\venv\Scripts\python.exe tools\transcriber\selftest.py ping
   ```
   The packages live in the helper's own environment, so check with its Python: `tools\transcriber\venv\Scripts\python.exe` on Windows, `tools/transcriber/venv/bin/python` on macOS/Linux. (If Windows could not make one, plain `python` is the right one.) If you installed from the setup page, use **Check my installation** there instead.

The default model is `small`. Set `HTU_WHISPER_MODEL=base` (faster) or `medium` (better, especially for Arabic) in the environment before Chrome starts. Whisper detects the spoken language, so Arabic lectures come out in Arabic.

---

## Troubleshooting

Every error says what broke and how to fix it. Hover over the status line or progress line to see the raw message for a bug report.

| You see | Fix |
|---|---|
| Transcript helper not installed | `powershell -ExecutionPolicy Bypass -File tools\transcriber\install.ps1 -ExtensionId <extension-id>`, then reload the extension |
| Transcript helper is broken | Run the helper setup again: it rebuilds its private environment if needed and updates yt-dlp |
| Session expired / HTTP 401 or 403 | Sign in to the eLearning site again, open the course, then press **Re-crawl** |
| Page not found (404) | The activity is hidden or moved. Tell your lecturer the link is broken |
| HTTP 5xx | The eLearning site is down. Wait, then press **Resume**. If it persists, contact your university IT |
| Cannot reach the eLearning site | Check your connection or VPN, and confirm the site opens in a normal tab |
| Storage full | Very rare (the extension asks for unlimited local storage). Remove old courses by clearing this extension's data at `chrome://extensions` |
| The popup does not recognise my university | Press **Use another university** in the popup and approve the site, then reload the eLearning tab |
| A course is too long for my AI | It is copied in parts; press the button again for the next part |
| Setup fails at the picture reader / PyTorch | Install the Microsoft Visual C++ Redistributable (`https://aka.ms/vs/17/release/vc_redist.x64.exe`) and run the setup again. Videos still work without it |
| No speech was detected | There was nothing to transcribe in that video. Its link stays in the bundle |

---

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, and read [SECURITY.md](SECURITY.md) before reporting a vulnerability.

Ground rules for changes, which follow from the design above:

- Never add code that reads, stores, logs, or sends cookies, tokens, or passwords.
- Do not add AI calls, API keys, or paid backends.
- Do not add host permissions or remote code without discussion.
- Keep crawling slow, human-like, and user-initiated.
- Put site-specific selectors in config, not in logic.
- Keep test fixtures sanitized. Never commit real student data, session values, or personal details.

---

## Documentation

- [`docs/PLAN.md`](docs/PLAN.md): product plan
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): architecture and key decisions
- [`docs/PHASES.md`](docs/PHASES.md): build phases and task checklists
- [`docs/PRIVACY.md`](docs/PRIVACY.md): privacy policy
- [`docs/RISKS.md`](docs/RISKS.md): risks and rules
- [`docs/TESTING.md`](docs/TESTING.md): testing approach
- [`docs/STUDENT_GUIDE.md`](docs/STUDENT_GUIDE.md): guide for students
- [`docs/KICKOFF_PROMPTS.md`](docs/KICKOFF_PROMPTS.md): prompts for building each phase with an AI coding assistant
- [`AGENTS.md`](AGENTS.md): instructions for AI coding agents working in this repository
