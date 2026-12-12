# HTU Bridge

**Give your own AI access to your university's login-protected eLearning content, with the course context already attached.**

HTU Bridge is a browser extension (Chrome and Firefox, Manifest V3) for students of Hashemite University (HTU, Jordan). It reads the course pages you can already see in your own logged-in browser, turns them into one clean Markdown file, and puts the HTU and Pearson context pack at the top. You paste or upload that file into the AI you already use (Claude, ChatGPT, OpenCode, and so on).

It is a study aid, not a chatbot:

- **No AI backend.** The extension never calls an AI model and holds no API keys.
- **No cost.** Everything runs on your computer.
- **Your session only.** It works inside your logged-in browser tab. It never reads, stores, or sends your cookies, tokens, or passwords.
- **Study-first.** It exports material for understanding. It does not submit or write graded work.

> HTU Bridge is an independent open-source project. It is not affiliated with HTU, Moodle, Pearson, or Vimeo. See [NOTICE](NOTICE).

> **License:** [MIT](LICENSE). You may use, copy, change, and share this code, including in your own projects, as long as the copyright notice stays in place.

---

## Contents

- [Features](#features)
- [For students: install and use](#for-students-install-and-use)
- [How it works (architecture)](#how-it-works-architecture)
- [Security and privacy model](#security-and-privacy-model)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Building and testing](#building-and-testing)
- [Adapting it to your own university](#adapting-it-to-your-own-university)
- [Transcripts (local helper)](#transcripts-local-helper)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Documentation](#documentation)

---

## Features

| Feature | What it does |
|---|---|
| **Copy for AI** | Copies the current eLearning page as Markdown, with the context pack and PDFs inlined as text. |
| **Course crawl** | On a course home page it walks every activity one at a time (at least 1.5 s apart, cancellable and resumable). |
| **Course bundle (.md)** | One Markdown file with the context pack, a table of contents, every page, and lecture transcripts. |
| **Lecture transcripts** | Uses a local helper (`yt-dlp` plus Whisper) to get the spoken text of embedded videos. Results are cached. |
| **Video list (.txt)** | A plain list of video links, compatible with the owner's Python transcription scripts. |
| **SIS course list** | On the student information system, copies the visible course table as Markdown for semester planning. Read-only. |
| **Context packs** | Course-independent and per-course notes in `extension/packs/`, added to every export. |
| **Optional MCP bridge** | A local [Model Context Protocol](https://modelcontextprotocol.io) server so tools such as Claude Desktop or Claude Code can read course pages directly. You approve it in the popup. See [`mcp-server/README.md`](mcp-server/README.md). |

---

## For students: install and use

### 1. Install the extension (developer mode)

**Chrome, Edge, Brave:**
1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.

**Firefox:**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select `extension/manifest.json`.

### 2. Use it

1. Sign in to your university eLearning site in a normal tab.
2. Open any course page and click the HTU Bridge icon.
3. Press **Copy for AI** for a single page, or open a course home page and let the crawl run.
4. Paste the result into your AI, and ask it to help you study.

### 3. Optional: lecture transcripts

Some lectures are embedded videos without captions. The transcript helper runs **on your computer** and is set up once. See [Transcripts (local helper)](#transcripts-local-helper).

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

HTU Bridge is designed so that a student's credentials never leave the browser's own session handling.

- **No credential handling.** Requests run in page context, so the browser attaches the session cookie itself. The extension never reads or copies `MoodleSession`.
- **Minimal permissions.** `host_permissions` lists only the university sites the extension needs. Adding a site requires a manifest change and a review.
- **No remote code.** Remote configuration (planned) is JSON data only: selectors and pack text. It is validated and version-checked, and the extension never executes it.
- **Local data.** Crawls, bundles, and transcripts stay in `chrome.storage.local`, the transcript cache on disk, or the file you download. There are no analytics and no network calls to our servers, because there are no servers.
- **Polite crawling.** At least 1.5 s between requests, one request at a time, user-initiated, and cancellable.
- **Local transcription.** Audio is processed on your machine. Nothing is uploaded.
- **Local-only bridge.** The MCP bridge listens on `127.0.0.1` only, and you approve it in the popup.

If you find a security problem, see [SECURITY.md](SECURITY.md).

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
htu-bridge/
├── extension/          The browser extension (load this folder)
│   ├── background/     Service worker: crawl state, transcript pass
│   ├── content/        Page readers: extract, crawl, SIS, Teams
│   ├── lib/            Shared logic: html2md, bundle, transcripts, errors
│   ├── packs/          Context packs added to every export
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

## Adapting it to your own university

HTU Bridge is built for HTU's Moodle site. Another university can use it if its eLearning platform is also **Moodle** and its site uses the standard course pages. If it uses a different platform, the content readers need new extractors, which is a larger change.

Check your university's terms of use and your own institution's rules about automated access before you run a crawl. Keep your fork for personal study unless your institution has approved otherwise.

### Step 1: Replace the domains in `extension/manifest.json`

Every place that names an HTU domain needs your site instead:

| Field | What to change |
|---|---|
| `host_permissions` | Your eLearning and student-portal domains, for example `https://elearning.youruni.edu/*`. |
| `content_scripts[].matches` | The eLearning domain for the page readers, and the portal domain for the SIS reader. |
| `web_accessible_resources[].matches` | Your eLearning domain. |

Remove the Teams and SharePoint entries unless your university uses those too. Each domain you list is a permission students see, so keep the list short.

### Step 2: Update the config files (keep both in sync)

Make the same change in **both** `extension/config.json` and `extension/updates/config.json`.

| Key | What it controls |
|---|---|
| `host` | The eLearning match pattern used by the readers. |
| `video_referer` | The `Referer` sent when fetching video audio. Set it to your eLearning origin. |
| `video_pattern` | The regex that finds video links. Add your video host if it is not listed. |
| `sesskey_regex` | How the Moodle session key is read from the course HTML. Normally unchanged on Moodle. |
| `pages.*.url_patterns` and `content` | The Moodle page types and selectors. Adjust them if your theme uses different markup. |

### Step 3: Change the hardcoded domain references

These files contain the HTU domain as a fallback or in a message. Update each one:

| File | Where the domain appears |
|---|---|
| `extension/content/crawl.js` | The `BASE` fallback URL and the "Cannot reach" message. |
| `extension/popup/popup.js` | `HTU_ORIGINS` (permission check) and the buttons that open the portal, eLearning, and Teams. |
| `extension/setup/setup.js` | The button that opens eLearning. |
| `extension/lib/errors.js` | Error messages that name the site, such as "Sign in at ...". |
| `extension/install/host.py` and `tools/transcriber/host.py` | The `REFERER` constant. |
| `tools/transcripts/transcribe.py` | The `REFERER` constant (only if you use the prototype). |
| `tools/store/package.js` and `tools/store/firefox-check.js` | The permission filter and check lists, so packaging keeps your domains. |

Search the repository for the old domain to confirm you have found them all:

```powershell
git grep -n "elearning.htu.edu.jo"
```

### Step 4: Decide what to keep from the HTU-specific features

- **SIS reader** (`extension/content/sis.js`): remove its `content_scripts` entry and its permission if your university has no comparable portal, or rewrite it for your portal's table markup.
- **Teams and SharePoint** (`extension/content/teams.js`, `stream.js`): HTU-specific. Remove them unless you need them.
- **Context packs** (`extension/packs/`): replace `htu-core.md`, `pearson-criteria.md`, and the files in `packs/courses/` with your own notes. Only use facts from official documents. Mark anything you cannot verify as `[VERIFY]`. Do not keep HTU or Pearson text in a fork you publish under your university's name.

### Step 5: Rename and re-brand

- Change `name`, `description`, and `version` in `extension/manifest.json`.
- Replace the icons in `extension/icons/` and the logos in `site/`.
- Do not use HTU's name or logo in a way that suggests it endorses your fork.

### Step 6: Test with your own pages

1. Save a sanitized copy of a course page and an activity page from your site into `samples/`. Remove names, IDs, and session values first. Redact the `sesskey` and any cookie values.
2. Update the test fixtures to point at your new pages, then run `npm test`.
3. Load the extension, open a real course, and check the exported bundle.

---

## Transcripts (local helper)

Some lectures are embedded videos without captions. The extension asks a local helper to get the spoken text. The helper runs **your** `yt-dlp` and Whisper. Nothing is uploaded and there are no keys.

1. Check the tools. These must work in a terminal:
   ```powershell
   python --version
   python -m yt_dlp --version
   python -c "import whisper"
   ```
2. Load the extension and copy its ID from `chrome://extensions`.
3. (Recommended) Open the popup, choose **Transcript helper setup**, and follow the page. It lists exactly what will be installed (Python packages, ffmpeg, the native host) and gives you the right installer for your OS. You run it once. Nothing installs automatically.
4. Reload the extension and crawl a course again. The first run downloads the Whisper model. Transcripts are cached in `tools/transcriber/cache/`, so later crawls are fast.
5. Check the host without Chrome:
   ```powershell
   python tools\transcriber\selftest.py ping
   ```
   You can also use **Check my installation** on the setup page.

The default model is `small`. Set `HTU_WHISPER_MODEL=base` (faster) or `medium` (better, especially for Arabic) in the environment before Chrome starts. Whisper detects the spoken language, so Arabic lectures come out in Arabic.

---

## Troubleshooting

Every error says what broke and how to fix it. Hover over the status line or progress line to see the raw message for a bug report.

| You see | Fix |
|---|---|
| Transcript helper not installed | `powershell -ExecutionPolicy Bypass -File tools\transcriber\install.ps1 -ExtensionId <extension-id>`, then reload the extension |
| Transcript helper is broken | `python tools\transcriber\selftest.py ping`. If that fails, run `pip install -U yt-dlp openai-whisper` and check that `ffmpeg` is on your PATH |
| Session expired / HTTP 401 or 403 | Sign in to the eLearning site again, open the course, then press **Re-crawl** |
| Page not found (404) | The activity is hidden or moved. Tell your lecturer the link is broken |
| HTTP 5xx | The eLearning site is down. Wait, then press **Resume**. If it persists, contact your university IT |
| Cannot reach the eLearning site | Check your connection or VPN, and confirm the site opens in a normal tab |
| Storage full | Crawls and transcripts share about 10 MB. Clear this extension's site data at `chrome://extensions` |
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
