# Handoff, 2026-12-21

## Goal (owner's words, condensed)
CourseLens must work the same in Firefox and Chrome, be reliable, run well on weak laptops, keep working when the student switches tabs, run its jobs in parallel, and have a log to reproduce bugs. The owner also asked for better UI/UX.

## State
- Branch `courselens-images`. **Nothing is committed.** Last commit: `5c9610d`.
- Version in `extension/manifest.json`: **0.16.0** (not released).
- The uncommitted changes under `promo/` are separate video work. Keep them out of extension commits.
- Builds: `dist/latest/chrome-unpacked` and `dist/latest/courselens-firefox.xpi`.
- The owner has not yet tested 0.16.0 on a real eLearning site.

## Done in 0.16.0
| Change | Where |
|---|---|
| Two jobs at once only with 8+ threads and 11+ GB; the helper unloads the idle model below that | `background/sw.js`, both copies of `host.py` |
| Progress kept in `crawlprog:<id>`, so a progress step no longer rewrites the course | `lib/progress.js`, `sw.js`, `crawl.js`, `popup.js` |
| Local debug log, off by default, no page text or secrets | `extension/lib/debug.js`, popup "Report a bug", `sw.js`, `crawl.js`; `docs/DEBUG_LOG.md` |
| Firefox: PDF and Word reading failed with `content is not defined` | `ownBytes` in `content/crawl.js` and `lib/filetext.js` |
| Slow clean-up regex (simulated 160-page course: 388 s to 4 s) | `dropSummaries` in `lib/bundle.js` |
| Course opened in a background tab was never read | `autoStart` in `content/crawl.js` |
| Automatic reads now wait for another course to finish | `otherCourseReading` in `content/crawl.js` |
| Feedback button opens `https://courselens.mubx.dev/feedback` | `popup/popup.js` |
| Firefox check updated to the current setup flow and package name | `tools/store/firefox-check.js` |

## Verify
```powershell
npm test                      # 355 pass
npm run package
node tools/sim/parity.js      # same fake course in Firefox Dev Edition and Edge/Brave
node tools/store/firefox-check.js
node tools/sim/background.js  # background tab, two course tabs
node tools/sim/storage.js     # course size cost
```
`parity.js` uses a fake course on localhost with a temporary install. It does not cover videos, the video reader, Teams, SIS, Drive or custom university sites.

## Open, most urgent first
1. **Feedback cannot send.** POST to `courselens.mubx.dev/api/feedback` returns 405. Needs `npx wrangler deploy` in `feedback-worker/` (owner's Cloudflare account).
2. **Installed 0.15.3 copies** open `bridge.mubx.dev`, which does not resolve. Restoring DNS with a redirect fixes them.
3. **Decide before releasing:** should a captured course be re-read only when the student presses the button? Today (`lib/auto-rule.js`) it re-reads after 24 h and after every version change, so 0.16.0 re-reads every course.
4. **Slow transcripts.** Only the openai-whisper fallback was measured (about 1.2 to 2.4 h per lecture hour). No faster-whisper model is cached on the owner's machine. Measuring it needs a download (about 145 MB `base`, 480 MB `small`); ask first.
5. **Weak laptops.** Done: two lanes need 8+ threads and 11+ GB, and the helper unloads the idle model below 11 GB. Installed helpers get this only when reinstalled, and until then use one lane. **Decide:** raise `HELPER_VERSION` to ask students to reinstall?
6. **Parallel work.** The two video-reader lanes are now gated by RAM. Reading already overlaps Vimeo transcripts; keep one eLearning request at a time (AGENTS.md rule 4). Nothing else was added.
7. **Storage writes.** Mostly done: progress is in `crawlprog:<id>` (831 MB to 156 MB, no migration). Left: page appends and course-file rebuilds. Live bars on a real site are untested.
8. **Video stuck after switching tabs:** not reproduced. Possible causes: the browser discarding the tab, or stopping the background. A debug log will show which.
9. **UI/UX:** not started.

## Watch out
- Do not open `secrets/` or `private/`; do not edit `samples/`.
- A locally loaded Chrome copy has its own ID. Installing the video reader from it replaces the store copy's access.
- Do not load `extension/` directly in Firefox; use the built `.xpi`.
- More detail: `tools/sim/RESULTS.md` (measurements and their limits), `CLAUDE.md`, `AGENTS.md`.

## 0.16.1 (2026-12-21, later)
- Owner's test on course 8356: Chrome had no transcripts because the video reader refused the unpacked copy's ID. Firefox got 97 of 98.
- Copy no longer splits into parts. Status and page card say what is missing or slow. `HELPER_VERSION` is 8. Manual installs check GitHub for a newer release once a day.
- Not tested on a real eLearning site. Release assets are now named `courselens-*`; publish a release before pushing the README.
- Still open: whether to re-read courses automatically after updates.

## 0.16.2 (2026-12-21)
- Week picker (`crawl.skipWeeks`), new popup layout and colours, `lib/bold.js`, duplicate university box removed. Built in `dist/latest`; not tried on a real course; nothing committed.
- Before a store upload: regenerate the store screenshots (`tools/store/shots.js`), they show the old design.

## 0.16.5 (2026-12-21)
- Start-of-browser reminder (`lib/updates.js`, `checkAtStart`). Safety evidence: `docs/SAFETY_CHECK.md`. Nothing committed.

## 0.16.6 (2026-12-21)
- pdf.js 4.10.38 (`tools/vendor-pdfjs.js`). Worker is now `pdf.worker.min.mjs`, a module worker. Firefox Add-ons now needs source code attached (docs/STORE.md step 4). Nothing committed.

## Website (2026-12-21)
- site/ text, privacy page, llms.txt and screenshots match 0.16.6. NOT deployed: publish only after 0.16.6 is live in the stores.

## 0.16.7 (2026-12-21)
- `HTUpdates.askStore()` (no new permission). Not committed; `courselens-images` was merged as PR 12, so branch from master before committing.

## 0.16.8 (2026-12-22)
- Helper installers put the packages in a private venv/ next to the helper (Linux "externally-managed-environment" fix). HELPER_VERSION unchanged, so nobody is forced to re-run setup.
- Friend installers: dist/friend/. Not tested on a real Linux or Mac. Not committed.
- Tried large-v3-turbo on strong computers and took it back out: too slow for normal student laptops.
- New extension/lib/terms.js: restores English course terms in Whisper transcripts when the study file is built. No model change, no network. Tuned on one course only (networking).
- 0.17.0: helper version 9 (required), stuck repeats removed, z/s and silent gh matching. CI installs the helper on Ubuntu, Arch and macOS; not yet run on GitHub.
- 0.17.1: HTU exports get the HTU and Pearson packs again (course address derived from the pages); long stuck sentences removed; PR review fixes.
