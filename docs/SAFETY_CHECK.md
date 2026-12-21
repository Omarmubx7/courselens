# Safety check, 0.16.6 (2026-12-21)

Result: **no known harm found**. This is not a proof that there are no bugs. The limits are listed at the end.

## Tests and builds
| Command | What it shows |
|---|---|
| `npm test` | 376 tests, 376 pass, 0 fail |
| `node tools/sim/parity.js` | Firefox and Chromium produced the same course file from the test course |
| `node tools/store/firefox-check.js` | Firefox check passed |

## Code scan of `extension/` (vendored code excluded)
| Looked for | Found |
|---|---|
| `eval`, `new Function` | 0 |
| Cookie access (`document.cookie`, `chrome.cookies`) | 0 |
| Remote scripts (`<script src=http…>`, remote `importScripts`) | 0 |
| Password fields | 0 |
| `innerHTML` / `document.write` | 1: `lib/pagebar.js`, fixed markup of our own, no page or student data |

## Where it connects
- The university's own sites, with the student's session, to read what the student can see.
- Google Docs/Drive export links found in a course (`background/sw.js`).
- `api.github.com` for the newest version number: only copies installed by hand, at most once a day, no cookies.
- Links to AI chats, stores and the website open only when clicked.
- `lib/auto-update.js` reads the config file packaged with the extension (data only, checked, crawl delay at least 1500 ms).

## Permissions
`storage`, `unlimitedStorage`, `nativeMessaging`, `scripting`, `activeTab`; fixed access to HTU and Teams sites; any other site only after the student presses Allow.

## Libraries
- `npm audit --omit=dev`: 0 vulnerabilities (root and `mcp-server`). It skips dev dependencies, including `pdfjs-dist`; the full audit printed when installing `pdfjs-dist` 4.10.38 and `rolldown` 1.4.0 also found 0.
- `vendor/pdfjs` is now **4.10.38**. The old 3.11.174 had a code-execution flaw in font handling (CVE-2024-4367, fixed in 4.2.67). A test fails if the shipped copy goes below 4.2. `isEvalSupported: false` stays on.
- Built by `node tools/vendor-pdfjs.js` from the npm package: the worker and fonts are unmodified copies; the main file is wrapped into a plain script.
- The test PDF was read in Firefox and Chromium, and in a browser through pdf.js's own worker, a ready-made worker, and with workers blocked. Three reads in a row through one worker and drawing a page to a picture also worked.

## Updates
- No `update_url` and no `runtime.onUpdateAvailable` listener: nothing delays the stores' automatic updates.
- Copies installed by hand cannot update themselves; they are told when a newer GitHub release exists.

## The video reader
Its installer downloads Python packages (yt-dlp, Whisper, EasyOCR and others) from PyPI, mostly without pinned versions. That relies on PyPI being safe.

## Not tested
- Large or unusual real course PDFs with the new library (only the small test PDF).
- PDF reading inside a real Moodle or Teams page over https. A page may block the background worker; reading then runs on the page itself (slower).
- A real eLearning course, or a real non-HTU university.
- Chrome with the video reader installed.
- An actual store update from the previous version.
- The SIS panel on screen.
- The Chrome/Firefox comparison script crashed once on 2026-12-21 and passed on every later run; the cause was not found.
